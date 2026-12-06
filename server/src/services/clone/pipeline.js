import { chromium } from 'playwright';
import { CloneJob } from '../../models/CloneJob.js';
import { Site } from '../../models/Site.js';
import { Page } from '../../models/Page.js';
import { crawlSite } from './01-crawler.js';
import { capturePages } from './02-capture.js';
import { processAssets } from './03-assets.js';
import { segmentPages } from './04-segmenter.js';
import { inferCollections } from './05-schemaInference.js';
import { buildSiteInDatabase } from './09-builder.js';
import { runVisualDiffLoop } from './10-visualDiff.js';
import { urlToPagePath } from './urlUtils.js';
import { assertSafeUrl } from '../security/ssrfGuard.js';
import { logger } from '../../utils/logger.js';
import { env } from '../../config/env.js';

export async function runClonePipeline(jobId, emitEvent = () => {}) {
  const job = await CloneJob.findById(jobId);
  if (!job) throw new Error(`CloneJob ${jobId} not found`);

  const site = await Site.findById(job.siteId);
  if (!site) throw new Error(`Site ${job.siteId} not found`);

  const log = async (message, level = 'info') => {
    logger.info({ jobId, level }, message);
    await CloneJob.findByIdAndUpdate(jobId, {
      $push: { logs: { level, message, timestamp: new Date() } }
    });
    emitEvent(jobId, 'clone:log', { jobId, level, message, timestamp: new Date() });
  };

  const updateProgress = async (step, percent, message, checkpointStep = undefined) => {
    const update = { progress: { step, percent, message } };
    if (checkpointStep !== undefined) update.checkpointStep = checkpointStep;
    await CloneJob.findByIdAndUpdate(jobId, update);
    emitEvent(jobId, 'clone:progress', { jobId, step, percent, message });
  };

  let browser;
  try {
    job.status = 'running';
    job.startedAt = new Date();
    await job.save();

    browser = await chromium.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
    });

    const parsedStart = new URL(job.sourceUrl);
    const allowLocalhostInTest =
      env.NODE_ENV !== 'production' &&
      (parsedStart.hostname === '127.0.0.1' || parsedStart.hostname === 'localhost');

    const isIncremental = job.options?.mode === 'incremental';
    const targetUrls = job.options?.targetUrls || [];

    // Step 1: Crawl (or use explicit targetUrls)
    let crawledPages = [];
    if (targetUrls.length > 0) {
      await updateProgress('Preparing target pages', 10, `Fetching ${targetUrls.length} requested page(s)...`, 1);
      for (const u of targetUrls) {
        await assertSafeUrl(u, { allowLocalhostInTest });
        crawledPages.push({ url: u, title: u, links: [], status: 200 });
      }
    } else {
      await updateProgress('Crawling website', 10, `Finding pages on ${parsedStart.hostname}...`, 1);
      crawledPages = await crawlSite(
        browser,
        job.sourceUrl,
        { ...job.options.toObject(), allowLocalhostInTest },
        (msg, lvl) => log(msg, lvl)
      );
    }

    if (isIncremental && targetUrls.length === 0) {
      const existingPages = await Page.find({ siteId: site._id, deletedAt: null })
        .select('path blockIds')
        .lean();
      const healthyPaths = new Set(
        existingPages.filter((p) => p.blockIds && p.blockIds.length > 0).map((p) => p.path)
      );
      const beforeCount = crawledPages.length;
      crawledPages = crawledPages.filter((p) => !healthyPaths.has(urlToPagePath(p.url)));
      await log(
        `Incremental sync: found ${beforeCount} pages on live site, ${crawledPages.length} remaining or incomplete to build.`
      );

      if (crawledPages.length === 0) {
        await Site.findByIdAndUpdate(site._id, { status: 'ready' });
        await CloneJob.findByIdAndUpdate(jobId, {
          status: 'completed',
          finishedAt: new Date(),
          progress: { step: 'Completed', percent: 100, message: 'All discovered pages are already built!' },
          stats: { pages: 0, assets: 0, blocks: 0, collections: 0 },
          averageSimilarity: 1
        });
        emitEvent(jobId, 'clone:done', { jobId, siteId: site._id, domain: site.domain, averageSimilarity: 1 });
        return;
      }
    }

    if (crawledPages.length === 0) {
      throw new Error('No pages could be reached at that URL. Please check the address and try again.');
    }

    const BATCH_SIZE = 25;
    const totalPagesToProcess = crawledPages.length;
    const totalBatches = Math.ceil(totalPagesToProcess / BATCH_SIZE);

    let totalBuiltPages = 0;
    let totalBuiltBlocks = 0;
    let totalAssetsCount = 0;
    let totalCollectionsCount = 0;
    const allDiffReports = [];

    for (let batchIdx = 0; batchIdx < totalBatches; batchIdx++) {
      const batchSlice = crawledPages.slice(batchIdx * BATCH_SIZE, (batchIdx + 1) * BATCH_SIZE);
      const batchLabel = totalBatches > 1 ? ` (Batch ${batchIdx + 1}/${totalBatches})` : '';
      const basePct = 15 + Math.round((batchIdx / totalBatches) * 80);
      const spanPct = Math.round(80 / totalBatches);

      const runBatch = async () => {
        // Step 2: Capture
        await updateProgress(
          `Capturing pages${batchLabel}`,
          basePct,
          `Saving snapshots of ${batchSlice.length} pages${batchLabel}...`,
          2
        );
        const capturedPages = await capturePages(
          browser,
          site._id,
          batchSlice,
          (done, total, p) => {
            const pct = basePct + Math.round((done / total) * (spanPct * 0.35));
            updateProgress(`Capturing pages${batchLabel}`, pct, `Captured ${done}/${total}: ${p}`);
          },
          { skipScreenshots: isIncremental }
        );

        // Step 3: Assets
        await updateProgress(
          `Downloading files${batchLabel}`,
          basePct + Math.round(spanPct * 0.4),
          `Downloading pictures, styles, and fonts${batchLabel}...`,
          3
        );
        const assetResult = await processAssets(
          site._id,
          parsedStart.origin,
          capturedPages,
          { allowLocalhostInTest },
          (msg) => log(msg)
        );
        totalAssetsCount += assetResult.urlMap.size;

        // Step 4: Segment
        await updateProgress(
          `Analyzing sections${batchLabel}`,
          basePct + Math.round(spanPct * 0.6),
          `Breaking pages into editable sections${batchLabel}...`,
          4
        );
        const { segmentedPages, globalHeaderSig, globalFooterSig } = await segmentPages(capturedPages, (msg) => log(msg));

        // Step 5: Infer collections
        await updateProgress(
          `Detecting lists${batchLabel}`,
          basePct + Math.round(spanPct * 0.7),
          `Finding repeating lists${batchLabel}...`,
          5
        );
        const inferredCollections = await inferCollections(segmentedPages, (msg) => log(msg));
        totalCollectionsCount += inferredCollections.length;

        // Steps 6-9: Templatize, extract, wire forms, build in DB
        await updateProgress(
          `Building editable site${batchLabel}`,
          basePct + Math.round(spanPct * 0.8),
          `Saving ${segmentedPages.length} pages to database${batchLabel}...`,
          6
        );
        const { pages, totalBlocks } = await buildSiteInDatabase({
          site,
          siteOrigin: parsedStart.origin,
          assetResult,
          segmentedPages,
          globalHeaderSig,
          globalFooterSig,
          inferredCollections,
          ownerId: site.ownerId,
          incremental: isIncremental || batchIdx > 0,
          onLog: (msg) => log(msg)
        });
        totalBuiltPages += pages.length;
        totalBuiltBlocks += totalBlocks;

        // Step 10: Visual diff (skip on incremental sync to save time and disk space)
        if (!isIncremental) {
          await updateProgress(
            `Checking visual match${batchLabel}`,
            basePct + Math.round(spanPct * 0.92),
            `Comparing cloned pages against the original${batchLabel}...`,
            10
          );
          const { report } = await runVisualDiffLoop(
            browser,
            site,
            pages,
            capturedPages,
            (msg) => log(msg)
          );
          allDiffReports.push(...report);
        }
      };

      try {
        await runBatch();
      } catch (batchErr) {
        await log(`Batch ${batchIdx + 1} hit transient error (${batchErr.message}), retrying once...`, 'warn');
        await new Promise((r) => setTimeout(r, 3000));
        await runBatch();
      }
    }

    const averageSimilarity =
      allDiffReports.length > 0
        ? Number((allDiffReports.reduce((acc, r) => acc + r.similarity, 0) / allDiffReports.length).toFixed(4))
        : 1;

    await CloneJob.findByIdAndUpdate(jobId, {
      status: 'completed',
      finishedAt: new Date(),
      progress: { step: 'Completed', percent: 100, message: 'Your website is ready!' },
      stats: {
        pages: totalBuiltPages,
        assets: totalAssetsCount,
        blocks: totalBuiltBlocks,
        collections: totalCollectionsCount
      },
      diffReport: allDiffReports,
      averageSimilarity
    });

    emitEvent(jobId, 'clone:done', {
      jobId,
      siteId: site._id,
      domain: site.domain,
      averageSimilarity
    });
  } catch (err) {
    logger.error({ err, jobId }, 'Clone pipeline failed');
    if (job.options?.mode !== 'incremental') {
      await Site.findByIdAndUpdate(job.siteId, { status: 'failed' });
    }
    await CloneJob.findByIdAndUpdate(jobId, {
      status: 'failed',
      error: err.message,
      finishedAt: new Date(),
      progress: { step: 'Failed', percent: 100, message: err.message }
    });
    emitEvent(jobId, 'clone:error', { jobId, message: err.message });
  } finally {
    if (browser) await browser.close();
  }
}
