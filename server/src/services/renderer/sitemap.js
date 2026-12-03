import { Page } from '../../models/Page.js';

export async function generateSitemapXml(site, baseUrl) {
  const pages = await Page.find({
    siteId: site._id,
    status: 'published',
    deletedAt: null,
    'seo.noindex': { $ne: true }
  })
    .select('path updatedAt')
    .lean();

  const urls = pages
    .map((p) => {
      const loc = `${baseUrl}${p.path === '/' ? '/' : p.path}`;
      const lastmod = new Date(p.updatedAt || Date.now()).toISOString();
      return `  <url><loc>${loc}</loc><lastmod>${lastmod}</lastmod></url>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>`;
}

export function generateRobotsTxt(baseUrl) {
  return `User-agent: *\nAllow: /\nSitemap: ${baseUrl}/sitemap.xml\n`;
}
