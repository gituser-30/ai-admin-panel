// Shared helpers for the content scripts (see README.md). Plain ESM, only uses the raw MongoDB driver.
import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { MongoClient, ObjectId } from 'mongodb';

const here = path.dirname(fileURLToPath(import.meta.url));
export const SERVER_DIR = path.resolve(here, '../..');
export const REPO_DIR = path.resolve(SERVER_DIR, '..');
export const TMP_DIR = path.join(REPO_DIR, '.tmp');
export const STORAGE_ROOT = process.env.NKTT_STORAGE_ROOT
  ? path.resolve(process.env.NKTT_STORAGE_ROOT)
  : path.join(SERVER_DIR, 'storage');

dotenv.config({ path: path.join(REPO_DIR, '.env') });
dotenv.config({ path: path.join(SERVER_DIR, '.env') });

export const LIVE_HOST_RE = /(^|\.)nktt\.edu\.in$/i;
export const LIVE_ORIGIN = 'https://www.nktt.edu.in';
export const DOC_EXT_RE = /\.(pdf|docx?|xlsx?|pptx?|zip|rar|csv|txt)$/i;

export function parseArgs(argv = process.argv.slice(2)) {
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const [k, v] = a.slice(2).split('=');
    if (v !== undefined) flags[k] = v;
    else if (argv[i + 1] && !argv[i + 1].startsWith('--')) flags[k] = argv[++i];
    else flags[k] = true;
  }
  return flags;
}

export function isLocalMongoUri(uri) {
  try {
    const m = String(uri).match(/^mongodb(?:\+srv)?:\/\/(?:[^@/]*@)?([^/?]+)/i);
    if (!m || /^mongodb\+srv/i.test(uri)) return false;
    return m[1].split(',').every((h) => /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(h.trim()));
  } catch {
    return false;
  }
}

export function dbNameOf(uri) {
  const m = String(uri).match(/^mongodb(?:\+srv)?:\/\/[^/]+\/([^?]+)/i);
  return m ? decodeURIComponent(m[1]) : 'nktt_dev';
}

/** Connects to MONGO_URI (default local nktt_dev). Refuses non-localhost unless --allow-remote. */
export async function connect(flags = {}) {
  const uri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/nktt_dev';
  if (!isLocalMongoUri(uri) && !flags['allow-remote']) {
    throw new Error('Refusing to use a non-localhost MONGO_URI. Pass --allow-remote if you really mean it.');
  }
  const client = await MongoClient.connect(uri, { serverSelectionTimeoutMS: 8000 });
  const db = client.db(dbNameOf(uri));
  console.log(`[db] ${db.databaseName} (${isLocalMongoUri(uri) ? 'local' : 'REMOTE'})`);
  return { client, db };
}

export async function getSite(db) {
  const domain = (process.env.SITE_DOMAIN || '').toLowerCase();
  let site = domain ? await db.collection('sites').findOne({ domain }) : null;
  if (!site) {
    const all = await db.collection('sites').find().limit(2).toArray();
    if (all.length !== 1) throw new Error('Cannot pick the site: set SITE_DOMAIN or keep exactly one site');
    site = all[0];
  }
  return site;
}

export function siteDir(siteId) {
  return path.join(STORAGE_ROOT, 'sites', String(siteId));
}

