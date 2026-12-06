import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
import { storage } from '../storage/local.js';
import { env } from '../../config/env.js';
import { Block } from '../../models/Block.js';
import { llm } from '../ai/groq.js';
import { buildVisualFixPrompt } from '../ai/prompts/visualFix.js';
import { mapWithConcurrency, navigateFast } from './concurrency.js';

const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 }
];

const DIFF_CONCURRENCY = 4;

function comparePngBuffers(bufA, bufB) {
  const imgA = PNG.sync.read(bufA);
  const imgB = PNG.sync.read(bufB);

  const width = Math.min(imgA.width, imgB.width);
  const height = Math.min(imgA.height, imgB.height);
  if (width === 0 || height === 0) return { similarity: 0, diffBuffer: null };

  // Crop both to common dimensions if slightly different height
  const cropA = new PNG({ width, height });
  const cropB = new PNG({ width, height });
  PNG.bitblt(imgA, cropA, 0, 0, width, height, 0, 0);
  PNG.bitblt(imgB, cropB, 0, 0, width, height, 0, 0);

  const diff = new PNG({ width, height });
  const mismatched = pixelmatch(cropA.data, cropB.data, diff.data, width, height, {
    threshold: 0.12
  });

  const totalPixels = width * height;
  const similarity = Math.max(0, 1 - mismatched / totalPixels);
  return { similarity, diffBuffer: PNG.sync.write(diff) };
}

export async function runVisualDiffLoop(browser, site, pages, capturedPages, onLog = () => {}) {
  const threshold = env.DIFF_PASS_THRESHOLD || 0.985;
  const report = [];
  const capturedMap = new Map(capturedPages.map((p) => [p.path, p]));
  const baseUrl = `http://127.0.0.1:${env.PORT}/sites/${site.domain}`;

  await mapWithConcurrency(pages, DIFF_CONCURRENCY, async (pageDoc) => {
    const captured = capturedMap.get(pageDoc.path);
    if (!captured) return;

    const targetUrl = `${baseUrl}${pageDoc.path === '/' ? '/' : pageDoc.path}`;
    const context = await browser.newContext({ viewport: { width: VIEWPORTS[0].width, height: VIEWPORTS[0].height } });
    const page = await context.newPage();

    try {
      // Desktop viewport (with up to 3 AI auto-fix attempts if configured)
      const desktopVp = VIEWPORTS[0];
      const desktopOrigRel = captured.screenshots?.[desktopVp.width];
      if (desktopOrigRel && (await storage.exists(site._id, desktopOrigRel))) {
        const origBuf = await storage.readFile(site._id, desktopOrigRel);
        let bestSimilarity = 0;
        let bestDiffBuf = null;
        const cloneShotRel = `screenshots/clone-${pageDoc.slug}-${desktopVp.width}.png`;
        const maxAttempts = llm.isConfigured() ? 3 : 1;

        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
          await navigateFast(page, targetUrl, 12000);
          await page.waitForTimeout(150);
          const cloneBuf = await page.screenshot({ fullPage: true });
          await storage.saveFile(site._id, cloneShotRel, cloneBuf);

          const { similarity, diffBuffer } = comparePngBuffers(origBuf, cloneBuf);
          bestSimilarity = similarity;
          bestDiffBuf = diffBuffer;

          if (similarity >= threshold) break;

          if (attempt < maxAttempts && pageDoc.blockIds?.length) {
            const firstBlock = await Block.findById(pageDoc.blockIds[0]);
            if (firstBlock) {
              const fix = await llm.json(
                buildVisualFixPrompt({
                  blockName: firstBlock.name,
                  similarity,
                  blockCss: firstBlock.css || '',
                  blockHtml: firstBlock.template
                })
              );
              if (fix?.cssPatch) {
                firstBlock.css = `${firstBlock.css || ''}\n${fix.cssPatch}`;
                await firstBlock.save();
                onLog(`Applied CSS fix attempt ${attempt} on ${pageDoc.path}`);
              } else {
                break;
              }
            }
          }
        }

        const diffRel = `screenshots/diff-${pageDoc.slug}-${desktopVp.width}.png`;
        if (bestDiffBuf) await storage.saveFile(site._id, diffRel, bestDiffBuf);
        const passed = bestSimilarity >= threshold;
        const flaggedBlocks = passed
          ? []
          : [
              {
                blockId: pageDoc.blockIds?.[0]?.toString() || '',
                blockName: 'Page Layout',
                reason: `Visual similarity ${(bestSimilarity * 100).toFixed(2)}% is below ${(threshold * 100).toFixed(1)}%`
              }
            ];

        report.push({
          pageId: pageDoc._id,
          path: pageDoc.path,
          viewport: desktopVp.width,
          similarity: Number(bestSimilarity.toFixed(4)),
          passed,
          originalScreenshot: storage.getPublicUrl(site._id, desktopOrigRel),
          cloneScreenshot: storage.getPublicUrl(site._id, cloneShotRel),
          diffImagePath: storage.getPublicUrl(site._id, diffRel),
          flaggedBlocks
        });
      }

      // Tablet and Mobile viewports: reuse the already-loaded page by resizing viewport
      for (const vp of VIEWPORTS.slice(1)) {
        const origShotRel = captured.screenshots?.[vp.width];
        if (!origShotRel || !(await storage.exists(site._id, origShotRel))) continue;

        const origBuf = await storage.readFile(site._id, origShotRel);
        const cloneShotRel = `screenshots/clone-${pageDoc.slug}-${vp.width}.png`;

        if (page.url() === 'about:blank') {
          await navigateFast(page, targetUrl, 12000);
        }
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.waitForTimeout(120);

        const cloneBuf = await page.screenshot({ fullPage: true });
        await storage.saveFile(site._id, cloneShotRel, cloneBuf);

        const { similarity, diffBuffer } = comparePngBuffers(origBuf, cloneBuf);
        const diffRel = `screenshots/diff-${pageDoc.slug}-${vp.width}.png`;
        if (diffBuffer) await storage.saveFile(site._id, diffRel, diffBuffer);

        const passed = similarity >= threshold;
        report.push({
          pageId: pageDoc._id,
          path: pageDoc.path,
          viewport: vp.width,
          similarity: Number(similarity.toFixed(4)),
          passed,
          originalScreenshot: storage.getPublicUrl(site._id, origShotRel),
          cloneScreenshot: storage.getPublicUrl(site._id, cloneShotRel),
          diffImagePath: storage.getPublicUrl(site._id, diffRel),
          flaggedBlocks: passed
            ? []
            : [
                {
                  blockId: pageDoc.blockIds?.[0]?.toString() || '',
                  blockName: 'Page Layout',
                  reason: `Visual similarity ${(similarity * 100).toFixed(2)}% is below ${(threshold * 100).toFixed(1)}%`
                }
              ]
        });
      }
    } finally {
      await context.close();
    }
  });

  const avg =
    report.length > 0
      ? Number((report.reduce((acc, r) => acc + r.similarity, 0) / report.length).toFixed(4))
      : 1;

  onLog(`Visual check complete: ${(avg * 100).toFixed(1)}% average match across ${report.length} views`);
  return { report, averageSimilarity: avg };
}
