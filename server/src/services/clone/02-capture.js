import { storage } from '../storage/local.js';
import { pathToSlug, urlToPagePath } from './urlUtils.js';
import { mapWithConcurrency, navigateFast } from './concurrency.js';

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'mobile', width: 390, height: 844 }
];

const CAPTURE_CONCURRENCY = 4;

export async function capturePages(browser, siteId, crawledPages, onProgress = () => {}, options = {}) {
  const { skipScreenshots = false } = options;
  let completed = 0;

  return mapWithConcurrency(crawledPages, CAPTURE_CONCURRENCY, async (entry) => {
    const pagePath = urlToPagePath(entry.url);
    const slug = pathToSlug(pagePath);
    const screenshots = {};
    let renderedHtml = '';
    let preJsHtml = '';
    let headInfo = {};
    const xhrRequests = [];

    const context = await browser.newContext({
      viewport: { width: VIEWPORTS[0].width, height: VIEWPORTS[0].height }
    });
    const page = await context.newPage();

    page.on('response', async (response) => {
      const ct = response.headers()['content-type'] || '';
      const rType = response.request().resourceType();
      if ((rType === 'xhr' || rType === 'fetch') && ct.includes('application/json')) {
        try {
          const json = await response.json();
          xhrRequests.push({ url: response.url(), sample: JSON.stringify(json).slice(0, 1500) });
        } catch {
          // ignore non-parseable JSON
        }
      }
    });

    try {
      const resp = await navigateFast(page, entry.url, 15000);
      if (resp) {
        preJsHtml = await resp.text().catch(() => '');
      }

      // Scroll to trigger lazy images
      await page.evaluate(async () => {
        window.scrollTo(0, document.body.scrollHeight);
        await new Promise((r) => setTimeout(r, 150));
        window.scrollTo(0, 0);
      });
      await page.waitForTimeout(150);

      renderedHtml = await page.content();
      headInfo = await page.evaluate(() => {
        const htmlEl = document.documentElement;
        const head = document.head;
        const preservedHeadTags = [];
        head.querySelectorAll('meta, link[rel="canonical"], link[rel="icon"], link[rel="shortcut icon"], script[type="application/ld+json"]').forEach((el) => {
          preservedHeadTags.push(el.outerHTML);
        });
        const metaDesc = head.querySelector('meta[name="description"]')?.getAttribute('content') || '';
        const ogTitle = head.querySelector('meta[property="og:title"]')?.getAttribute('content') || '';
        const canonical = head.querySelector('link[rel="canonical"]')?.getAttribute('href') || '';
        const jsonLd = head.querySelector('script[type="application/ld+json"]')?.textContent || '';
        return {
          lang: htmlEl.getAttribute('lang') || 'en',
          dir: htmlEl.getAttribute('dir') || 'ltr',
          bodyClass: document.body.className || '',
          title: document.title || '',
          metaDescription: metaDesc,
          ogTitle,
          canonical,
          jsonLd,
          preservedHeadTags
        };
      });

      // Capture all 3 viewports on the same loaded page by resizing instead of reloading 3x
      if (!skipScreenshots) {
        for (let idx = 0; idx < VIEWPORTS.length; idx++) {
          const vp = VIEWPORTS[idx];
          if (idx > 0) {
            await page.setViewportSize({ width: vp.width, height: vp.height });
            await page.waitForTimeout(120);
          }
          const pngBuffer = await page.screenshot({ fullPage: true });
          const shotPath = `screenshots/original-${slug}-${vp.width}.png`;
          await storage.saveFile(siteId, shotPath, pngBuffer);
          screenshots[vp.width] = shotPath;
        }
      }
    } finally {
      await context.close();
    }

    if (!skipScreenshots) {
      await storage.saveFile(siteId, `raw/${slug}.html`, Buffer.from(renderedHtml, 'utf8'));
    }

    completed += 1;
    onProgress(completed, crawledPages.length, pagePath);

    return {
      url: entry.url,
      path: pagePath,
      slug,
      title: headInfo.title || entry.title,
      renderedHtml,
      preJsHtml,
      headInfo,
      screenshots,
      xhrRequests
    };
  });
}
