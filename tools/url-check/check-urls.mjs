import { readFile, writeFile } from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import * as cheerio from '../../server/node_modules/cheerio/dist/esm/index.js';

const MAX_REDIRECT_HOPS = 5;
const REQUEST_TIMEOUT_MS = 15000;
const USER_AGENT = 'nktt-url-checker/1.0';
const DEFAULT_URLS_FILE = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'old-urls.txt',
);

function isRedirectStatus(status) {
  return status >= 300 && status < 400;
}

function isPermanentRedirect(status) {
  return status === 301 || status === 308;
}

function isHtmlResponse(contentType, bodyPreview) {
  const ct = (contentType || '').toLowerCase();
  if (ct.includes('text/html') || ct.includes('application/xhtml+xml')) {
    return true;
  }
  if (!ct && /^\s*<!doctype\s+html|^\s*<html/i.test(bodyPreview)) {
    return true;
  }
  return false;
}

async function runPool(items, concurrency, worker) {
  const results = new Array(items.length);
  let nextIndex = 0;

  async function runWorker() {
    while (true) {
      const idx = nextIndex++;
      if (idx >= items.length) break;
      results[idx] = await worker(items[idx], idx);
    }
  }

  const count = Math.max(1, Math.min(concurrency, items.length || 1));
  await Promise.all(Array.from({ length: count }, () => runWorker()));
  return results;
}

