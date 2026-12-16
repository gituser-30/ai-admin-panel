import { absoluteUrl, pageUrl, canonicalBase } from '../site/config.js';
import { Page } from '../../models/Page.js';

export const safeJsonLd = (obj) =>
  JSON.stringify(obj).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

const isStr = (v) => typeof v === 'string' && v.trim();
const http = (v) => (isStr(v) && /^https?:\/\//i.test(v.trim()) ? v.trim() : '');

function organizationNode(site, description) {
  const o = site.settings?.organization || {};
  const node = { '@type': 'CollegeOrUniversity', '@id': `${canonicalBase(site)}/#organization`, name: (isStr(o.legalName) ? o.legalName : site.name).trim(), url: `${canonicalBase(site)}/` };
  if (isStr(o.alternateName)) node.alternateName = o.alternateName.trim();
  if (isStr(o.telephone)) node.telephone = o.telephone.trim();
  if (isStr(o.email)) node.email = o.email.trim();
  if (isStr(o.foundingDate)) node.foundingDate = String(o.foundingDate).trim();
  if (isStr(o.description) || description) node.description = (isStr(o.description) ? o.description : description).trim();
  if (isStr(o.logo)) node.logo = absoluteUrl(site, o.logo.trim());
  if (isStr(o.image)) node.image = absoluteUrl(site, o.image.trim());
  const a = o.address;
  if (isStr(a)) node.address = { '@type': 'PostalAddress', streetAddress: a.trim() };
  else if (a && typeof a === 'object') {
    const addr = { '@type': 'PostalAddress' };
    for (const k of ['streetAddress', 'addressLocality', 'addressRegion', 'postalCode', 'addressCountry']) if (isStr(a[k])) addr[k] = a[k].trim();
    if (Object.keys(addr).length > 1) node.address = addr;
  }
  const same = (Array.isArray(o.sameAs) ? o.sameAs : []).map(http).filter(Boolean);
  if (same.length) node.sameAs = same;
  return node;
}

const humanize = (seg) => { try { seg = decodeURIComponent(seg); } catch { /* keep */ } return seg.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/\b\w/g, (c) => c.toUpperCase()); };

async function breadcrumbNode(site, page, h1, homeTitle) {
  const segs = page.path.split('/').filter(Boolean);
  const prefixes = segs.map((_, i) => `/${segs.slice(0, i + 1).join('/')}`);
  const ancestors = prefixes.length > 1
    ? await Page.find({ siteId: site._id, path: { $in: prefixes.slice(0, -1) }, status: 'published', deletedAt: null }).select('path title').lean()
    : [];
  const byPath = new Map(ancestors.map((p) => [p.path, p]));
  const items = [{ name: 'Home', url: pageUrl(site, '/') }];
  prefixes.slice(0, -1).forEach((p, i) => {
    const a = byPath.get(p);
    if (!a) return;
    const t = (a.title || '').trim();
    items.push({ name: !t || t === homeTitle ? humanize(segs[i]) : t.split('|')[0].trim(), url: pageUrl(site, p) });
  });
  items.push({ name: (h1 || page.title || humanize(segs[segs.length - 1] || '')).slice(0, 110), url: pageUrl(site, page.path) });
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.name, item: it.url }))
  };
}

export async function buildJsonLd({ site, page, h1, description, homeTitle }) {
  const out = [];
  if (page.path === '/') {
    out.push({ '@context': 'https://schema.org', ...organizationNode(site, description) });
    out.push({ '@context': 'https://schema.org', '@type': 'WebSite', '@id': `${canonicalBase(site)}/#website`, name: site.name, url: `${canonicalBase(site)}/`, publisher: { '@id': `${canonicalBase(site)}/#organization` } });
  } else {
    out.push({ '@context': 'https://schema.org', ...(await breadcrumbNode(site, page, h1, homeTitle)) });
  }
  if (isStr(page.seo?.schemaJsonLd)) {
    try {
      const parsed = JSON.parse(page.seo.schemaJsonLd);
      if (parsed && typeof parsed === 'object') out.push(parsed);
    } catch { /* ignore invalid custom JSON-LD */ }
  }
  return out.map((o) => `<script type="application/ld+json">${safeJsonLd(o)}</script>`).join('\n');
}
