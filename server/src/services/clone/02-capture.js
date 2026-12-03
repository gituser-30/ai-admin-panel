import { storage } from '../storage/local.js';
import { pathToSlug, urlToPagePath } from './urlUtils.js';

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'mobile', width: 390, height: 844 }
];

export async function capturePages(browser, siteId, crawledPages, onProgress = () => {}) {
  const captured = [];

  for (let i = 0; i < crawledPages.length; i++) {
    const entry = crawledPages[i];
    const pagePath = urlToPagePath(entry.url);
    const slug = pathToSlug(pagePath);
    const screenshots = {};
    let renderedHtml = '';
    let preJsHtml = '';
    let headInfo = {};
    const xhrRequests = [];

    for (const vp of VIEWPORTS) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height }
      });
      const page = await context.newPage();

      if (vp.name === 'desktop') {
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
      }

      try {
        const resp = await page.goto(entry.url, { waitUntil: 'networkidle', timeout: 30000 }).catch(async () => {
          return page.goto(entry.url, { waitUntil: 'domcontentloaded', timeout: 25000 });
        });

        if (vp.name === 'desktop' && resp) {
          preJsHtml = await resp.text().catch(() => '');
        }

        // Scroll to trigger lazy images
        await page.evaluate(async () => {
          window.scrollTo(0, document.body.scrollHeight);
          await new Promise((r) => setTimeout(r, 200));
          window.scrollTo(0, 0);
        });
        await page.waitForTimeout(300);

        if (vp.name === 'desktop') {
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
        }

        const pngBuffer = await page.screenshot({ fullPage: true });
        const shotPath = `screenshots/original-${slug}-${vp.width}.png`;
        await storage.saveFile(siteId, shotPath, pngBuffer);
        screenshots[vp.width] = shotPath;
      } finally {
        await context.close();
      }
    }

    await storage.saveFile(siteId, `raw/${slug}.html`, Buffer.from(renderedHtml, 'utf8'));

    captured.push({
      url: entry.url,
      path: pagePath,
      slug,
      title: headInfo.title || entry.title,
      renderedHtml,
      preJsHtml,
      headInfo,
      screenshots,
      xhrRequests
    });

    onProgress(i + 1, crawledPages.length, pagePath);
  }

  return captured;
}
