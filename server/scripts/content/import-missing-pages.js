#!/usr/bin/env node
// Imports pages that exist on the live site but not in the database, using the clone pipeline's own step
// functions (capture -> assets -> segment -> collections -> build) one page at a time, in incremental mode:
// no crawling, no screenshots, no visual diff, the existing global header block is reused.
//   node scripts/content/import-missing-pages.js [--paths=/a,/b] [--dry-run] [--pause=4000] [--allow-remote]
// Politeness: every request to the live site (the page itself, and any file the asset step downloads) goes through a
// single queue, 1.5 s apart. The browser only loads the HTML document (css/js/images/fonts are aborted: the pipeline
// re-downloads what it needs itself). Stops after 5 consecutive errors. The Groq key is blanked so no page text leaves the machine.
import fs from 'fs/promises';
import path from 'path';
import { parseArgs, connect, getSite, isLocalMongoUri, PoliteFetcher, LIVE_ORIGIN, LIVE_HOST_RE, TMP_DIR } from './lib.js';

process.env.GROQ_API_KEY = '';
const flags = parseArgs();
const dryRun = !!flags['dry-run'];
const DEFAULT_PATHS = ['/iqac/institutional-distinctiveness', '/library/online-access'];
const paths = typeof flags.paths === 'string' ? flags.paths.split(',').map((s) => s.trim()).filter(Boolean) : DEFAULT_PATHS;
const pauseMs = Number(flags.pause) || 4000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Serialises every global fetch aimed at the live site, 1.5 s apart (the clone asset step is otherwise parallel). */
function throttleLiveFetch(stopper) {
  const realFetch = globalThis.fetch;
  let chain = Promise.resolve();
  let last = 0;
  globalThis.fetch = (input, init) => {
    let host = '';
    try { host = new URL(typeof input === 'string' ? input : input.url || String(input)).hostname; } catch { /* ignore */ }
    if (!LIVE_HOST_RE.test(host)) return realFetch(input, init);
    const run = chain.then(async () => {
      if (stopper.stopped) throw new Error('stopped after consecutive errors');
      const wait = last + 1500 - Date.now();
      if (wait > 0) await sleep(wait);
      try {
        const res = await realFetch(input, { ...init, headers: { ...(init?.headers || {}), 'User-Agent': 'Mozilla/5.0 (compatible; SiteMigrationBot/1.0)' } });
        stopper.note(res.status >= 500 || res.status === 429);
        return res;
      } catch (e) { stopper.note(true); throw e; } finally { last = Date.now(); }
    });
    chain = run.catch(() => {});
    return run;
  };
}

function textWords(html, cheerio) {
  const $ = cheerio.load(html);
  $('script,style,noscript,template').remove();
  return new Set(($('body').text().toLowerCase().match(/[a-z0-9ऀ-ॿ]{4,}/g) || []));
}

