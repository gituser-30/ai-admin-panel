#!/usr/bin/env node
// Cleans the ThemeAsset rows of the site: one row per (type, originalUrl), whose file exists on disk,
// ordered like the live home page. Updates site.theme.cssAssetIds / fontAssetIds to match.
// Flags: --dry-run  --inventory=<dir with live html>  --purge-foreign (delete rows whose siteId is not a Site)  --allow-remote
//
// Judgement calls (see README):
//  * A www.nktt.edu.in/admin/assets css and a second bootstrap build are removed only when no fetched live
//    page links them. /admin/assets/css/style.css IS linked by the live contact page (form + error styles), so it stays.
import fs from 'fs/promises';
import path from 'path';
import { parseArgs, connect, getSite, siteDir, fileSize, TMP_DIR } from './lib.js';

const flags = parseArgs();
const dryRun = !!flags['dry-run'];

// Order on the live home page (head), then pages that add scripts. First match wins.
export const CSS_ORDER = [
  /\/common\/assets\/css\/style\.css/,
  /\/common\/assets\/css\/lightbox\.min\.css/,
  /fonts\.googleapis\.com\/css2/,
  /bootstrap@5\.3\.3\/dist\/css\/bootstrap\.min\.css/,
  /font-awesome\/.*\/all\.min\.css/,
  /bootstrap-icons\.css/,
  /pe-icon-7-stroke/
];
export const JS_ORDER = [
  /code\.jquery\.com\/jquery-/,
  /jquery-validation.*jquery\.validate/,
  /@popperjs\/core/,
  /bootstrap@5\.3\.3\/dist\/js\/bootstrap\.min\.js/,
  /\/common\/assets\/js\/lightbox-plus-jquery/,
  /\/common\/assets\/js\/jquery\.filterizr/
];

export function rankOf(type, originalUrl) {
  const list = type === 'css' ? CSS_ORDER : JS_ORDER;
  const i = list.findIndex((re) => re.test(originalUrl));
  return i === -1 ? list.length : i;
}

