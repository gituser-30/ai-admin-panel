import { Site } from '../../models/Site.js';
import { Page } from '../../models/Page.js';
import { Redirect } from '../../models/Redirect.js';

const TTL_MS = 10_000;
const siteCache = new Map(); // domain -> { at, site }
const homeCache = new Map(); // siteId -> { at, info }
const indexCache = new Map(); // siteId -> { at, index }

export function clearSiteLookups() {
  siteCache.clear();
  homeCache.clear();
  indexCache.clear();
}

export async function getSiteByDomain(domain) {
  const key = String(domain).toLowerCase();
  const hit = siteCache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.site;
  const site = await Site.findOne({ domain: key }).lean();
  siteCache.set(key, { at: Date.now(), site });
  if (siteCache.size > 50) siteCache.delete(siteCache.keys().next().value);
  return site;
}

/**
 * Home page title/description plus how often each effective title/description is used
 * across published pages, so inner pages that merely copy another page's text get derived ones.
 */
export async function getHomeInfo(site) {
  const key = String(site._id);
  const hit = homeCache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS * 6) return hit.info;
  const pages = await Page.find({ siteId: site._id, status: 'published', deletedAt: null })
    .select('path title seo.metaTitle seo.metaDescription')
    .lean();
  const titleCounts = new Map();
  const descCounts = new Map();
  let home = null;
  for (const p of pages) {
    if (p.path === '/') home = p;
    const t = (p.seo?.metaTitle || p.title || '').trim();
    const d = (p.seo?.metaDescription || '').trim();
    if (t) titleCounts.set(t, (titleCounts.get(t) || 0) + 1);
    if (d) descCounts.set(d, (descCounts.get(d) || 0) + 1);
  }
  const info = {
    title: (home?.seo?.metaTitle || home?.title || '').trim(),
    description: (home?.seo?.metaDescription || '').trim(),
    titleCounts,
    descCounts
  };
  homeCache.set(key, { at: Date.now(), info });
  return info;
}



/** Published paths (case-insensitive lookup) and redirects, so unknown URLs cost no database scan. */
export async function getSiteIndex(site) {
  const key = String(site._id);
  const hit = indexCache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS * 3) return hit.index;
  const [pages, redirects] = await Promise.all([
    Page.find({ siteId: site._id, status: 'published', deletedAt: null }).select('path').lean(),
    Redirect.find({ siteId: site._id }).lean()
  ]);
  const index = {
    paths: new Set(pages.map((p) => p.path)),
    lower: new Map(pages.map((p) => [p.path.toLowerCase(), p.path])),
    redirects: new Map(redirects.map((r) => [r.fromPath, r]))
  };
  indexCache.set(key, { at: Date.now(), index });
  return index;
}
