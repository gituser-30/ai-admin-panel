import * as cheerio from 'cheerio';
import { assertSafeUrl, safeFetch } from '../security/ssrfGuard.js';
import { isSameSite, normalizeUrl } from './urlUtils.js';
import { navigateFast } from './concurrency.js';

async function fetchRobotsDisallow(origin, allowLocalhostInTest = false) {
  try {
    const res = await safeFetch(`${origin}/robots.txt`, { allowLocalhostInTest, timeoutMs: 8000 });
    if (!res.ok) return [];
    const text = await res.text();
    const lines = text.split(/\r?\n/);
    const disallowed = [];
    let inWildcard = false;
    for (const raw of lines) {
      const line = raw.split('#')[0].trim();
      if (!line) continue;
      if (/^user-agent:\s*\*/i.test(line)) {
        inWildcard = true;
      } else if (/^user-agent:/i.test(line)) {
        inWildcard = false;
      } else if (inWildcard && /^disallow:/i.test(line)) {
        const rule = line.replace(/^disallow:\s*/i, '').trim();
        if (rule) disallowed.push(rule);
      }
    }
    return disallowed;
  } catch {
    return [];
  }
}

async function fetchSitemapUrls(origin, allowLocalhostInTest = false) {
  try {
    const res = await safeFetch(`${origin}/sitemap.xml`, { allowLocalhostInTest, timeoutMs: 8000 });
    if (!res.ok) return [];
    const xml = await res.text();
    const $ = cheerio.load(xml, { xmlMode: true });
    const urls = [];
    $('url > loc').each((_, el) => {
      const loc = $(el).text().trim();
      if (loc) urls.push(loc);
    });
    return urls;
  } catch {
    return [];
  }
}

function isDisallowed(urlStr, disallowRules) {
  try {
    const pathname = new URL(urlStr).pathname;
    return disallowRules.some((rule) => rule === '/' || pathname.startsWith(rule));
  } catch {
    return false;
  }
}

const SKIP_EXTENSIONS = /\.(pdf|jpg|jpeg|png|gif|webp|svg|ico|css|js|woff2?|ttf|eot|mp4|mp3|zip|tar|gz)$/i;

export async function crawlSite(browser, startUrl, options = {}, onLog = () => {}) {
  const {
    maxPages = 50,
    depth = 4,
    includeSubdomains = false,
    respectRobots = true,
    allowLocalhostInTest = false
  } = options;

  const parsedStart = await assertSafeUrl(startUrl, { allowLocalhostInTest });
  const normalizedStart = normalizeUrl(parsedStart.toString());
  const origin = parsedStart.origin;

  const disallowRules = respectRobots ? await fetchRobotsDisallow(origin, allowLocalhostInTest) : [];
  const sitemapUrls = await fetchSitemapUrls(origin, allowLocalhostInTest);

  const visited = new Set();
  const queued = new Set([normalizedStart]);
  const queue = [{ url: normalizedStart, depth: 0 }];

  for (const smUrl of sitemapUrls) {
    const norm = normalizeUrl(smUrl);
    if (norm && !queued.has(norm) && isSameSite(norm, normalizedStart, includeSubdomains)) {
      queued.add(norm);
      queue.push({ url: norm, depth: 1 });
    }
  }

  const pages = [];
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const CONCURRENCY = 4;
  let activeWorkers = 0;

  async function processUrl(current) {
    const page = await context.newPage();
    try {
      await assertSafeUrl(current.url, { allowLocalhostInTest });
      const resp = await navigateFast(page, current.url, 15000);

      // Auto-scroll to trigger lazy-loaded content
      await page.evaluate(async () => {
        await new Promise((resolve) => {
          let total = 0;
          const step = 600;
          const timer = setInterval(() => {
            window.scrollBy(0, step);
            total += step;
            if (total >= document.body.scrollHeight || total > 15000) {
              clearInterval(timer);
              window.scrollTo(0, 0);
              resolve();
            }
          }, 30);
        });
      });

      await page.waitForTimeout(100);

      const title = (await page.title()) || current.url;
      const hrefs = await page.evaluate(() =>
        Array.from(document.querySelectorAll('a[href]')).map((a) => a.getAttribute('href'))
      );

      const discovered = [];
      for (const href of hrefs) {
        if (!href || href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('javascript:')) continue;
        const norm = normalizeUrl(href, current.url);
        if (!norm) continue;
        if (!isSameSite(norm, normalizedStart, includeSubdomains)) continue;
        if (SKIP_EXTENSIONS.test(new URL(norm).pathname)) continue;
        discovered.push(norm);
        if (!visited.has(norm) && !queued.has(norm) && current.depth + 1 <= depth) {
          queued.add(norm);
          queue.push({ url: norm, depth: current.depth + 1 });
        }
      }

      const status = resp ? resp.status() : 200;
      if (status >= 400) {
        onLog(`Skipped HTTP ${status} (${current.url})`, 'warn');
        return;
      }

      const ct = (resp?.headers()?.['content-type'] || '').toLowerCase();
      if (ct && !ct.includes('text/html')) {
        onLog(`Skipped non-HTML (${ct.split(';')[0]}): ${current.url}`, 'warn');
        return;
      }

      if (pages.length < maxPages) {
        pages.push({
          url: current.url,
          title,
          links: [...new Set(discovered)],
          status
        });
        onLog(`Crawled (${pages.length}/${maxPages}): ${current.url}`);
      }
    } catch (err) {
      onLog(`Failed to crawl ${current.url}: ${err.message}`, 'warn');
    } finally {
      await page.close();
    }
  }

  async function worker() {
    while (pages.length < maxPages) {
      const current = queue.shift();
      if (!current) {
        if (activeWorkers === 0) return;
        await new Promise((r) => setTimeout(r, 50));
        continue;
      }
      if (visited.has(current.url)) continue;
      if (current.depth > depth) continue;
      if (SKIP_EXTENSIONS.test(new URL(current.url).pathname)) continue;
      if (respectRobots && isDisallowed(current.url, disallowRules)) {
        onLog(`Skipped by robots.txt: ${current.url}`);
        continue;
      }

      visited.add(current.url);
      activeWorkers += 1;
      try {
        await processUrl(current);
      } finally {
        activeWorkers -= 1;
      }
    }
  }

  try {
    await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  } finally {
    await context.close();
  }

  return pages.slice(0, maxPages);
}
