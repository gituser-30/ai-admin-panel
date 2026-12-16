import * as cheerio from 'cheerio';
import { Media } from '../../models/Media.js';
import { absoluteUrl, pageUrl } from '../site/config.js';
import { trimAtWord, squash, elText } from './text.js';
import { buildJsonLd } from './jsonld.js';
import { analyticsHeadScript, resolveTracking } from './analytics.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export { esc };

const TITLE_MAX = 60;
const DESC_MAX = 155;
const SKIP_P = 'nav,header,footer,form,.modal,.dropdown-menu,noscript,script,style,[aria-hidden="true"]';

/** First real paragraph of the page body (not navigation, not a one-liner). */
export function firstParagraph(units) {
  for (const min of [70, 35]) {
    for (const u of units) {
      if (u.global) continue;
      for (const el of u.$('p,li,td').toArray()) {
        const $el = u.$(el);
        if ($el.closest(SKIP_P).length) continue;
        const t = elText($el);
        if (t.length >= min && /[a-z]{3,}/i.test(t) && !/^(©|copyright)/i.test(t)) return t;
      }
    }
  }
  return '';
}

export function deriveTitle({ stored, pageTitle, h1, siteName, homeTitle, isHome, counts }) {
  const own = (t) => t && (isHome || (t !== homeTitle && (counts?.get(t) || 1) <= 1));
  const pick = [stored, pageTitle].map(squash).find((t) => own(t) && !/^https?:\/\//i.test(t));
  if (pick) return pick.length > 200 ? trimAtWord(pick, 200) : pick;
  const base = squash(h1) || (/^https?:/i.test(pageTitle) ? '' : squash(pageTitle)) || siteName;
  const withSite = siteName && base !== siteName && `${base} | ${siteName}`.length <= TITLE_MAX;
  return trimAtWord(withSite ? `${base} | ${siteName}` : base, TITLE_MAX);
}

export function deriveDescription({ stored, paragraph, h1, title, siteName, homeDesc, isHome, counts }) {
  const s = squash(stored);
  if (s && s.length >= 50 && (isHome || (s !== homeDesc && (counts?.get(s) || 1) <= 1))) return trimAtWord(s, 160);
  if (paragraph) return trimAtWord(paragraph, DESC_MAX);
  return trimAtWord(`${squash(h1) || squash(title)}${siteName ? ` - ${siteName}` : ''}`, DESC_MAX);
}

const VERIFY_META = /^(google-site-verification|msvalidate\.01|yandex-verification|facebook-domain-verification|p:domain_verify|theme-color)$/i;
function preservedMetas(site, skipGoogle) {
  const out = [];
  for (const tag of site.headMeta?.preservedHeadTags || []) {
    if (!/^\s*<meta\b/i.test(tag)) continue;
    const el = cheerio.load(tag, null, false)('meta').first();
    const name = el.attr('name') || '';
    const content = el.attr('content');
    if (!VERIFY_META.test(name) || !content) continue;
    if (skipGoogle && /google/i.test(name)) continue;
    out.push(`<meta name="${esc(name)}" content="${esc(content)}">`);
  }
  return out;
}

function preservedFavicon(site) {
  for (const tag of site.headMeta?.preservedHeadTags || []) {
    const el = cheerio.load(tag, null, false)('link').first();
    if (el.length && /icon/i.test(el.attr('rel') || '')) {
      const href = (el.attr('href') || '').trim();
      if (/^\/(?!\/)/.test(href) && href.startsWith('/assets/')) return href;
    }
  }
  return '';
}

export async function buildHead({ site, page, units, h1, homeInfo, isPreview, noindex, extra }) {
  const isHome = page.path === '/';
  const siteName = site.name || '';
  const title = deriveTitle({ stored: page.seo?.metaTitle, pageTitle: page.title, h1, siteName, homeTitle: homeInfo.title, isHome, counts: homeInfo.titleCounts });
  const description = deriveDescription({ stored: page.seo?.metaDescription, paragraph: firstParagraph(units), h1, title: page.title, siteName, homeDesc: homeInfo.description, isHome, counts: homeInfo.descCounts });

  const own = pageUrl(site, page.path);
  let canonical = own;
  const custom = (page.seo?.canonical || '').trim();
  if (/^https?:\/\//i.test(custom)) {
    const isHomeUrl = custom.replace(/\/+$/, '') === pageUrl(site, '/').replace(/\/+$/, '');
    if (isHome || !isHomeUrl) canonical = custom;
  }

  const ids = [page.seo?.ogImageId, site.settings?.faviconMediaId, site.settings?.logoMediaId].filter(Boolean);
  const media = ids.length ? await Media.find({ _id: { $in: ids } }).select('url').lean() : [];
  const urlOf = (id) => media.find((m) => String(m._id) === String(id))?.url || '';
  const ogImage = absoluteUrl(site, urlOf(page.seo?.ogImageId) || (isStrLogo(site) ? site.settings.organization.logo : '') || urlOf(site.settings?.logoMediaId));
  const favicon = urlOf(site.settings?.faviconMediaId) || preservedFavicon(site);

  const tracking = resolveTracking(site);
  const robots = noindex ? '<meta name="robots" content="noindex,nofollow">' : '<meta name="robots" content="index,follow,max-image-preview:large">';
  const lines = [
    `<meta charset="UTF-8">`,
    `<meta name="viewport" content="width=device-width, initial-scale=1">`,
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(description)}">`,
    robots,
    `<link rel="canonical" href="${esc(canonical)}">`,
    favicon ? `<link rel="icon" href="${esc(favicon)}">` : '<link rel="icon" href="data:,">',
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="${esc(siteName)}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    `<meta property="og:url" content="${esc(canonical)}">`,
    ogImage ? `<meta property="og:image" content="${esc(ogImage)}">` : '',
    `<meta name="twitter:card" content="${ogImage ? 'summary_large_image' : 'summary'}">`,
    `<meta name="twitter:title" content="${esc(title)}">`,
    `<meta name="twitter:description" content="${esc(description)}">`,
    ogImage ? `<meta name="twitter:image" content="${esc(ogImage)}">` : '',
    tracking.verification ? `<meta name="google-site-verification" content="${esc(tracking.verification)}">` : '',
    ...preservedMetas(site, Boolean(tracking.verification)),
    noindex ? '' : await buildJsonLd({ site, page, h1, description, homeTitle: homeInfo.title }),
    isPreview ? '' : analyticsHeadScript(tracking),
    extra || ''
  ];
  return { head: lines.filter(Boolean).join('\n'), title, description, tracking };
}

function isStrLogo(site) {
  const l = site.settings?.organization?.logo;
  return typeof l === 'string' && l.trim();
}
