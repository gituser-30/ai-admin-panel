import fs from 'fs';
import path from 'path';
import { ThemeAsset } from '../../models/ThemeAsset.js';
import { STORAGE_ROOT } from '../../config/env.js';

/** Absolute file for a /assets/... public URL, or null when it is not a safe local file. */
export function assetFileFromUrl(url) {
  const clean = String(url || '').split(/[?#]/)[0];
  if (!clean.startsWith('/assets/')) return null;
  const root = path.resolve(STORAGE_ROOT, 'sites');
  let rel;
  try {
    rel = decodeURIComponent(clean.slice('/assets/'.length));
  } catch {
    return null;
  }
  const full = path.resolve(root, rel);
  return full.startsWith(root + path.sep) ? full : null;
}

const versionCache = new Map(); // file -> { mtimeMs, size, v }
/** "?v=<hash of size+mtime>" so a replaced file gets a new, immutable-cacheable URL. */
export function versionedUrl(url) {
  const file = assetFileFromUrl(url);
  if (!file) return url;
  try {
    const st = fs.statSync(file);
    let hit = versionCache.get(file);
    if (!hit || hit.mtimeMs !== st.mtimeMs || hit.size !== st.size) {
      const v = (Math.abs(Math.floor(st.mtimeMs)) * 31 + st.size).toString(36);
      hit = { mtimeMs: st.mtimeMs, size: st.size, v };
      versionCache.set(file, hit);
    }
    return `${url.split('?')[0]}?v=${hit.v}`;
  } catch {
    return url;
  }
}

/**
 * Theme CSS/JS rows, deduplicated by originalUrl (the table holds stale duplicates)
 * and without files that are missing on disk.
 */
export async function getThemeAssets(siteId) {
  const rows = await ThemeAsset.find({ siteId }).sort({ order: 1, _id: 1 }).lean();
  const seen = new Set();
  const out = { css: [], js: [] };
  for (const row of rows) {
    if (row.type !== 'css' && row.type !== 'js') continue;
    const key = `${row.type}:${row.originalUrl || row.url}`;
    if (seen.has(key)) continue;
    const file = assetFileFromUrl(row.url);
    if (!file || !fs.existsSync(file)) continue;
    seen.add(key);
    out[row.type].push({ url: row.url, file });
  }
  return out;
}
