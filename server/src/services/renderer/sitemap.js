import { Page } from '../../models/Page.js';
import { env } from '../../config/env.js';
import { getSiteIndex } from '../site/lookup.js';

const xmlEscape = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

/** Percent-encode what a URL cannot carry but keep already valid sequences. */
const encodePath = (p) => encodeURI(p).replace(/%25([0-9A-Fa-f]{2})/g, '%$1');

export async function generateSitemapXml(site, baseUrl) {
  const pages = await Page.find({
    siteId: site._id,
    status: 'published',
    deletedAt: null,
    is404: { $ne: true },
    'seo.noindex': { $ne: true }
  })
    .select('path updatedAt seo.canonical')
    .sort({ path: 1 })
    .limit(50000)
    .lean();

  const { redirects } = await getSiteIndex(site);
  const urls = pages
    .filter((p) => !redirects.has(p.path))
    .filter((p) => {
      // A page whose canonical names a different (non-home) URL does not belong in the sitemap.
      const c = (p.seo?.canonical || '').trim();
      if (!/^https?:\/\//i.test(c) || p.path === '/') return true;
      try {
        let cp = new URL(c).pathname;
        try { cp = decodeURI(cp); } catch { /* keep */ }
        cp = cp.replace(/\/+$/, '') || '/';
        return cp === '/' || cp === p.path;
      } catch {
        return true;
      }
    })
    .map((p) => {
      const loc = `${baseUrl}${p.path === '/' ? '/' : encodePath(p.path)}`;
      const lastmod = new Date(p.updatedAt || Date.now()).toISOString();
      return `  <url><loc>${xmlEscape(loc)}</loc><lastmod>${lastmod}</lastmod></url>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>`;
}

/**
 * robots.txt. Outside production nothing is crawlable unless SITE_URL was set on purpose.
 */
export function generateRobotsTxt(baseUrl, { allow } = {}) {
  const open = allow ?? (env.NODE_ENV === 'production' || env.SITE_URL_SET);
  if (!open) return 'User-agent: *\nDisallow: /\n';
  return `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /admin\nSitemap: ${baseUrl}/sitemap.xml\n`;
}