async function fetchWithChain(urlPath, baseUrl, method = 'GET') {
  let currentUrl;
  try {
    currentUrl = new URL(urlPath, baseUrl.origin);
  } catch (err) {
    return {
      path: urlPath,
      pass: false,
      reason: `invalid path: ${err.message}`,
      chain: [],
      finalUrl: null,
      finalPath: null,
      status: null,
      isHtml: false,
      html: null,
      xRobotsTag: null,
    };
  }

  const visited = new Set([currentUrl.href]);
  const chain = [];

  for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
    let res;
    try {
      res = await fetch(currentUrl.href, {
        method,
        redirect: 'manual',
        headers: { 'user-agent': USER_AGENT },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (err) {
      return {
        path: urlPath,
        pass: false,
        reason: `request error: ${err.message}`,
        chain,
        finalUrl: currentUrl.href,
        finalPath: currentUrl.pathname,
        status: null,
        isHtml: false,
        html: null,
        xRobotsTag: null,
      };
    }

    const step = {
      url: currentUrl.href,
      path: currentUrl.pathname + currentUrl.search,
      status: res.status,
    };

    if (isRedirectStatus(res.status)) {
      const location = res.headers.get('location');
      await res.body?.cancel().catch(() => {});

      if (!location) {
        chain.push(step);
        return {
          path: urlPath,
          pass: false,
          reason: `HTTP ${res.status} without Location header`,
          chain,
          finalUrl: currentUrl.href,
          finalPath: currentUrl.pathname,
          status: res.status,
          isHtml: false,
          html: null,
          xRobotsTag: null,
        };
      }

      let nextUrl;
      try {
        nextUrl = new URL(location, currentUrl);
      } catch (err) {
        chain.push({ ...step, location });
        return {
          path: urlPath,
          pass: false,
          reason: `invalid redirect Location "${location}": ${err.message}`,
          chain,
          finalUrl: currentUrl.href,
          finalPath: currentUrl.pathname,
          status: res.status,
          isHtml: false,
          html: null,
          xRobotsTag: null,
        };
      }

      step.location = nextUrl.href;
      chain.push(step);

      if (nextUrl.host.toLowerCase() !== baseUrl.host.toLowerCase()) {
        return {
          path: urlPath,
          pass: false,
          reason: `redirect to another host (${nextUrl.host})`,
          chain,
          finalUrl: nextUrl.href,
          finalPath: nextUrl.pathname,
          status: res.status,
          isHtml: false,
          html: null,
          xRobotsTag: null,
        };
      }

      if (visited.has(nextUrl.href)) {
        return {
          path: urlPath,
          pass: false,
          reason: `redirect loop at ${nextUrl.pathname}`,
          chain,
          finalUrl: nextUrl.href,
          finalPath: nextUrl.pathname,
          status: res.status,
          isHtml: false,
          html: null,
          xRobotsTag: null,
        };
      }

      if (hop === MAX_REDIRECT_HOPS) {
        return {
          path: urlPath,
          pass: false,
          reason: `too many redirects (>${MAX_REDIRECT_HOPS} hops)`,
          chain,
          finalUrl: nextUrl.href,
          finalPath: nextUrl.pathname,
          status: res.status,
          isHtml: false,
          html: null,
          xRobotsTag: null,
        };
      }

      visited.add(nextUrl.href);
      currentUrl = nextUrl;
      continue;
    }

    chain.push(step);
    const contentType = res.headers.get('content-type') || '';
    const xRobotsTag = res.headers.get('x-robots-tag') || '';

    let html = null;
    let isHtml = false;
    if (method !== 'HEAD' && res.status === 200) {
      const ctLower = contentType.toLowerCase();
      if (ctLower.includes('text/html') || ctLower.includes('application/xhtml+xml') || !ctLower) {
        const text = await res.text();
        if (isHtmlResponse(contentType, text.slice(0, 256))) {
          isHtml = true;
          html = text;
        }
      } else {
        await res.body?.cancel().catch(() => {});
      }
    } else {
      await res.body?.cancel().catch(() => {});
    }

    let pass = false;
    let reason = 'ok';
    if (res.status !== 200) {
      reason = `HTTP ${res.status}`;
    } else if (chain.length === 1) {
      pass = true;
    } else if (isPermanentRedirect(chain[0].status)) {
      pass = true;
    } else {
      reason = `first hop was ${chain[0].status} (expected 301 or 308)`;
    }

    return {
      path: urlPath,
      pass,
      reason,
      chain,
      finalUrl: currentUrl.href,
      finalPath: currentUrl.pathname,
      status: res.status,
      isHtml,
      html,
      xRobotsTag,
    };
  }
}

function analyzeHtmlPage(html, finalUrlStr, baseUrl, xRobotsTag, internalLinksMap) {
  const finalUrl = new URL(finalUrlStr);
  const $ = cheerio.load(html);
  const issues = [];

  // 1. Title
  const titleEls = $('title');
  const title = titleEls.first().text().trim();
  if (titleEls.length === 0 || !title) {
    issues.push('missing or empty <title>');
  } else if (titleEls.length > 1) {
    issues.push(`multiple <title> tags (${titleEls.length})`);
  }

  // 2. Meta description
  const descEls = $('meta[name]').filter(
    (_, el) => ($(el).attr('name') || '').trim().toLowerCase() === 'description',
  );
  let description = '';
  if (descEls.length === 0) {
    issues.push('missing meta description');
  } else {
    if (descEls.length > 1) {
      issues.push(`multiple meta descriptions (${descEls.length})`);
    }
    description = (descEls.first().attr('content') ?? '').trim();
    if (!description) {
      issues.push('empty meta description');
    } else if (description.length < 50 || description.length > 170) {
      issues.push(`meta description length ${description.length} not in 50-170 chars`);
    }
  }

  // 3. Canonical
  const canonicalEls = $('link[rel]').filter((_, el) =>
    ($(el).attr('rel') || '')
      .toLowerCase()
      .split(/\s+/)
      .includes('canonical'),
  );
  if (canonicalEls.length !== 1) {
    issues.push(`expected exactly 1 canonical link, found ${canonicalEls.length}`);
  } else {
    const canonHref = (canonicalEls.first().attr('href') || '').trim();
    if (!/^https?:\/\//i.test(canonHref)) {
      issues.push(`canonical href is not absolute: "${canonHref}"`);
    } else {
      try {
        const canonUrl = new URL(canonHref);
        if (canonUrl.pathname !== finalUrl.pathname) {
          issues.push(
            `canonical path "${canonUrl.pathname}" does not match final path "${finalUrl.pathname}"`,
          );
        }
      } catch {
        issues.push(`invalid canonical URL: "${canonHref}"`);
      }
    }
  }

  // 4. H1
  const h1Els = $('h1');
  if (h1Els.length !== 1) {
    issues.push(`expected exactly 1 <h1>, found ${h1Els.length}`);
  } else if (!h1Els.first().text().trim()) {
    issues.push('<h1> has no text');
  }

  // 5. Images alt
  let missingAltCount = 0;
  $('img').each((_, el) => {
    if ($(el).attr('alt') === undefined) {
      missingAltCount++;
    }
  });
  if (missingAltCount > 0) {
    issues.push(`${missingAltCount} <img> element(s) missing alt attribute`);
  }

  // 6. html lang
  const lang = ($('html').attr('lang') || '').trim();
  if (!lang) {
    issues.push('<html> missing lang attribute');
  }

  // 7. robots noindex
  const robotsMetas = $('meta[name]').filter(
    (_, el) => ($(el).attr('name') || '').trim().toLowerCase() === 'robots',
  );
  let hasNoindex = false;
  robotsMetas.each((_, el) => {
    const tokens = ($(el).attr('content') || '')
      .toLowerCase()
      .split(/[\s,]+/)
      .filter(Boolean);
    if (tokens.includes('noindex')) {
      hasNoindex = true;
    }
  });
  if (
    xRobotsTag &&
    xRobotsTag
      .toLowerCase()
      .split(/[\s,]+/)
      .includes('noindex')
  ) {
    hasNoindex = true;
  }
  if (hasNoindex) {
    issues.push('robots noindex directive present');
  }

  // 8. JSON-LD
  $('script[type]').each((idx, el) => {
    const type = ($(el).attr('type') || '').trim().toLowerCase();
    if (type !== 'application/ld+json') return;
    const raw = $(el).text().trim();
    if (!raw) {
      issues.push(`empty JSON-LD block #${idx + 1}`);
      return;
    }
    try {
      JSON.parse(raw);
    } catch (err) {
      issues.push(`invalid JSON-LD block #${idx + 1}: ${err.message}`);
    }
  });

  // 9. Links check and internal link collection
  let missingHrefCount = 0;
  let jsHrefCount = 0;
  $('a').each((_, el) => {
    const rawHref = $(el).attr('href');
    if (rawHref === undefined || rawHref.trim() === '') {
      missingHrefCount++;
      return;
    }
    const trimmed = rawHref.trim();
    if (/^javascript:/i.test(trimmed)) {
      jsHrefCount++;
      return;
    }
    if (/^(#|mailto:|tel:|data:|blob:)/i.test(trimmed)) {
      return;
    }
    let resolved;
    try {
      resolved = new URL(trimmed, finalUrl.href);
    } catch {
      return;
    }
    if (
      (resolved.protocol === 'http:' || resolved.protocol === 'https:') &&
      resolved.host.toLowerCase() === baseUrl.host.toLowerCase()
    ) {
      resolved.hash = '';
      if (!internalLinksMap.has(resolved.href)) {
        internalLinksMap.set(resolved.href, finalUrl.pathname);
      }
    }
  });
  if (missingHrefCount > 0) {
    issues.push(`${missingHrefCount} <a> element(s) missing href`);
  }
  if (jsHrefCount > 0) {
    issues.push(`${jsHrefCount} <a> element(s) with javascript: href`);
  }

  return { title, description, issues };
}

async function checkInternalLink(linkUrl, foundOn, baseUrl) {
  const tryMethod = async (method) => {
    const res = await fetchWithChain(linkUrl, baseUrl, method);
    if (res.status !== null && res.status >= 200 && res.status < 300) {
      return { ok: true, status: res.status, method };
    }
    return {
      ok: false,
      status: res.status,
      error: res.reason,
      method,
    };
  };

  const headAttempt = await tryMethod('HEAD');
  if (headAttempt.ok) {
    return { url: linkUrl, foundOn, ...headAttempt };
  }

  const getAttempt = await tryMethod('GET');
  return { url: linkUrl, foundOn, ...getAttempt };
}

async function checkRobots(baseUrl) {
  const robotsUrl = new URL('/robots.txt', baseUrl.origin).href;
  const issues = [];
  let status = null;
  let hasSitemap = false;

  try {
    const res = await fetch(robotsUrl, {
      headers: { 'user-agent': USER_AGENT },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    status = res.status;
    const text = await res.text();
    if (res.status !== 200) {
      issues.push(`/robots.txt returned HTTP ${res.status}`);
    } else {
      hasSitemap = /^\s*Sitemap:\s*\S+/im.test(text);
      if (!hasSitemap) {
        issues.push('/robots.txt missing Sitemap line');
      }
    }
  } catch (err) {
    issues.push(`/robots.txt request failed: ${err.message}`);
  }

  return { ok: issues.length === 0, status, hasSitemap, issues };
}

async function checkSitemap(baseUrl, direct200Paths) {
  const sitemapUrl = new URL('/sitemap.xml', baseUrl.origin).href;
  const issues = [];
  let status = null;
  let urlCount = 0;
  const missingPaths = [];

  try {
    const res = await fetch(sitemapUrl, {
      headers: { 'user-agent': USER_AGENT },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    status = res.status;
    const xmlText = await res.text();

    if (res.status !== 200) {
      issues.push(`/sitemap.xml returned HTTP ${res.status}`);
      return { ok: false, status, urlCount, missingPaths, issues };
    }

    const $ = cheerio.load(xmlText, { xml: true });
    const hasRoot = $('urlset').length > 0 || $('sitemapindex').length > 0;
    const locEls = $('loc');

    if (!hasRoot || locEls.length === 0) {
      issues.push('/sitemap.xml did not parse as a valid sitemap with <loc> entries');
      return { ok: false, status, urlCount, missingPaths, issues };
    }

    const listedPaths = new Set();
    locEls.each((_, el) => {
      const raw = $(el).text().trim();
      if (!raw) return;
      try {
        const u = new URL(raw, baseUrl.origin);
        listedPaths.add(u.pathname);
        urlCount++;
      } catch {
        issues.push(`/sitemap.xml contains invalid <loc>: "${raw}"`);
      }
    });

    for (const p of direct200Paths) {
      if (!listedPaths.has(p)) {
        missingPaths.push(p);
      }
    }

    if (missingPaths.length > 0) {
      issues.push(`/sitemap.xml missing ${missingPaths.length} direct-200 old path(s)`);
    }
  } catch (err) {
    issues.push(`/sitemap.xml request failed: ${err.message}`);
  }

  return {
    ok: issues.length === 0,
    status,
    urlCount,
    missingPaths,
    issues,
  };
}

export async function runCheck({
  base,
  urlsFile = DEFAULT_URLS_FILE,
  concurrency = 4,
  allowLive = false,
  strict = false,
}) {
  if (!base) {
    throw new Error('--base is required');
  }

  let baseUrl;
  try {
    baseUrl = new URL(base);
  } catch {
    throw new Error(`Invalid --base URL: ${base}`);
  }

  if (baseUrl.protocol !== 'http:' && baseUrl.protocol !== 'https:') {
    throw new Error(`--base must use http or https: ${base}`);
  }

  if (baseUrl.hostname.toLowerCase().endsWith('nktt.edu.in') && !allowLive) {
    throw new Error(
      `Refusing to run against live host (${baseUrl.hostname}) without --allow-live`,
    );
  }

  const rawUrls = await readFile(urlsFile, 'utf8');
  const paths = rawUrls
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'));

  const fetched = await runPool(paths, concurrency, (urlPath) =>
    fetchWithChain(urlPath, baseUrl, 'GET'),
  );

  const internalLinksMap = new Map();
  const seoCache = new Map(); // finalUrl -> { title, description, issues }
  const titleToFinalUrls = new Map();
  const descToFinalUrls = new Map();

  for (const item of fetched) {
    if (!item.isHtml || item.html === null) continue;

    if (!seoCache.has(item.finalUrl)) {
      const seo = analyzeHtmlPage(
        item.html,
        item.finalUrl,
        baseUrl,
        item.xRobotsTag,
        internalLinksMap,
      );
      seoCache.set(item.finalUrl, seo);

      if (seo.title) {
        if (!titleToFinalUrls.has(seo.title)) {
          titleToFinalUrls.set(seo.title, new Set());
        }
        titleToFinalUrls.get(seo.title).add(item.finalUrl);
      }

      if (seo.description) {
        if (!descToFinalUrls.has(seo.description)) {
          descToFinalUrls.set(seo.description, new Set());
        }
        descToFinalUrls.get(seo.description).add(item.finalUrl);
      }
    }
  }

  // Flag duplicate titles and descriptions across distinct final URLs
  for (const [title, urlSet] of titleToFinalUrls) {
    if (urlSet.size > 1) {
      for (const u of urlSet) {
        seoCache.get(u).issues.push(`duplicate <title> "${title}" (${urlSet.size} pages)`);
      }
    }
  }

  for (const [, urlSet] of descToFinalUrls) {
    if (urlSet.size > 1) {
      for (const u of urlSet) {
        seoCache.get(u).issues.push(`duplicate meta description (${urlSet.size} pages)`);
      }
    }
  }

  const results = fetched.map((item) => {
    const seo = item.finalUrl ? seoCache.get(item.finalUrl) : null;
    return {
      path: item.path,
      pass: item.pass,
      reason: item.reason,
      status: item.status,
      finalUrl: item.finalUrl,
      finalPath: item.finalPath,
      chain: item.chain,
      seoIssues: seo ? [...seo.issues] : [],
    };
  });

  // Check distinct internal links
  const internalLinkEntries = [...internalLinksMap.entries()];
  const internalLinkResults = await runPool(
    internalLinkEntries,
    concurrency,
    ([linkUrl, foundOn]) => checkInternalLink(linkUrl, foundOn, baseUrl),
  );
  const brokenInternalLinks = internalLinkResults.filter((l) => !l.ok);

  // Check robots.txt and sitemap.xml
  const direct200Paths = [];
  for (const r of results) {
    if (r.chain.length === 1 && r.chain[0].status === 200 && r.finalPath) {
      direct200Paths.push(r.finalPath);
    }
  }

  const [robots, sitemap] = await Promise.all([
    checkRobots(baseUrl),
    checkSitemap(baseUrl, [...new Set(direct200Paths)]),
  ]);

  const failedUrls = results.filter((r) => !r.pass);
  const seoProblemPages = [...seoCache.entries()]
    .filter(([, seo]) => seo.issues.length > 0)
    .map(([url, seo]) => ({
      path: new URL(url).pathname,
      issues: seo.issues,
    }));

  const hasFailures = failedUrls.length > 0;
  const hasWarnings =
    seoProblemPages.length > 0 ||
    brokenInternalLinks.length > 0 ||
    !robots.ok ||
    !sitemap.ok;

  const exitCode = hasFailures || (strict && hasWarnings) ? 1 : 0;

  return {
    base: baseUrl.origin,
    urlsFile,
    strict,
    summary: {
      total: results.length,
      passed: results.length - failedUrls.length,
      failed: failedUrls.length,
      seoWarningPages: seoProblemPages.length,
      internalLinksChecked: internalLinkResults.length,
      brokenInternalLinks: brokenInternalLinks.length,
      robotsOk: robots.ok,
      sitemapOk: sitemap.ok,
    },
    exitCode,
    results,
    seoProblemPages,
    brokenInternalLinks,
    robots,
    sitemap,
  };
}

export function formatSummary(report) {
  const lines = [];
  const { summary } = report;
  lines.push(`URL Check Report for ${report.base}`);
  lines.push(
    `Old URLs: ${summary.passed}/${summary.total} passed, ${summary.failed} failed`,
  );

  for (const r of report.results.filter((x) => !x.pass)) {
    lines.push(`  FAIL ${r.path} -> ${r.reason}`);
  }

  lines.push(`SEO Warnings: ${summary.seoWarningPages} page(s) with issues`);
  for (const p of report.seoProblemPages) {
    lines.push(`  WARN ${p.path}: ${p.issues.join('; ')}`);
  }

  lines.push(
    `Internal Links: ${summary.internalLinksChecked} checked, ${summary.brokenInternalLinks} broken`,
  );
  for (const l of report.brokenInternalLinks) {
    lines.push(
      `  BROKEN ${l.url} (${l.status ?? l.error}) linked from ${l.foundOn}`,
    );
  }

  lines.push(
    `robots.txt: ${report.robots.ok ? 'OK' : `WARN (${report.robots.issues.join('; ')})`}`,
  );
  lines.push(
    `sitemap.xml: ${report.sitemap.ok ? `OK (${report.sitemap.urlCount} URLs)` : `WARN (${report.sitemap.issues.join('; ')})`}`,
  );
  if (report.sitemap.missingPaths.length > 0) {
    lines.push(
      `  Missing from sitemap.xml: ${report.sitemap.missingPaths.join(', ')}`,
    );
  }

  lines.push(
    `Result: ${report.exitCode === 0 ? 'PASS' : 'FAIL'}${report.strict ? ' (strict)' : ''}`,
  );
  return lines.join('\n');
}

async function main() {
  const { values } = parseArgs({
    options: {
      base: { type: 'string' },
      urls: { type: 'string' },
      concurrency: { type: 'string', default: '4' },
      json: { type: 'string' },
      'allow-live': { type: 'boolean', default: false },
      strict: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
    strict: true,
  });

  if (values.help) {
    console.log(
      'Usage: node tools/url-check/check-urls.mjs --base <url> [--urls file] [--concurrency 4] [--json out.json] [--allow-live] [--strict]',
    );
    process.exit(0);
  }

  const concurrency = Number.parseInt(values.concurrency, 10);
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    console.error('Error: --concurrency must be a positive integer');
    process.exit(1);
  }

  const report = await runCheck({
    base: values.base,
    urlsFile: values.urls ? path.resolve(values.urls) : DEFAULT_URLS_FILE,
    concurrency,
    allowLive: values['allow-live'],
    strict: values.strict,
  });

  if (values.json) {
    await writeFile(
      path.resolve(values.json),
      JSON.stringify(report, null, 2) + '\n',
      'utf8',
    );
  }

  console.log(formatSummary(report));
  process.exit(report.exitCode);
}

const isEntrypoint =
  process.argv[1] &&
  realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  main().catch((err) => {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  });
}