/** Suspicious extras: removed only if no live page uses them. */
export function isSuspect(row, site) {
  const u = row.originalUrl || '';
  if (/^https?:\/\/(www\.)?nktt\.edu\.in\/admin\/assets\//i.test(u)) return true;
  if (row.type === 'css' && /bootstrap@5\.3\.0\//.test(u)) return true;
  return false;
}

async function liveUsage(dir, urls) {
  const used = new Map(urls.map((u) => [u, 0]));
  let files = [];
  try { files = (await fs.readdir(dir)).filter((f) => f.endsWith('.html')); } catch { return { used, pages: 0 }; }
  for (const f of files) {
    const html = await fs.readFile(path.join(dir, f), 'utf8');
    for (const u of urls) if (html.includes(u)) used.set(u, used.get(u) + 1);
  }
  return { used, pages: files.length };
}

async function main() {
  const { client, db } = await connect(flags);
  try {
    const site = await getSite(db);
    const coll = db.collection('themeassets');
    const rows = await coll.find({ siteId: site._id }).sort({ _id: 1 }).toArray();
    const inSite = new Set([...(site.theme?.cssAssetIds || []), ...(site.theme?.fontAssetIds || [])].map(String));
    const invDir = typeof flags.inventory === 'string' ? flags.inventory : path.join(TMP_DIR, 'live-inventory', 'html');

    const groups = new Map();
    for (const r of rows) {
      const k = `${r.type}|${(r.originalUrl || r.url).trim()}`;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(r);
    }

    const suspectUrls = [...groups.values()].filter((g) => isSuspect(g[0], site)).map((g) => g[0].originalUrl);
    const { used, pages } = await liveUsage(invDir, suspectUrls);

    const keep = [];
    const drop = [];
    const notes = [];
    for (const [k, g] of groups) {
      const withFile = [];
      for (const r of g) if ((await fileSize(path.join(siteDir(r.siteId), 'assets', r.filename))) > 0) withFile.push(r);
      if (!withFile.length) { drop.push(...g); notes.push(`no file on disk for ${k}: all ${g.length} row(s) dropped`); continue; }
      const best = withFile.find((r) => inSite.has(String(r._id))) || withFile[0];
      if (isSuspect(best, site)) {
        const n = used.get(best.originalUrl) || 0;
        if (n === 0 && pages >= 100 && !inSite.has(String(best._id))) { drop.push(...g); notes.push(`dropped unused extra ${best.originalUrl}`); continue; }
        if (n === 0 && pages < 100) notes.push(`kept ${best.originalUrl}: only ${pages} live pages available to check`);
        else if (n > 0) notes.push(`kept ${best.originalUrl}: linked by ${n} live page(s)`);
        else notes.push(`kept ${best.originalUrl}: it is in site.theme (not removed automatically)`);
      }
      keep.push(best);
      drop.push(...g.filter((r) => r !== best));
    }

    // order: css and js each 0..n by live order, ties by previous order then _id
    const sortFn = (a, b) => rankOf(a.type, a.originalUrl) - rankOf(b.type, b.originalUrl) || (a.order - b.order) || (String(a._id) < String(b._id) ? -1 : 1);
    const ops = [];
    const newOrder = new Map();
    for (const type of ['css', 'js']) {
      keep.filter((r) => r.type === type).sort(sortFn).forEach((r, i) => {
        newOrder.set(String(r._id), i);
        if (r.order !== i) ops.push({ updateOne: { filter: { _id: r._id }, update: { $set: { order: i } } } });
      });
    }
    const fontKeep = keep.filter((r) => r.type === 'font');
    const keepByKey = new Map(keep.map((r) => [`${r.type}|${(r.originalUrl || r.url).trim()}`, r]));
    const remap = (ids, type) => {
      const out = [];
      const seen = new Set();
      for (const id of ids) {
        const old = rows.find((r) => String(r._id) === String(id));
        if (!old) continue;
        const k = keepByKey.get(`${old.type}|${(old.originalUrl || old.url).trim()}`);
        if (k && !seen.has(String(k._id))) { seen.add(String(k._id)); out.push(k); }
      }
      if (type === 'css') out.sort(sortFn);
      return out.map((r) => r._id);
    };
    const cssIds = remap(site.theme?.cssAssetIds || [], 'css');
    const fontIds = remap(site.theme?.fontAssetIds || [], 'font');
    const sameIds = (a, b) => a.length === b.length && a.every((x, i) => String(x) === String(b[i]));
    const siteChanged = !sameIds(cssIds, site.theme?.cssAssetIds || []) || !sameIds(fontIds, site.theme?.fontAssetIds || []);

    let foreign = 0;
    let foreignDeleted = 0;
    const others = await coll.countDocuments({ siteId: { $ne: site._id } });
    foreign = others;
    if (flags['purge-foreign']) {
      const siteIds = (await db.collection('sites').find().project({ _id: 1 }).toArray()).map((s) => s._id);
      if (!dryRun) foreignDeleted = (await coll.deleteMany({ siteId: { $nin: siteIds } })).deletedCount;
    }

    const summary = {
      dryRun, rowsBefore: rows.length, keep: keep.length, drop: drop.length, orderChanges: ops.length,
      siteThemeRelinked: siteChanged, otherSiteRows: foreign, otherSiteRowsDeleted: foreignDeleted, liveHtmlPagesChecked: pages
    };
    for (const n of notes) console.log(' -', n);
    if (!dryRun) {
      if (drop.length) await coll.deleteMany({ _id: { $in: drop.map((r) => r._id) } });
      if (ops.length) await coll.bulkWrite(ops);
      if (siteChanged) await db.collection('sites').updateOne({ _id: site._id }, { $set: { 'theme.cssAssetIds': cssIds, 'theme.fontAssetIds': fontIds } });
    }
    console.log('[clean-theme-assets] summary', JSON.stringify(summary));
    console.log('[clean-theme-assets] css order:', keep.filter((r) => r.type === 'css').sort(sortFn).map((r) => r.originalUrl.replace(/^https?:\/\//, '').slice(0, 60)).join(' | '));
    void fontKeep;
  } finally {
    await client.close();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => { console.error('[clean-theme-assets] failed:', e.message); process.exit(1); });
}
