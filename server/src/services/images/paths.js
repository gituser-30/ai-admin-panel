import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Same location as STORAGE_ROOT in config/env.js (server/storage). Kept independent of env.js so the
// optimiser script does not need the full server configuration. NKTT_STORAGE_ROOT is for tests/tools.
const DEFAULT_ROOT = path.resolve(__dirname, '../../../storage');

export function getStorageRoot() {
  return process.env.NKTT_STORAGE_ROOT ? path.resolve(process.env.NKTT_STORAGE_ROOT) : DEFAULT_ROOT;
}

const SITE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export function assertSiteId(siteId) {
  const s = String(siteId);
  if (!SITE_ID_RE.test(s)) throw new Error('Invalid site id');
  return s;
}

export function siteDirOf(siteId) {
  return path.join(getStorageRoot(), 'sites', assertSiteId(siteId));
}

export function derivedDirOf(siteId) {
  return path.join(siteDirOf(siteId), 'derived');
}

export function manifestPathOf(siteId) {
  return path.join(derivedDirOf(siteId), 'manifest.json');
}

/** True when `full` is strictly inside `dir` (separator-aware, so sibling `<dir>x` does not match). */
export function isInside(dir, full) {
  const rel = path.relative(dir, full);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

/**
 * "/assets/<siteId>/assets/a/b.jpg" -> absolute file path inside sites/<siteId>/assets, or null.
 */
export function originalPathFromUrl(siteId, publicUrl) {
  const prefix = `/assets/${assertSiteId(siteId)}/assets/`;
  if (typeof publicUrl !== 'string' || !publicUrl.startsWith(prefix)) return null;
  let rel = publicUrl.slice(prefix.length).split(/[?#]/)[0];
  try {
    rel = decodeURIComponent(rel);
  } catch {
    return null;
  }
  if (!rel || rel.includes('\0')) return null;
  const assetsDir = path.join(siteDirOf(siteId), 'assets');
  const full = path.resolve(assetsDir, rel);
  return isInside(assetsDir, full) ? full : null;
}

export function publicUrlForOriginal(siteId, fullPath) {
  const assetsDir = path.join(siteDirOf(siteId), 'assets');
  const rel = path.relative(assetsDir, fullPath).split(path.sep).join('/');
  return `/assets/${assertSiteId(siteId)}/assets/${rel}`;
}
