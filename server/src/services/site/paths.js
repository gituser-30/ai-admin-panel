import path from 'path';
import fs from 'fs';
import { Page } from '../../models/Page.js';
import { Redirect } from '../../models/Redirect.js';
import { getSiteIndex } from './lookup.js';
import { STORAGE_ROOT } from '../../config/env.js';
import { escapeRegex } from '../../utils/security.js';

const INDEX_RE = /\/(index|default)\.(html?|php|aspx?)$/i;
export const DOC_RE = /\.(pdf|docx?|xlsx?|pptx?|zip|rar|csv|txt)$/i;

/** Thrown for malformed request paths (mapped to 400). */
export class BadPathError extends Error {}

/**
 * Local-only Location value: always one leading slash, never "//host" or "/\host".
 */
export function safeLocalPath(p) {
  const cleaned = String(p || '/').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\\/g, '/');
  return `/${cleaned.replace(/^\/+/, '')}`;
}

export function splitUrl(originalUrl) {
  const i = originalUrl.indexOf('?');
  return i === -1 ? [originalUrl, ''] : [originalUrl.slice(0, i), originalUrl.slice(i)];
}

/** Raw (still percent-encoded) path variants to try against stored paths. */
export function pathCandidates(rawPath) {
  if (/[\u0000-\u001f\u007f]/.test(rawPath)) throw new BadPathError('Bad path');
  let decoded;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    throw new BadPathError('Bad percent-encoding');
  }
  if (decoded.includes('\u0000')) throw new BadPathError('Bad path');
  let decodedUri = decoded;
  try {
    decodedUri = decodeURI(rawPath);
  } catch {
    /* handled above */
  }
  const out = new Set();
  for (const v of [rawPath, decodedUri, decoded]) {
    const base = `/${v.replace(/^[/\\]+/, '')}`;
    out.add(base);
    if (base.length > 1) out.add(base.replace(/\/+$/, '') || '/');
    const noIndex = base.replace(INDEX_RE, '') || '/';
    out.add(noIndex);
    if (noIndex.length > 1) out.add(noIndex.replace(/\/+$/, '') || '/');
  }
  return { keys: [...out], decoded };
}

/**
 * Returns { redirect } | { page, canonicalPath, exact } | {}.
 */
export async function resolvePath(site, rawPath, { preview = false }) {
  const { keys, decoded } = pathCandidates(rawPath);
  const published = { siteId: site._id, status: 'published', deletedAt: null };
  const where = preview ? { siteId: site._id, status: { $in: ['draft', 'published'] }, deletedAt: null } : published;

  let redirect = null;
  let storedPath = null;
  if (preview) {
    redirect = await Redirect.findOne({ siteId: site._id, fromPath: { $in: keys } }).lean();
  } else {
    const index = await getSiteIndex(site);
    for (const k of keys) {
      if (index.redirects.has(k)) {
        redirect = index.redirects.get(k);
        break;
      }
    }
    if (!redirect) {
      storedPath = keys.find((k) => index.paths.has(k)) || null;
      if (!storedPath) {
        const norm = (decoded.replace(INDEX_RE, '') || '/').replace(/\/+$/, '') || '/';
        storedPath = index.lower.get(norm.toLowerCase()) || null;
      }
      if (!storedPath) return { decoded };
    }
  }
  if (redirect) return { redirect };

  let page = null;
  if (storedPath) page = await Page.findOne({ ...where, path: storedPath }).lean();
  else {
    page = await Page.findOne({ ...where, path: { $in: keys } }).lean();
    if (!page && decoded !== '/') {
      const key = (decoded.replace(INDEX_RE, '') || '/').replace(/\/+$/, '') || '/';
      page = await Page.findOne({ ...where, path: { $regex: new RegExp(`^${escapeRegex(key)}/?$`, 'i') } }).lean();
    }
  }
  if (!page) return { decoded };
  return { page, exact: rawPath === page.path || rawPath === encodeURI(page.path) };
}

/** Stored file under storage/sites/<siteId>/files/<path>, or null. No traversal. */
export function resolveStorageFile(siteId, decodedPath) {
  if (decodedPath.includes('\u0000')) return null;
  const root = path.resolve(STORAGE_ROOT, 'sites', String(siteId), 'files');
  const full = path.resolve(root, `.${path.posix.normalize(`/${decodedPath}`)}`);
  if (!full.startsWith(root + path.sep)) return null;
  try {
    return fs.statSync(full).isFile() ? full : null;
  } catch {
    return null;
  }
}
