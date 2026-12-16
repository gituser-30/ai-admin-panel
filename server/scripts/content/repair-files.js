#!/usr/bin/env node
// Restores files that published pages / site settings point at but that are missing on disk.
//   1. /assets/<siteId>/<rel> references: copy from a sibling site folder when the same file exists,
//      otherwise fetch the row's originalUrl and save under the exact expected filename.
//   2. Documents hosted on www.nktt.edu.in: saved to sites/<siteId>/files/<url path> (decoded).
// Flags: --dry-run  --skip-www (do not touch the live site)  --only-www  --limit=N  --report=<file>  --site-only (default also covers stale pages that carry another siteId)  --allow-remote
// Re-runnable: existing non-empty files are never touched. GET only, 1.5 s apart on the live site.
import fs from 'fs/promises';
import path from 'path';
import {
  parseArgs, connect, getSite, siteDir, STORAGE_ROOT, TMP_DIR, fileSize, writeAtomic, walkStrings,
  loadLiveBlocks, PoliteFetcher, sniff, checkType, ASSET_REF_RE, LIVE_HOST_RE, DOC_EXT_RE, isForbiddenLivePath
} from './lib.js';

const flags = parseArgs();
const dryRun = !!flags['dry-run'];
const reportFile = typeof flags.report === 'string' ? path.resolve(flags.report) : path.join(TMP_DIR, 'repair-files-unfetched.txt');

function safeRel(rel) {
  let d;
  try { d = decodeURIComponent(rel); } catch { d = rel; }
  const norm = path.posix.normalize(`/${d}`).replace(/^\/+/, '');
  if (!norm || norm.startsWith('..') || norm.includes('\0')) return null;
  return norm;
}

