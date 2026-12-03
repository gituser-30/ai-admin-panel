import { chromium } from 'playwright';
import { CloneJob } from '../../models/CloneJob.js';
import { Site } from '../../models/Site.js';
import { crawlSite } from './01-crawler.js';
import { capturePages } from './02-capture.js';
import { processAssets } from './03-assets.js';
import { segmentPages } from './04-segmenter.js';
import { inferCollections } from './05-schemaInference.js';
import { buildSiteInDatabase } from './09-builder.js';
import { runVisualDiffLoop } from './10-visualDiff.js';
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

    // Step 1: Crawl
    await updateProgress('Crawling website', 10, `Finding pages on ${parsedStart.hostname}...`, 1);
    const crawledPages = await crawlSite(
      browser,
      job.sourceUrl,
      { ...job.options.toObject(), allowLocalhostInTest },
      (msg, lvl) => log(msg, lvl)
    );

    if (crawledPages.length === 0) {
      throw new Error('No pages could be reached at that URL. Please check the address and try again.');
    }

    // Step 2: Capture
    await updateProgress('Capturing pages', 25, `Saving snapshots of ${crawledPages.length} pages...`, 2);
    const capturedPages = await capturePages(browser, site._id, crawledPages, (done, total, p) => {
      const pct = 25 + Math.round((done / total) * 20);
      updateProgress('Capturing pages', pct, `Captured ${done}/${total}: ${p}`);
    });

    // Step 3: Assets
    await updateProgress('Downloading files', 48, 'Downloading pictures, styles, and fonts...', 3);
    const assetResult = await processAssets(
      site._id,
      parsedStart.origin,
      capturedPages,
      { allowLocalhostInTest },
      (msg) => log(msg)
    );

    // Step 4: Segment
    await updateProgress('Analyzing sections', 62, 'Breaking pages into editable sections...', 4);
    const { segmentedPages, globalHeaderSig, globalFooterSig } = await segmentPages(capturedPages, (msg) => log(msg));

    // Step 5: Infer collections
    await updateProgress('Detecting lists', 72, 'Finding repeating lists like news or team members...', 5);
    const inferredCollections = await inferCollections(segmentedPages, (msg) => log(msg));

    // Steps 6-9: Templatize, extract, wire forms, build in DB
    await updateProgress('Building editable site', 82, 'Creating your editable pages and sections...', 6);
    const { pages, totalBlocks } = await buildSiteInDatabase({
      site,
      siteOrigin: parsedStart.origin,
      assetResult,
      segmentedPages,
      globalHeaderSig,
      globalFooterSig,
      inferredCollections,
      ownerId: site.ownerId,
      onLog: (msg) => log(msg)
    });

    // Step 10: Visual diff
    await updateProgress('Checking visual match', 92, 'Comparing cloned pages against the original...', 10);
    const { report, averageSimilarity } = await runVisualDiffLoop(
      browser,
      site,
      pages,
      capturedPages,
      (msg) => log(msg)
    );

    await CloneJob.findByIdAndUpdate(jobId, {
      status: 'completed',
      finishedAt: new Date(),
      progress: { step: 'Completed', percent: 100, message: 'Your website is ready!' },
      stats: {
        pages: pages.length,
        assets: assetResult.urlMap.size,
        blocks: totalBlocks,
        collections: inferredCollections.length
      },
      diffReport: report,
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
    await Site.findByIdAndUpdate(job.siteId, { status: 'failed' });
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
