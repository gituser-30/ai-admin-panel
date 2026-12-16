import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import sharp from 'sharp';
import { writeFileAtomic } from './fsutil.js';
import {
  derivedDirOf,
  manifestPathOf,
  originalPathFromUrl,
  assertSiteId
} from './paths.js';

export const VARIANT_WIDTHS = [320, 480, 768, 1024, 1440, 1920];
export const WEBP_QUALITY = 75;
export const MAX_INPUT_PIXELS = 100 * 1e6; // decompression-bomb guard (~100 megapixels)
export const CONCURRENCY = 2;
export const RASTER_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.tif', '.tiff']);

// Production is a single small Arm CPU: keep libvips caches tiny.
sharp.cache({ memory: 32, files: 0, items: 16 });
sharp.concurrency(1);

let log = console;
export function setLogger(l) {
  log = l || console;
}

// ---------- concurrency limiter (shared by uploads, the script, everything) ----------
let active = 0;
const waiters = [];
async function withSlot(fn) {
  if (active >= CONCURRENCY) await new Promise((resolve) => waiters.push(resolve));
  active += 1;
  try {
    return await fn();
  } finally {
    active -= 1;
    const next = waiters.shift();
    if (next) next();
  }
}

// ---------- manifest ----------
const emptyManifest = () => ({ version: 1, images: {} });
const cache = new Map(); // siteId -> { mtimeMs, size, data }

export function getManifest(siteId) {
  const file = manifestPathOf(siteId);
  let st;
  try {
    st = fs.statSync(file);
  } catch {
    cache.delete(String(siteId));
    return emptyManifest();
  }
  const hit = cache.get(String(siteId));
  if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size) return hit.data;
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!data || typeof data !== 'object' || typeof data.images !== 'object' || !data.images) {
      return emptyManifest();
    }
    cache.set(String(siteId), { mtimeMs: st.mtimeMs, size: st.size, data });
    return data;
  } catch (err) {
    log.warn?.(`[images] unreadable manifest for ${siteId}: ${err.message}`);
    return emptyManifest();
  }
}

async function readManifestFresh(siteId) {
  try {
    const data = JSON.parse(await fsp.readFile(manifestPathOf(siteId), 'utf8'));
    if (data && typeof data.images === 'object' && data.images) return data;
  } catch {
    /* absent or corrupt: start again, the next run regenerates */
  }
  return emptyManifest();
}

// per-site lock: in-process promise chain + a lock file so the CLI and the server do not clash
const chains = new Map();
const LOCK_STALE_MS = 30_000;

async function acquireFileLock(lockPath) {
  const deadline = Date.now() + 20_000;
  for (;;) {
    try {
      const fh = await fsp.open(lockPath, 'wx');
      await fh.close();
      return;
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
      try {
        const st = await fsp.stat(lockPath);
        if (Date.now() - st.mtimeMs > LOCK_STALE_MS) {
          await fsp.rm(lockPath, { force: true });
          continue;
        }
      } catch {
        continue;
      }
      if (Date.now() > deadline) throw new Error('Timed out waiting for the image manifest lock');
      await new Promise((r) => setTimeout(r, 25 + Math.random() * 40));
    }
  }
}

export function withSiteLock(siteId, fn) {
  const key = assertSiteId(siteId);
  const prev = chains.get(key) || Promise.resolve();
  const run = prev.catch(() => {}).then(async () => {
    const dir = derivedDirOf(key);
    await fsp.mkdir(dir, { recursive: true });
    const lockPath = path.join(dir, 'manifest.lock');
    await acquireFileLock(lockPath);
    try {
      return await fn();
    } finally {
      await fsp.rm(lockPath, { force: true }).catch(() => {});
    }
  });
  chains.set(key, run.catch(() => {}));
  return run;
}

/** Read-modify-write the manifest atomically under the site lock. mutator(manifest) edits in place. */
export function updateManifest(siteId, mutator) {
  return withSiteLock(siteId, async () => {
    const m = await readManifestFresh(siteId);
    m.version = 1;
    const result = await mutator(m);
    await writeFileAtomic(manifestPathOf(siteId), JSON.stringify(m));
    cache.delete(String(siteId));
    return result;
  });
}

// ---------- variant planning and generation ----------
export function planWidths(originalWidth) {
  const w = Math.floor(originalWidth);
  if (!(w > 0)) return [];
  const set = new Set(VARIANT_WIDTHS.filter((x) => x <= w));
  if (w < 1920) {
    const close = [...set].some((x) => Math.abs(x - w) / w < 0.1);
    if (!close) set.add(w);
  }
  return [...set].sort((a, b) => a - b);
}

export function hashBuffer(buf) {
  return crypto.createHash('sha1').update(buf).digest('hex').slice(0, 12);
}

function sanitizeBase(name) {
  return name.replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 80) || 'img';
}

export function isRasterPath(p) {
  return RASTER_EXTS.has(path.extname(p).toLowerCase());
}

/**
 * Generate variants for one original, without touching the manifest.
 * Returns { status, entry?, reason? } where status is
 * 'generated' | 'unchanged' | 'skipped' | 'error'.
 */