async function main() {
  const { client, db } = await connect(flags);
  const report = { imported: [], alreadyThere: [], notOnLive: [], titleMismatch: [], lowTextMatch: [] };
  try {
    const site = await getSite(db);
    const pagesColl = db.collection('pages');
    const fetcher = new PoliteFetcher();
    const stopper = { stopped: false, errs: 0, note(bad) { this.errs = bad ? this.errs + 1 : 0; if (this.errs >= 5) this.stopped = true; } };

    // 1. which of them really exist, and what do they say
    const todo = [];
    for (const p of paths) {
      const have = await pagesColl.findOne({ siteId: site._id, path: p, deletedAt: null, 'blockIds.0': { $exists: true } });
      if (have) { report.alreadyThere.push(p); continue; }
      const res = await fetcher.get(`${LIVE_ORIGIN}${p}`);
      if (!res.ok) { report.notOnLive.push(`${p} (${res.error})`); if (fetcher.stopped) break; continue; }
      const finalPath = new URL(res.finalUrl).pathname.replace(/\/+$/, '') || '/';
      if (finalPath !== p) { report.notOnLive.push(`${p} (redirects to ${finalPath})`); continue; }
      todo.push({ path: p, html: res.buf.toString('utf8') });
    }
    if (dryRun || !todo.length) { console.log('[import-missing-pages] summary', JSON.stringify({ dryRun, wouldImport: todo.map((t) => t.path), ...report })); return; }

    // 2. pipeline pieces (imported late so the env tweaks above are in force)
    const mongoose = (await import('mongoose')).default;
    const uri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/nktt_dev';
    if (!isLocalMongoUri(uri) && !flags['allow-remote']) throw new Error('non-local MONGO_URI');
    await mongoose.connect(uri);
    const cheerio = await import('cheerio');
    const { chromium } = await import('playwright');
    const { Site } = await import('../../src/models/Site.js');
    const { capturePages } = await import('../../src/services/clone/02-capture.js');
    const { processAssets } = await import('../../src/services/clone/03-assets.js');
    const { segmentPages } = await import('../../src/services/clone/04-segmenter.js');
    const { inferCollections } = await import('../../src/services/clone/05-schemaInference.js');
    const { buildSiteInDatabase } = await import('../../src/services/clone/09-builder.js');
    const { urlToPagePath } = await import('../../src/services/clone/urlUtils.js');
    throttleLiveFetch(stopper);

    const launchOpts = { headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'] };
    let real;
    try {
      real = await chromium.launch(launchOpts);
    } catch (e) {
      // the installed browser build can lag behind the playwright package: use any installed headless shell
      const cache = process.env.PLAYWRIGHT_BROWSERS_PATH || path.join(process.env.HOME || '', '.cache', 'ms-playwright');
      const dirs = (await fs.readdir(cache).catch(() => [])).filter((d) => d.startsWith('chromium_headless_shell-')).sort().reverse();
      let exe = '';
      for (const d of dirs) {
        const cand = path.join(cache, d, 'chrome-headless-shell-linux64', 'chrome-headless-shell');
        if (await fs.access(cand).then(() => true, () => false)) { exe = cand; break; }
      }
      if (!exe) throw e;
      real = await chromium.launch({ ...launchOpts, executablePath: exe });
    }
    const browser = {
      async newContext(opts) {
        const ctx = await real.newContext(opts);
        await ctx.route('**/*', (route) => {
          const req = route.request();
          if (req.resourceType() === 'document' && LIVE_HOST_RE.test(new URL(req.url()).hostname)) return route.continue();
          return route.abort();
        });
        return ctx;
      }
    };
    const siteDoc = await Site.findById(site._id);
    const hadFooter = !!siteDoc.globalBlocks?.footer;

    try {
      for (const t of todo) {
        if (stopper.stopped) break;
        const url = `${LIVE_ORIGIN}${t.path}`;
        const log = (m) => console.log('   ', m);
        const captured = await capturePages(browser, siteDoc._id, [{ url, title: url, links: [], status: 200 }], () => {}, { skipScreenshots: true });
        const assetResult = await processAssets(siteDoc._id, LIVE_ORIGIN, captured, {}, log);
        const { segmentedPages, globalHeaderSig, globalFooterSig } = await segmentPages(captured, log);
        const inferred = await inferCollections(segmentedPages, log);
        const fresh = await Site.findById(site._id);
        const { pages, totalBlocks } = await buildSiteInDatabase({
          site: fresh, siteOrigin: LIVE_ORIGIN, assetResult, segmentedPages, globalHeaderSig, globalFooterSig,
          inferredCollections: inferred, ownerId: fresh.ownerId, incremental: true, onLog: log
        });
        // the pipeline would promote this page's footer to the site-wide footer: pages here carry their own footer block
        if (!hadFooter) {
          const f = (await db.collection('sites').findOne({ _id: site._id })).globalBlocks?.footer;
          if (f) {
            await db.collection('sites').updateOne({ _id: site._id }, { $set: { 'globalBlocks.footer': null } });
            await db.collection('blocks').updateOne({ _id: f }, { $set: { isGlobal: false } });
          }
        }
        // 3. verify against the live page
        const page = await pagesColl.findOne({ siteId: site._id, path: urlToPagePath(url) });
        const liveTitle = (cheerio.load(t.html)('title').first().text() || '').trim();
        if (page && liveTitle && page.title.trim() !== liveTitle) report.titleMismatch.push(`${t.path}: db "${page.title}" vs live "${liveTitle}"`);
        const blocks = await db.collection('blocks').find({ _id: { $in: page?.blockIds || [] } }).toArray();
        const dbText = JSON.stringify(blocks.map((b) => [b.template, b.content])).toLowerCase();
        const words = [...textWords(t.html, cheerio)];
        const hit = words.filter((w) => dbText.includes(w)).length;
        const ratio = words.length ? hit / words.length : 1;
        if (ratio < 0.9) report.lowTextMatch.push(`${t.path}: ${(ratio * 100).toFixed(0)}% of live words found`);
        report.imported.push(`${t.path} (${pages.length} page, ${totalBlocks} new blocks, text match ${(ratio * 100).toFixed(0)}%)`);
        await sleep(pauseMs);
      }
    } finally {
      await real.close();
      await mongoose.disconnect();
    }
    if (stopper.stopped) report.notOnLive.push('# STOPPED after 5 consecutive errors');
    console.log('[import-missing-pages] summary', JSON.stringify({ dryRun, ...report }));
    await fs.mkdir(TMP_DIR, { recursive: true });
    await fs.writeFile(path.join(TMP_DIR, 'import-missing-pages.json'), JSON.stringify(report, null, 1));
  } finally {
    await client.close();
  }
}

main().catch((e) => { console.error('[import-missing-pages] failed:', e.message); process.exit(1); });
