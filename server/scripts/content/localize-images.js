#!/usr/bin/env node
// Brings pictures that pages load from other addresses (the old site, the S3 bucket, icon sites) into our storage,
// so they can be shrunk, cached and kept when the old site is retired. Only block content, templates and css are
// changed; the originals stay where they are. Idempotent: sites/<id>/external-images.json remembers what was fetched,
// so a re-run on freshly loaded content makes no requests. Run scripts/optimize-images.js afterwards.
// Flags: --dry-run  --offline (use only what was fetched before)  --allow-remote
import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import sharp from 'sharp';
import { parseArgs, connect, getSite, loadLiveBlocks, walkStrings, siteDir, writeAtomic, fileSize, PoliteFetcher, sniff, checkType } from './lib.js';

export const EXTERNAL_IMAGE_RE = /https?:\/\/[^"'\\)\s<>]+\.(?:jpe?g|png|webp|gif)(?=["'\\)\s<>&]|$)/gi;
const MAX_SIDE = 2000; // the site never shows a picture wider than 1920 px

/** Replaces known addresses in every string of a JSON-like value. Returns [value, replacements]. */
export function replaceUrls(value, map) {
  let n = 0;
  const walk = (v) => {
    if (typeof v === 'string') {
      return v.replace(EXTERNAL_IMAGE_RE, (u) => {
        if (!map[u]) return u;
        n += 1;
        return map[u];
      });
    }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object' && !v._bsontype && !(v instanceof Date)) {
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    }
    return v;
  };
  return [walk(value), n];
}

async function shrink(buf) {
  const img = sharp(buf, { limitInputPixels: 2e8, failOn: 'error' });
  const meta = await img.metadata();
  if ((meta.pages || 1) > 1) return { data: buf, ext: meta.format === 'webp' ? 'webp' : 'gif' }; // animated: keep
  const base = img.rotate().resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true });
  const opaque = !meta.hasAlpha || (await sharp(buf, { limitInputPixels: 2e8 }).stats()).isOpaque;
  return opaque
    ? { data: await base.flatten({ background: '#fff' }).jpeg({ quality: 86, mozjpeg: true }).toBuffer(), ext: 'jpg' }
    : { data: await base.png({ compressionLevel: 9 }).toBuffer(), ext: 'png' };
}

async function main() {
  const flags = parseArgs();
  const dryRun = !!flags['dry-run'];
  const { client, db } = await connect(flags);
  try {
    const site = await getSite(db);
    const dir = siteDir(site._id);
    const mapFile = path.join(dir, 'external-images.json');
    let map = {};
    try { map = JSON.parse(await fs.readFile(mapFile, 'utf8')); } catch { /* first run */ }

    const live = await loadLiveBlocks(db, site);
    const urls = new Set();
    for (const b of live) for (const s of walkStrings([b.template, b.content, b.css])) for (const u of s.match(EXTERNAL_IMAGE_RE) || []) urls.add(u);

    const fetcher = new PoliteFetcher({ timeoutMs: 120000 });
    const stats = { external: urls.size, known: 0, fetched: 0, failed: 0, bytesBefore: 0, bytesAfter: 0, blocksChanged: 0, replacements: 0 };
    for (const url of [...urls].sort()) {
      if (map[url] && (await fileSize(path.join(dir, 'assets', path.basename(map[url])))) > 0) { stats.known += 1; continue; }
      delete map[url];
      if (dryRun || flags.offline) { stats.failed += 1; continue; }
      const res = await fetcher.get(url);
      const problem = res.ok ? checkType(path.extname(new URL(url).pathname), sniff(res.buf), res.contentType, res.buf.length) : res.error;
      if (problem) { stats.failed += 1; console.log(`skip   ${url}: ${problem}`); continue; }
      try {
        const { data, ext } = await shrink(res.buf);
        const name = `ext-${crypto.createHash('sha256').update(url).digest('hex').slice(0, 16)}.${ext}`;
        await writeAtomic(path.join(dir, 'assets', name), data);
        map[url] = `/assets/${site._id}/assets/${name}`;
        stats.fetched += 1; stats.bytesBefore += res.buf.length; stats.bytesAfter += data.length;
        await writeAtomic(mapFile, JSON.stringify(map, null, 1));
      } catch (e) { stats.failed += 1; console.log(`skip   ${url}: ${e.message}`); }
    }

    if (!dryRun) {
      for (const b of live) {
        const [next, n] = replaceUrls({ template: b.template, content: b.content, css: b.css }, map);
        if (!n) continue;
        const set = Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined));
        await db.collection('blocks').updateOne({ _id: b._id }, { $set: set });
        stats.blocksChanged += 1; stats.replacements += n;
      }
    }
    console.log('[localize-images] summary', JSON.stringify({ dryRun, ...stats }));
    if (fetcher.stopped) process.exitCode = 2;
  } finally {
    await client.close();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => { console.error('[localize-images] failed:', e.message); process.exit(1); });
}