export function collectDocUrls(strings) {
  const out = new Set();
  const attr = /(?:href|src|data-src|data-href|content|url)\s*=\s*(["'])(.*?)\1/gis;
  const candidates = [];
  for (const s of strings) {
    candidates.push(s);
    let m;
    while ((m = attr.exec(s))) candidates.push(m[2]);
    const abs = /https?:\/\/[^\s"'<>)]+?\.(?:pdf|docx?|xlsx?|pptx?|zip|rar|csv|txt)\b/gi;
    while ((m = abs.exec(s))) candidates.push(m[0]);
  }
  for (const c of candidates) {
    const t = c.trim().replace(/&amp;/g, '&');
    if (!/^https?:\/\//i.test(t)) continue;
    let u;
    try { u = new URL(t); } catch { continue; }
    if (!LIVE_HOST_RE.test(u.hostname) || !DOC_EXT_RE.test(u.pathname)) continue;
    out.add(`${u.origin}${u.pathname}`);
  }
  return [...out];
}

async function main() {
  const { client, db } = await connect(flags);
  try {
    const site = await getSite(db);
    const siteId = String(site._id);
    const blocks = await loadLiveBlocks(db, site, { allSites: !flags['site-only'] });
    const menus = await db.collection('menus').find({ siteId: site._id }).toArray();
    const themeIds = [...(site.theme?.cssAssetIds || []), ...(site.theme?.fontAssetIds || [])];
    const themeRows = await db.collection('themeassets').find({ _id: { $in: themeIds } }).toArray();
    const strings = [...walkStrings(blocks), ...walkStrings(site), ...walkStrings(menus)];

    // css files that the site loads may point at fonts/images
    for (const row of themeRows) {
      if (row.type !== 'css') continue;
      try { strings.push(await fs.readFile(path.join(siteDir(row.siteId), 'assets', row.filename), 'utf8')); } catch { /* handled as missing below */ }
    }

    // ---- asset references
    const refs = new Set();
    for (const s of strings) {
      let m;
      ASSET_REF_RE.lastIndex = 0;
      while ((m = ASSET_REF_RE.exec(s))) refs.add(`${m[1]}/${m[2]}`);
    }
    const stats = { assetRefs: refs.size, present: 0, copied: 0, fetched: 0, derivedSkipped: 0, missingNoSource: 0, failed: 0, deferredWww: 0, docs: 0, docsPresent: 0, docsFetched: 0, docsFailed: 0 };
    const unfetched = [];
    const fetcher = new PoliteFetcher();
    const limit = Number(flags.limit) || Infinity;
    let work = 0;

    const siblingDirs = (await fs.readdir(path.join(STORAGE_ROOT, 'sites'), { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name);

    const rows = [...(await db.collection('media').find({}).project({ url: 1, webpUrl: 1, originalUrl: 1, mimeType: 1 }).toArray()),
      ...(await db.collection('themeassets').find({}).project({ url: 1, originalUrl: 1, type: 1 }).toArray())];
    const byUrl = new Map();
    for (const r of rows) if (r.url) byUrl.set(r.url, r);

    if (!flags['only-www']) {
      for (const ref of [...refs].sort()) {
        const [id, ...restParts] = ref.split('/');
        const rel = safeRel(restParts.join('/'));
        if (!rel) continue;
        if (rel.startsWith('derived/')) { stats.derivedSkipped++; continue; } // owned by the image optimiser
        const dest = path.join(siteDir(id), rel);
        if ((await fileSize(dest)) > 0) { stats.present++; continue; }
        if (work >= limit) break;
        work++;
        // 1) same file in another site folder (identical hashed name = identical source URL)
        let copied = false;
        for (const other of siblingDirs) {
          if (other === id) continue;
          const src = path.join(siteDir(other), rel);
          if ((await fileSize(src)) > 0) {
            if (!dryRun) await writeAtomic(dest, await fs.readFile(src));
            stats.copied++; copied = true;
            log(`copy   ${id}/${rel} <- ${other}`);
            break;
          }
        }
        if (copied) continue;
        // 2) fetch the original
        const row = byUrl.get(`/assets/${id}/${rel}`);
        const orig = row?.originalUrl;
        if (!orig) { stats.missingNoSource++; unfetched.push(`${id}/${rel}\tno originalUrl on record`); continue; }
        let u;
        try { u = new URL(orig); } catch { stats.missingNoSource++; unfetched.push(`${id}/${rel}\tbad originalUrl ${orig}`); continue; }
        if (LIVE_HOST_RE.test(u.hostname)) {
          if (isForbiddenLivePath(u)) { stats.failed++; unfetched.push(`${id}/${rel}\t${orig}\tnot fetched: login/admin path`); continue; }
          if (flags['skip-www']) { stats.deferredWww++; continue; }
        } else if (flags['only-www']) continue;
        if (dryRun) { log(`would fetch ${orig} -> ${id}/${rel}`); continue; }
        const res = await fetcher.get(orig);
        if (!res.ok) { stats.failed++; unfetched.push(`${id}/${rel}\t${orig}\t${res.error}`); continue; }
        const err = checkType(path.extname(rel), sniff(res.buf), res.contentType, res.buf.length);
        if (err) { stats.failed++; unfetched.push(`${id}/${rel}\t${orig}\t${err}`); continue; }
        await writeAtomic(dest, res.buf);
        stats.fetched++;
        log(`fetch  ${orig} -> ${id}/${rel} (${res.buf.length} bytes)`);
        if (fetcher.stopped) break;
      }
    }

    // ---- documents on the live site
    if (!flags['skip-www'] && !fetcher.stopped) {
      const docs = collectDocUrls(strings).sort();
      stats.docs = docs.length;
      const filesRoot = path.join(siteDir(siteId), 'files');
      for (const url of docs) {
        const u = new URL(url);
        let rel;
        try { rel = safeRel(u.pathname); } catch { rel = null; }
        if (!rel) { stats.docsFailed++; unfetched.push(`${url}\tunsafe path`); continue; }
        const dest = path.join(filesRoot, rel);
        if ((await fileSize(dest)) > 0) { stats.docsPresent++; continue; }
        if (isForbiddenLivePath(u)) { stats.docsFailed++; unfetched.push(`${url}\tnot fetched: login/admin path`); continue; }
        if (dryRun) { log(`would fetch ${url}`); continue; }
        const res = await fetcher.get(url);
        if (!res.ok) { stats.docsFailed++; unfetched.push(`${url}\t${res.error}`); if (fetcher.stopped) break; continue; }
        const err = checkType(path.extname(rel), sniff(res.buf), res.contentType, res.buf.length);
        if (err) { stats.docsFailed++; unfetched.push(`${url}\t${err}`); continue; }
        await writeAtomic(dest, res.buf);
        stats.docsFetched++;
        log(`doc    ${url} (${res.buf.length} bytes)`);
      }
    }

    if (fetcher.stopped) unfetched.push('# STOPPED: 5 consecutive request errors, re-run later');
    if (!dryRun) {
      await fs.mkdir(path.dirname(reportFile), { recursive: true });
      await fs.writeFile(reportFile, unfetched.join('\n') + (unfetched.length ? '\n' : ''));
    }
    console.log('[repair-files] summary', JSON.stringify({ dryRun, requests: fetcher.requests, ...stats, unfetched: unfetched.length, report: dryRun ? null : reportFile }));
    if (fetcher.stopped) process.exitCode = 2;
  } finally {
    await client.close();
  }
}

function log(...a) { console.log(...a); }

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => { console.error('[repair-files] failed:', e.message); process.exit(1); });
}