export function isInside(dir, full) {
  const rel = path.relative(dir, full);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

export async function fileSize(p) {
  try {
    const st = await fs.stat(p);
    return st.isFile() ? st.size : -1;
  } catch {
    return -1;
  }
}

export async function writeAtomic(full, data) {
  await fs.mkdir(path.dirname(full), { recursive: true });
  const tmp = `${full}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    await fs.writeFile(tmp, data);
    await fs.rename(tmp, full);
  } catch (e) {
    await fs.rm(tmp, { force: true }).catch(() => {});
    throw e;
  }
}

/** Every string inside a JSON-like value. */
export function* walkStrings(v) {
  if (typeof v === 'string') yield v;
  else if (Array.isArray(v)) for (const x of v) yield* walkStrings(x);
  else if (v && typeof v === 'object' && !(v._bsontype)) for (const x of Object.values(v)) yield* walkStrings(x);
}

/** Published, not deleted pages' blocks + the site's global blocks. */
export async function loadLiveBlocks(db, site, { allSites = false } = {}) {
  const pageQuery = allSites ? { status: 'published', deletedAt: null } : { siteId: site._id, status: 'published', deletedAt: null };
  const pages = await db.collection('pages').find(pageQuery).project({ blockIds: 1 }).toArray();
  const ids = new Set(pages.flatMap((p) => (p.blockIds || []).map(String)));
  for (const k of ['header', 'footer']) if (site.globalBlocks?.[k]) ids.add(String(site.globalBlocks[k]));
  // blocks keep the siteId of the clone run that made them, so match on _id only
  const oids = [...ids].map((x) => new ObjectId(x));
  return db.collection('blocks').find({ _id: { $in: oids } }).toArray();
}

const BAD_PATH_RE = /^\/(admin|login|logout|register|wp-admin)(\/|$|\?)/i;
export function isForbiddenLivePath(u) {
  return BAD_PATH_RE.test(u.pathname);
}

function isPrivateHost(h) {
  return /^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[?::1\]?$)/i.test(h) || /\.(local|internal)$/i.test(h);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Sequential GET-only fetcher. 1.5 s between requests to the live site (0.3 s elsewhere),
 * generic User-Agent, stops after `maxConsecutiveErrors` failures in a row.
 */
export class PoliteFetcher {
  constructor({ liveDelayMs = 1500, otherDelayMs = 300, maxConsecutiveErrors = 5, timeoutMs = 30000, maxBytes = 100 * 1024 * 1024 } = {}) {
    Object.assign(this, { liveDelayMs, otherDelayMs, maxConsecutiveErrors, timeoutMs, maxBytes });
    this.consecutiveErrors = 0;
    this.stopped = false;
    this.lastAt = new Map();
    this.requests = 0;
  }

  async get(rawUrl) {
    if (this.stopped) return { ok: false, error: 'stopped after consecutive errors', skipped: true };
    let u;
    try {
      u = new URL(rawUrl);
    } catch {
      return { ok: false, error: 'invalid url' };
    }
    for (let hop = 0; hop < 4; hop++) {
      if (!['http:', 'https:'].includes(u.protocol) || isPrivateHost(u.hostname)) return { ok: false, error: 'blocked host' };
      if (LIVE_HOST_RE.test(u.hostname) && isForbiddenLivePath(u)) return { ok: false, error: 'forbidden path', skipped: true };
      const delay = LIVE_HOST_RE.test(u.hostname) ? this.liveDelayMs : this.otherDelayMs;
      const wait = (this.lastAt.get(u.hostname) || 0) + delay - Date.now();
      if (wait > 0) await sleep(wait);
      let res;
      try {
        this.requests++;
        res = await fetch(u, {
          method: 'GET',
          redirect: 'manual',
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; SiteMigrationBot/1.0)', Accept: '*/*' },
          signal: AbortSignal.timeout(this.timeoutMs)
        });
        this.lastAt.set(u.hostname, Date.now());
        if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
          u = new URL(res.headers.get('location'), u);
          await res.arrayBuffer().catch(() => {});
          continue;
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const len = Number(res.headers.get('content-length') || 0);
        if (len > this.maxBytes) throw new Error('too large');
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length > this.maxBytes) throw new Error('too large');
        if (len && buf.length < len) throw new Error('truncated body');
        this.consecutiveErrors = 0;
        return { ok: true, buf, contentType: (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase(), finalUrl: u.toString() };
      } catch (e) {
        this.lastAt.set(u.hostname, Date.now());
        // a 404 is an answer, not an outage; only network trouble / 5xx / 429 counts toward the stop rule
        const msg = String(e.message || e);
        if (!/^HTTP 4(0[0-9]|10)$/.test(msg) || /HTTP 429/.test(msg)) {
          if (++this.consecutiveErrors >= this.maxConsecutiveErrors) this.stopped = true;
        } else this.consecutiveErrors = 0;
        return { ok: false, error: msg };
      }
    }
    return { ok: false, error: 'too many redirects' };
  }
}

/** Light content sniffing, so a soft-404 HTML page is never saved as an image/css/pdf. */
export function sniff(buf) {
  const h = buf.subarray(0, 16);
  const s = buf.subarray(0, 512).toString('latin1').trimStart().toLowerCase();
  if (h[0] === 0x89 && h.toString('latin1', 1, 4) === 'PNG') return 'png';
  if (h[0] === 0xff && h[1] === 0xd8) return 'jpeg';
  if (h.toString('latin1', 0, 3) === 'GIF') return 'gif';
  if (h.toString('latin1', 0, 4) === 'RIFF' && h.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  if (h.toString('latin1', 0, 4) === '%PDF') return 'pdf';
  if (h.toString('latin1', 0, 2) === 'PK') return 'zip';
  if (h.toString('latin1', 0, 4) === 'wOF2') return 'woff2';
  if (h.toString('latin1', 0, 4) === 'wOFF') return 'woff';
  if (h[0] === 0 && h[1] === 0 && h[2] === 1 && h[3] === 0) return 'ico';
  if (h.toString('latin1', 0, 4) === 'OTTO' || (h[0] === 0 && h[1] === 1 && h[2] === 0 && h[3] === 0) || h.toString('latin1', 0, 4) === 'true') return 'font';
  if (h.toString('latin1', 4, 12) === 'ftypavif') return 'avif';
  if (s.startsWith('<!doctype html') || s.startsWith('<html') || s.includes('<head>') && s.includes('<body')) return 'html';
  if (s.includes('<svg')) return 'svg';
  return 'other';
}

/** Is `kind` (from sniff) acceptable for a file with this extension? Returns an error string or ''. */
export function checkType(ext, kind, contentType, size) {
  ext = ext.toLowerCase().replace(/^\./, '');
  if (size <= 0) return 'empty body';
  if (kind === 'html' && !/^html?$/.test(ext)) return 'got an HTML page instead of a file';
  const rasters = new Set(['png', 'jpeg', 'gif', 'webp', 'ico', 'avif']);
  if (/^(png|jpe?g|gif|webp|ico|bmp|avif|tiff?)$/.test(ext)) {
    if (!rasters.has(kind) && !(ext === 'bmp' && contentType.startsWith('image/'))) return `not an image (${kind})`;
  } else if (ext === 'svg') {
    if (kind !== 'svg') return `not an svg (${kind})`;
  } else if (ext === 'pdf') {
    if (kind !== 'pdf') return `not a pdf (${kind})`;
  } else if (/^(docx|xlsx|pptx|zip)$/.test(ext)) {
    if (kind !== 'zip') return `not a zip container (${kind})`;
  } else if (/^woff2?$/.test(ext) || ext === 'ttf' || ext === 'otf') {
    if (!['woff', 'woff2', 'font'].includes(kind)) return `not a font (${kind})`;
  }
  return '';
}

export function pathFromAssetUrl(url) {
  const m = String(url).match(/^\/assets\/([0-9a-f]{24})\/(.+)$/);
  return m ? { siteId: m[1], rel: m[2] } : null;
}

export const ASSET_REF_RE = /\/assets\/([0-9a-f]{24})\/([A-Za-z0-9_\-.\/%]+)/g;

export function log(...a) {
  console.log(...a);
}
