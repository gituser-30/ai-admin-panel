#!/usr/bin/env node
// Page hygiene for the site, all idempotent:
//  1. paths like "/https://www.nktt.edu.in/x": moved to "/x" (or retired when "/x" exists) + Redirect from the bad path
//  2. duplicates that differ only by case or trailing slash: keep the fuller/newer page, soft-delete the other + Redirect
//  3. blank (or URL-like) titles: filled from seo.metaTitle, then the live inventory title, then the first heading
//  4. report internal links in blocks that lead nowhere (written to .tmp/broken-links.json, grouped by pattern)
// Flags: --dry-run  --inventory=<dir with inventory.csv>  --allow-remote
import fs from 'fs/promises';
import path from 'path';
import { parseArgs, connect, getSite, loadLiveBlocks, walkStrings, siteDir, TMP_DIR, fileSize } from './lib.js';

const flags = parseArgs();
const dryRun = !!flags['dry-run'];

// Paths where case is meaningful (base64 ids) are never case-folded.
const CASE_SENSITIVE = /^\/(faculty\/profile|blogs|notice|programme\/department)\//;

export function normalizePath(p) {
  let s = String(p || '/');
  try { s = decodeURIComponent(s); } catch { /* keep */ }
  s = s.replace(/\/(index|default)\.(html?|php|aspx?)$/i, '').replace(/\/+$/, '');
  return s || '/';
}

export function dupKey(p) {
  const n = normalizePath(p);
  return CASE_SENSITIVE.test(n) ? n : n.toLowerCase();
}

export function isBlankTitle(t, p) {
  const s = String(t || '').trim();
  return !s || s === p || /^https?:\/\//i.test(s) || /^\/[\w\-/]*$/.test(s);
}

