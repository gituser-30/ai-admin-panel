import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
import { storage } from '../storage/local.js';
import { env } from '../../config/env.js';
import { Block } from '../../models/Block.js';
import { Page } from '../../models/Page.js';
import { llm } from '../ai/groq.js';
import { buildVisualFixPrompt } from '../ai/prompts/visualFix.js';

const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 }
];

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

  for (const pageDoc of pages) {
    const captured = capturedMap.get(pageDoc.path);
    if (!captured) continue;

    for (const vp of VIEWPORTS) {
      const origShotRel = captured.screenshots?.[vp.width];
      if (!origShotRel || !(await storage.exists(site._id, origShotRel))) continue;

      const origBuf = await storage.readFile(site._id, origShotRel);
      let bestSimilarity = 0;
      let bestDiffBuf = null;
      let cloneShotRel = `screenshots/clone-${pageDoc.slug}-${vp.width}.png`;
      const flaggedBlocks = [];

      const maxAttempts = vp.width === 1440 ? 3 : 1;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
        const page = await context.newPage();
        try {
          const targetUrl = `${baseUrl}${pageDoc.path === '/' ? '/' : pageDoc.path}`;
          await page.goto(targetUrl, { waitUntil: 'networkidle', timeout: 25000 }).catch(() => {});
          await page.waitForTimeout(300);
          const cloneBuf = await page.screenshot({ fullPage: true });
          await storage.saveFile(site._id, cloneShotRel, cloneBuf);

          const { similarity, diffBuffer } = comparePngBuffers(origBuf, cloneBuf);
          bestSimilarity = similarity;
          bestDiffBuf = diffBuffer;

          if (similarity >= threshold) break;

          // Attempt AI CSS auto-fix on desktop viewport if configured
          if (attempt < maxAttempts && llm.isConfigured() && pageDoc.blockIds?.length) {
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
        } finally {
          await context.close();
        }
      }

      const diffRel = `screenshots/diff-${pageDoc.slug}-${vp.width}.png`;
      if (bestDiffBuf) {
        await storage.saveFile(site._id, diffRel, bestDiffBuf);
      }

      const passed = bestSimilarity >= threshold;
      if (!passed) {
        flaggedBlocks.push({
          blockId: pageDoc.blockIds?.[0]?.toString() || '',
          blockName: 'Page Layout',
          reason: `Visual similarity ${(bestSimilarity * 100).toFixed(2)}% is below ${(threshold * 100).toFixed(1)}%`
        });
      }

      report.push({
        pageId: pageDoc._id,
        path: pageDoc.path,
        viewport: vp.width,
        similarity: Number(bestSimilarity.toFixed(4)),
        passed,
        originalScreenshot: storage.getPublicUrl(site._id, origShotRel),
        cloneScreenshot: storage.getPublicUrl(site._id, cloneShotRel),
        diffImagePath: storage.getPublicUrl(site._id, diffRel),
        flaggedBlocks
      });
    }
  }

  const avg =
    report.length > 0
      ? Number((report.reduce((acc, r) => acc + r.similarity, 0) / report.length).toFixed(4))
      : 1;

  onLog(`Visual check complete: ${(avg * 100).toFixed(1)}% average match across ${report.length} views`);
  return { report, averageSimilarity: avg };
}
