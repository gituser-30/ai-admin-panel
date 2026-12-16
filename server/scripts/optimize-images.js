#!/usr/bin/env node
// Generate responsive webp variants for every raster image under sites/<siteId>/assets.
// Usage: node scripts/optimize-images.js [--domain www.nktt.edu.in | --site-id <id>] [--dry-run] [--prune]
// Idempotent: unchanged originals (same content hash, variants present) are skipped.
import fs from 'fs/promises';
import path from 'path';
import { pathToFileURL } from 'url';
import {
  processImage,
  updateManifest,
  getManifest,
  pruneDerived,
  isRasterPath
} from '../src/services/images/variants.js';
import { siteDirOf, derivedDirOf, publicUrlForOriginal } from '../src/services/images/paths.js';

export function parseArgs(argv) {
  const out = { domain: 'www.nktt.edu.in', siteId: null, dryRun: false, prune: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--dry-run') out.dryRun = true;
    else if (a === '--prune') out.prune = true;
    else if (a === '--domain') out.domain = argv[++i];
    else if (a === '--site-id') out.siteId = argv[++i];
    else if (a === '--help' || a === '-h') out.help = true;
    else throw new Error(`Unknown option: ${a}`);
  }
  return out;
}

async function resolveSiteId({ domain, siteId }) {
  if (siteId) return siteId;
  // The database is only used to map a domain to its site id.
  const { default: mongoose } = await import('mongoose');
  const { Site } = await import('../src/models/Site.js');
  const { env } = await import('../src/config/env.js');
  await mongoose.connect(env.MONGO_URI);
  try {
    const site = await Site.findOne({ domain: String(domain).toLowerCase() }).select('_id').lean();
    if (!site) throw new Error(`No site found for domain ${domain}`);
    return String(site._id);
  } finally {
    await mongoose.disconnect();
  }
}

async function* walk(dir) {
  let entries = [];
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(full);
    else if (e.isFile()) yield full;
  }
}

const mb = (n) => `${(n / 1048576).toFixed(2)} MB`;

export async function optimizeSite(siteId, { dryRun = false, prune = false, out = console.log } = {}) {
  const assetsDir = path.join(siteDirOf(siteId), 'assets');
  const files = [];
  for await (const f of walk(assetsDir)) if (isRasterPath(f)) files.push(f);

  const manifestBefore = getManifest(siteId).images;
  const stats = { files: files.length, generated: 0, unchanged: 0, skipped: 0, errors: 0, pruned: 0 };
  const originals = [];
  let originalTotal = 0;
  let variantsTotal = 0; // bytes of the largest variant per image (what a big screen would download)
  const pending = {};
  const seenUrls = new Set();

  const flush = async () => {
    const batch = { ...pending };
    for (const k of Object.keys(pending)) delete pending[k];
    if (!Object.keys(batch).length || dryRun) return;
    const staleLists = await updateManifest(siteId, (m) => {
      const stale = [];
      for (const [url, entry] of Object.entries(batch)) {
        if (m.images[url]) stale.push([entry, m.images[url]]);
        m.images[url] = entry;
      }
      return stale;
    });
    for (const [next, prev] of staleLists) {
      const keep = new Set(next.variants.map((v) => v.url));
      for (const v of prev.variants || []) {
        if (!keep.has(v.url)) {
          await fs.rm(path.join(derivedDirOf(siteId), path.basename(v.url)), { force: true }).catch(() => {});
        }
      }
    }
  };

  const queue = [...files];
  const worker = async () => {
    while (queue.length) {
      const file = queue.shift();
      const url = publicUrlForOriginal(siteId, file);
      seenUrls.add(url);
      const st = await fs.stat(file);
      originals.push({ url, bytes: st.size });
      originalTotal += st.size;
      let res;
      if (dryRun) {
        // dry run: report what would change without writing anything
        res = { status: manifestBefore[url] ? 'unchanged?' : 'generated?' };
      } else {
        res = await processImage(siteId, url, manifestBefore[url] || null);
      }
      if (res.status === 'generated' || res.status === 'generated?') stats.generated += 1;
      else if (res.status === 'unchanged' || res.status === 'unchanged?') stats.unchanged += 1;
      else if (res.status === 'error') stats.errors += 1;
      else stats.skipped += 1;
      if (res.status === 'generated') {
        pending[url] = res.entry;
        if (Object.keys(pending).length >= 25) await flush();
      }
      const entry = res.entry || manifestBefore[url];
      if (entry?.variants?.length) variantsTotal += entry.variants[entry.variants.length - 1].bytes;
      else variantsTotal += st.size; // no variant: the original is served
    }
  };
  await Promise.all([worker(), worker()]);
  await flush();

  if (prune) {
    if (!dryRun) {
      // forget manifest entries whose original is gone, then remove unreferenced derived files
      await updateManifest(siteId, async (m) => {
        for (const url of Object.keys(m.images)) {
          if (!seenUrls.has(url)) delete m.images[url];
        }
      });
    }
    const removed = await pruneDerived(siteId, { dryRun });
    stats.pruned = removed.length;
  }

  originals.sort((a, b) => b.bytes - a.bytes);
  out(`Site ${siteId}${dryRun ? ' (dry run, nothing written)' : ''}`);
  out(`Raster files: ${stats.files}  generated: ${stats.generated}  unchanged: ${stats.unchanged}  skipped: ${stats.skipped}  errors: ${stats.errors}${prune ? `  pruned: ${stats.pruned}` : ''}`);
  out(`Originals total: ${mb(originalTotal)}`);
  out(`Largest variant per image, total: ${mb(variantsTotal)}${dryRun ? ' (estimate from existing manifest only)' : ''}`);
  out('10 biggest originals:');
  for (const o of originals.slice(0, 10)) out(`  ${mb(o.bytes).padStart(10)}  ${o.url}`);
  return { ...stats, originalTotal, variantsTotal, biggest: originals.slice(0, 10) };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log('node scripts/optimize-images.js [--domain www.nktt.edu.in | --site-id <id>] [--dry-run] [--prune]');
    return;
  }
  const siteId = await resolveSiteId(args);
  await optimizeSite(siteId, args);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().then(
    () => process.exit(0),
    (err) => {
      console.error(err.message);
      process.exit(1);
    }
  );
}