export function extractLinks(strings) {
  const out = new Set();
  const attr = /\bhref\s*=\s*(["'])(.*?)\1/gis;
  for (const s of strings) {
    let m;
    attr.lastIndex = 0;
    while ((m = attr.exec(s))) out.add(m[2].trim());
    if (/^(\/[^\s]*|https?:\/\/(www\.)?nktt\.edu\.in[^\s]*)$/i.test(s.trim())) out.add(s.trim());
  }
  return [...out];
}

/** -> local path to look up, or null when external/ignorable */
export function internalPath(href) {
  let h = href.replace(/&amp;/g, '&');
  if (!h || h.startsWith('#') || /^(mailto|tel|javascript|data|sms):/i.test(h) || h.includes('{{')) return null;
  if (/^https?:\/\//i.test(h)) {
    let u;
    try { u = new URL(h); } catch { return null; }
    if (!/^(www\.)?nktt\.edu\.in$/i.test(u.hostname)) return null;
    h = u.pathname;
  } else if (h.startsWith('//')) return null;
  else if (!h.startsWith('/')) return null; // relative links are page-relative: not judged here
  h = h.split('#')[0].split('?')[0];
  return h;
}

export function patternOf(p) {
  const segs = p.split('/').filter(Boolean).map((s) => (/^[A-Za-z0-9+_]{20,}={0,2}$/.test(s) || /^[A-Za-z0-9]{2,}={1,2}$/.test(s) ? ':id' : s));
  return '/' + segs.slice(0, 2).join('/') + (segs.length > 2 ? '/...' : '');
}

async function loadInventoryTitles(dir) {
  const map = new Map();
  try {
    const csv = await fs.readFile(path.join(dir, 'inventory.csv'), 'utf8');
    for (const line of csv.split('\n').slice(1)) {
      const m = line.match(/^https?:\/\/[^/,]+([^,]*),(\d+),/);
      if (!m || m[2] !== '200') continue;
      const rest = line.slice(m[0].length);
      const fin = rest.match(/^([^,]*),\d+,(?:"((?:[^"]|"")*)"|([^,]*))/);
      if (fin && /^https?:\/\/[^/]+(\/.*)?$/.test(fin[1])) {
        const finalPath = new URL(fin[1]).pathname;
        const reqPath = m[1] || '/';
        if (normalizePath(finalPath) !== normalizePath(reqPath)) continue; // redirected: title belongs to another page
      }
      map.set(normalizePath(m[1] || '/'), (fin?.[2] ?? fin?.[3] ?? '').replace(/""/g, '"'));
    }
  } catch { /* no inventory */ }
  return map;
}

async function main() {
  const { client, db } = await connect(flags);
  try {
    const site = await getSite(db);
    const pages = db.collection('pages');
    const redirects = db.collection('redirects');
    const invDir = typeof flags.inventory === 'string' ? flags.inventory : path.join(TMP_DIR, 'live-inventory');
    const titles = await loadInventoryTitles(invDir);
    const r = { brokenPathFixed: 0, brokenPathRetired: 0, dupRetired: 0, titlesFilled: 0, redirectsAdded: 0, emptyPages: [], foreignPages: 0 };

    const addRedirect = async (from, to) => {
      if (from === to) return;
      if (await redirects.findOne({ siteId: site._id, fromPath: from })) return;
      if (!dryRun) await redirects.insertOne({ siteId: site._id, fromPath: from, toPath: to, statusCode: 301, createdAt: new Date(), updatedAt: new Date(), __v: 0 });
      r.redirectsAdded++;
    };
    const retire = async (page) => { if (!dryRun) await pages.updateOne({ _id: page._id }, { $set: { deletedAt: new Date(), status: 'draft' } }); };

    r.foreignPages = await pages.countDocuments({ siteId: { $ne: site._id }, deletedAt: null });

    // 1. "/https://host/x"
    for (const p of await pages.find({ siteId: site._id, deletedAt: null, path: /^\/https?:\/+/i }).toArray()) {
      let target;
      try { target = normalizePath(new URL(p.path.slice(1)).pathname); } catch { continue; }
      const other = await pages.findOne({ siteId: site._id, deletedAt: null, path: target });
      if (other) { await retire(p); r.brokenPathRetired++; }
      else {
        if (!dryRun) await pages.updateOne({ _id: p._id }, { $set: { path: target, slug: target.replace(/^\//, '').replace(/\//g, '-').toLowerCase() || 'home' } });
        r.brokenPathFixed++;
      }
      await addRedirect(p.path, target);
    }

    // 2. duplicates by case / trailing slash
    const live = await pages.find({ siteId: site._id, deletedAt: null }).project({ path: 1, blockIds: 1, updatedAt: 1, title: 1, status: 1 }).toArray();
    const groups = new Map();
    for (const p of live) { const k = dupKey(p.path); (groups.get(k) || groups.set(k, []).get(k)).push(p); }
    for (const [, g] of groups) {
      if (g.length < 2) continue;
      g.sort((a, b) => (b.status === 'published') - (a.status === 'published') || (b.blockIds?.length || 0) - (a.blockIds?.length || 0) || (a.path.length - b.path.length) || (new Date(b.updatedAt) - new Date(a.updatedAt)));
      const [keep, ...rest] = g;
      for (const d of rest) { await retire(d); await addRedirect(d.path, keep.path); r.dupRetired++; }
    }

    // 3. titles
    const blockless = [];
    for (const p of await pages.find({ siteId: site._id, deletedAt: null }).project({ title: 1, path: 1, seo: 1, blockIds: 1 }).toArray()) {
      if (!(p.blockIds || []).length) blockless.push(p.path);
      if (!isBlankTitle(p.title, p.path)) continue;
      const t = (p.seo?.metaTitle || '').trim() || (titles.get(normalizePath(p.path)) || '').trim();
      const human = normalizePath(p.path).split('/').filter(Boolean).pop()?.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) || '';
      const useT = t && !isBlankTitle(t, p.path) ? t : human; // last resort: the last path segment, readable
      if (!useT) { console.log(`[fix-pages] no title source for ${p.path}`); continue; }
      if (!(t && !isBlankTitle(t, p.path))) console.log(`[fix-pages] title for ${p.path} guessed from the path: ${useT}`);
      if (!dryRun) await pages.updateOne({ _id: p._id }, { $set: { title: useT } });
      r.titlesFilled++;
    }
    r.emptyPages = blockless;

    // 4. broken internal links
    const blocks = await loadLiveBlocks(db, site);
    const menus = await db.collection('menus').find({ siteId: site._id }).toArray();
    const pubNow = new Set((await pages.find({ siteId: site._id, status: 'published', deletedAt: null }).project({ path: 1 }).toArray()).map((p) => normalizePath(p.path)));
    const pubFold = new Set([...pubNow].map((p) => p.toLowerCase()));
    const reds = new Set((await redirects.find({ siteId: site._id }).toArray()).map((x) => normalizePath(x.fromPath).toLowerCase()));
    const filesRoot = path.join(siteDir(site._id), 'files');
    const links = new Map(); // path -> count
    for (const href of extractLinks([...walkStrings(blocks), ...walkStrings(menus)])) {
      const p = internalPath(href);
      if (p) links.set(p, (links.get(p) || 0) + 1);
    }
    const broken = [];
    for (const [p, n] of links) {
      const norm = normalizePath(p);
      if (/^\/(assets|api|uploads\/|forms\/|admin|storage)\b/.test(norm) && !/\.(pdf|docx?|xlsx?)$/i.test(norm)) continue;
      if (norm.startsWith('/public/') && pubNow.has(norm.slice(7))) { await addRedirect(norm, norm.slice(7)); continue; } // old /public/ prefix
      if (pubNow.has(norm) || pubFold.has(norm.toLowerCase()) || reds.has(norm.toLowerCase())) continue;
      if (/\.[a-z0-9]{2,5}$/i.test(norm) && (await fileSize(path.join(filesRoot, norm))) > 0) continue;
      broken.push({ path: p, count: n });
    }
    const byPattern = {};
    for (const b of broken) { const k = patternOf(b.path); (byPattern[k] ||= []).push(b.path); }
    const report = path.join(TMP_DIR, 'broken-links.json');
    await fs.mkdir(TMP_DIR, { recursive: true });
    await fs.writeFile(report, JSON.stringify({ total: broken.length, byPattern, emptyPages: r.emptyPages }, null, 1));
    console.log('[fix-pages] broken internal links by pattern:');
    for (const [k, v] of Object.entries(byPattern).sort((a, b) => b[1].length - a[1].length)) console.log(`   ${String(v.length).padStart(4)}  ${k}  e.g. ${v[0].slice(0, 80)}`);
    console.log('[fix-pages] summary', JSON.stringify({ dryRun, ...r, emptyPages: r.emptyPages.length, brokenLinkPaths: broken.length, report }));
  } finally {
    await client.close();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => { console.error('[fix-pages] failed:', e.message); process.exit(1); });
}