export async function processImage(siteId, publicUrl, existingEntry = null) {
  const original = originalPathFromUrl(siteId, publicUrl);
  if (!original) return { status: 'skipped', reason: 'not an asset url' };
  if (!isRasterPath(original)) return { status: 'skipped', reason: 'not a raster image' };

  let buf;
  try {
    buf = await fsp.readFile(original);
  } catch {
    return { status: 'skipped', reason: 'file missing' };
  }
  const sourceHash = hashBuffer(buf);

  if (existingEntry && existingEntry.sourceHash === sourceHash) {
    const dir = derivedDirOf(siteId);
    const allThere = (existingEntry.variants || []).every((v) =>
      fs.existsSync(path.join(dir, path.basename(v.url)))
    );
    if (allThere) return { status: 'unchanged', entry: existingEntry };
  }

  return withSlot(async () => {
    try {
      const probe = sharp(buf, { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'error' });
      const meta = await probe.metadata();
      if ((meta.pages || 1) > 1) return { status: 'skipped', reason: 'animated' };
      let width = meta.width || 0;
      let height = meta.height || 0;
      if (meta.orientation && meta.orientation >= 5) [width, height] = [height, width];
      if (!width || !height) return { status: 'skipped', reason: 'no dimensions' };
      if (width * height > MAX_INPUT_PIXELS) return { status: 'skipped', reason: 'too many pixels' };

      const dir = derivedDirOf(siteId);
      const base = `${sanitizeBase(path.basename(original, path.extname(original)))}-${sourceHash.slice(0, 8)}`;
      const variants = [];
      for (const w of planWidths(width)) {
        const out = await sharp(buf, { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'error' })
          .rotate()
          .resize({ width: w, withoutEnlargement: true })
          .webp({ quality: WEBP_QUALITY, effort: 4 })
          .toBuffer({ resolveWithObject: true });
        // a "variant" that is not smaller than the original only wastes bandwidth
        if (out.data.length >= buf.length) continue;
        const name = `${base}-${w}.webp`;
        await writeFileAtomic(path.join(dir, name), out.data);
        variants.push({
          w: out.info.width,
          h: out.info.height,
          bytes: out.data.length,
          url: `/assets/${assertSiteId(siteId)}/derived/${name}`
        });
      }
      return {
        status: 'generated',
        entry: { width, height, bytes: buf.length, sourceHash, variants }
      };
    } catch (err) {
      log.warn?.(`[images] skipping ${publicUrl}: ${err.message}`);
      return { status: 'error', reason: err.message };
    }
  });
}

async function removeVariantFiles(siteId, variants, keepUrls = new Set()) {
  const dir = derivedDirOf(siteId);
  for (const v of variants || []) {
    if (keepUrls.has(v.url)) continue;
    await fsp.rm(path.join(dir, path.basename(v.url)), { force: true }).catch(() => {});
  }
}

/** Generate variants for one file and record them in the manifest. Resolves to the entry, or null. */
export async function ensureVariants(siteId, publicUrl) {
  const existing = getManifest(siteId).images[publicUrl] || null;
  const res = await processImage(siteId, publicUrl, existing);
  if (res.status === 'unchanged') return res.entry;
  if (res.status !== 'generated') {
    // nothing usable (animated, corrupt, deleted...): drop a stale entry if there is one
    if (existing) await removeVariants(siteId, publicUrl);
    return null;
  }
  const old = await updateManifest(siteId, (m) => {
    const prev = m.images[publicUrl];
    m.images[publicUrl] = res.entry;
    return prev;
  });
  if (old) {
    await removeVariantFiles(siteId, old.variants, new Set(res.entry.variants.map((v) => v.url)));
  }
  return res.entry;
}

/** Remove a file's manifest entry and its derived files. */
export async function removeVariants(siteId, publicUrl) {
  const old = await updateManifest(siteId, (m) => {
    const prev = m.images[publicUrl];
    delete m.images[publicUrl];
    return prev;
  });
  if (old) await removeVariantFiles(siteId, old.variants);
  return Boolean(old);
}

/** Delete files in derived/ that no manifest entry references. Returns the list of removed names. */
export async function pruneDerived(siteId, { dryRun = false } = {}) {
  const dir = derivedDirOf(siteId);
  const manifest = await readManifestFresh(siteId);
  const keep = new Set(['manifest.json', 'manifest.lock']);
  for (const e of Object.values(manifest.images)) {
    for (const v of e.variants || []) keep.add(path.basename(v.url));
  }
  let names = [];
  try {
    names = await fsp.readdir(dir);
  } catch {
    return [];
  }
  const removed = [];
  for (const n of names) {
    if (keep.has(n)) continue;
    const full = path.join(dir, n);
    const st = await fsp.stat(full).catch(() => null);
    if (!st || !st.isFile() || n.endsWith('.tmp')) continue;
    if (!dryRun) await fsp.rm(full, { force: true });
    removed.push(n);
  }
  return removed;
}
