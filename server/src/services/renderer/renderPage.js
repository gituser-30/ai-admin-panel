import Handlebars from 'handlebars';
import * as cheerio from 'cheerio';
import { Block } from '../../models/Block.js';
import { loadLiveVersion } from '../editor/liveVersion.js';
import { env } from '../../config/env.js';
import { registerHandlebarsHelpers } from './helpers.js';
import { canonicalBase } from '../site/config.js';
import { clearSiteLookups, getHomeInfo, getSiteIndex } from '../site/lookup.js';
import { rewriteInternalLinks, sourceHosts } from './urls.js';
import { fixAccessibility } from './a11y.js';
import { normalizeHeadings } from './headings.js';
import { optimizeImages } from './images.js';
import { deferInlineScripts } from './scripts.js';
import { safeContent, neutralizeDangerousUrls } from './contentSafety.js';
import { aliasHeadingSelectors, getSiteCss, invalidateCssCache, cssSafe } from './css.js';
import { getThemeAssets, versionedUrl } from './themeAssets.js';
import { deriveFormName } from '../forms/formName.js';
import { buildHead, esc } from './head.js';
import { gtmNoscript } from './analytics.js';
import { CLIENT_JS_URL } from './clientAssets.js';
import { EDIT_OVERLAY_SCRIPT } from './editOverlay.js';
import { cacheGet, cacheSet, cacheInvalidatePrefix, makeEntry } from './pageCache.js';
import { getPageCss } from './cssPurge.js';

registerHandlebarsHelpers();

// Largest page stylesheet that is put inside the page; above it the shared stylesheet is used
const PAGE_INLINE_MAX = 48 * 1024;

export function invalidateSiteCache(siteId) {
  cacheInvalidatePrefix(`${siteId}:`);
  invalidateCssCache(siteId);
  clearSiteLookups();
}

const GOOGLE_FONTS = ['Inter', 'Poppins', 'Roboto', 'Open Sans', 'Merriweather', 'Playfair Display'];

function googleFontLink(design = {}) {
  if (!design.fontFamily || !GOOGLE_FONTS.includes(design.fontFamily)) return '';
  const href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(design.fontFamily)}:wght@400;500;600;700&display=swap`;
  // Fonts are not layout-critical (display=swap), so they must not block rendering.
  return `<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="${href}" media="print" onload="this.media='all'"><noscript><link rel="stylesheet" href="${href}"></noscript>`;
}

// Navigation, footers, breadcrumbs and modals: never a source for the page's own heading, text or hero image.
const CHROME_NAME = /navigation|navbar|footer|top bar|breadcrumb|modal|popup|backdrop|lightbox|dialog|explore more|quick links|sidebar/i;
const isChromeBlock = (b) => b.type === 'navbar' || b.type === 'footer' || CHROME_NAME.test(b.name || '');

function renderBlock(block) {
  try {
    return Handlebars.compile(block.template, { noEscape: true })(safeContent(block));
  } catch {
    return '';
  }
}

/**
 * Renders a page to a cache entry { html, etag, status, ... }.
 * basePath: '' at the site root, /sites/<domain> in the old mode.
 */
export async function renderPageEntry({ site, page: storedPage, basePath, isPreview = false, editOverlay = false, is404 = false }) {
  const cacheable = !isPreview && !editOverlay;
  const key = `${site._id}:${basePath}:${storedPage._id}:${+new Date(site.updatedAt || 0)}:${+new Date(storedPage.updatedAt || 0)}`;
  if (cacheable) {
    const hit = cacheGet(key);
    if (hit) return hit;
  }
  const structural = !editOverlay;
  const [currentBlocks, homeInfo, css, themeAssets, siteIndex] = await Promise.all([
    Block.find({ _id: { $in: storedPage.blockIds || [] } }).lean(),
    getHomeInfo(site),
    getSiteCss(site),
    getThemeAssets(site._id),
    getSiteIndex(site)
  ]);
  // Visitors see the approved version while changes wait for review; preview and editor show the changes.
  const { page, blocks } = cacheable ? await loadLiveVersion(storedPage, currentBlocks) : { page: storedPage, blocks: currentBlocks };
  const ids = page.blockIds || [];
  const byId = new Map(blocks.map((b) => [String(b._id), b]));
  const globalIds = new Set([site.globalBlocks?.header, site.globalBlocks?.footer].filter(Boolean).map(String));

  const units = ids
    .map((id) => byId.get(String(id)))
    .filter((b) => b && !b.hidden)
    .map((block) => ({
      block,
      global: block.isGlobal || globalIds.has(String(block._id)) || isChromeBlock(block),
      $: cheerio.load(renderBlock(block), null, false)
    }));

  for (const u of units) {
    rewriteInternalLinks(u.$, site, basePath, siteIndex.redirects);
    u.$('a[href]').each((_, el) => {
      if (/^\s*javascript:/i.test(u.$(el).attr('href') || '')) u.$(el).attr({ href: '#top', role: u.$(el).attr('role') || 'button' });
    });
    neutralizeDangerousUrls(u.$);
    u.$('form').each((_, f) => {
      if (!u.$(f).attr('data-form-name')) u.$(f).attr('data-form-name', deriveFormName(u.$(f), page.title));
    });
    fixAccessibility(u.$, { structural });
    if (structural) deferInlineScripts(u.$);
  }

  const h1 = structural ? normalizeHeadings(units, { pageTitle: page.title, structural }) : '';
  const { preload, bgCss } = optimizeImages(units, site, { structural });

  const noindex = Boolean(page.seo?.noindex) || isPreview || is404;
  const { head, tracking } = await buildHead({ site, page, units, h1, homeInfo, isPreview, noindex });

  const blockCss = units
    .filter((u) => u.block.css)
    .map((u) => `<style data-block-css="${u.block._id}">${aliasHeadingSelectors(String(u.block.css)).replace(/<\/style/gi, '')}</style>`)
    .join('\n');
  const themeJs = themeAssets.js.map((a) => `<script src="${esc(versionedUrl(a.url))}" defer></script>`).join('\n');
  const { bare } = sourceHosts(site);
  const config = JSON.stringify({ siteId: String(site._id), pageId: String(page._id), basePath, sourceBareHost: bare }).replace(/</g, '\\u003c');
  const body = units
    .map((u) => {
      const html = u.$.html();
      return editOverlay ? `<div class="aicms-blk-wrap" data-block-id="${u.block._id}" style="display:contents;">${html}</div>` : html;
    })
    .join('\n');

  // Each page gets the few rules it uses inside its own <head>; the site stylesheet then loads without
  // blocking the first paint, for anything scripts switch on later (menus, pop-ups).
  // PAGE_CSS=off turns per-page styles off (for comparing speed, or if a page ever looks wrong)
  const pageStyles = cacheable && css.trimmed && process.env.PAGE_CSS !== 'off'
    ? getPageCss({ siteId: site._id, siteCss: css.css, siteHash: css.hash, html: body, jsFiles: css.jsFiles, onReady: () => cacheInvalidatePrefix(key) })
    : null;
  // After the page has loaded, so it never competes with the first paint
  const asyncSite = `<script>addEventListener('load',function(){setTimeout(function(){var l=document.createElement('link');l.rel='stylesheet';l.href=${JSON.stringify(css.href)};document.head.appendChild(l)},0)})</script><noscript><link rel="stylesheet" href="${css.href}"></noscript>`;
  // Measured: a page's own styles help only when they fit inside the page; a separate file is slower
  // than the shared stylesheet, which the browser already has after the first page.
  let styleTags;
  if (!cacheable) styleTags = `<link rel="stylesheet" href="${css.fullHref}">`;
  else if (pageStyles && pageStyles.css.length <= PAGE_INLINE_MAX) styleTags = `<style id="page-css">${pageStyles.css.replace(/<\/style/gi, '<\\/style')}</style>\n${asyncSite}`;
  else if (css.inline) styleTags = `<style id="site-css">${css.css.replace(/<\/style/gi, '<\\/style')}</style>`;
  else styleTags = `<link rel="stylesheet" href="${css.href}">`;

  const html = `<!doctype html>
<html lang="${esc(site.headMeta?.lang || 'en')}" dir="${site.headMeta?.dir === 'rtl' ? 'rtl' : 'ltr'}">
<head>
${head}
${preload}
${styleTags}
${googleFontLink(cssSafeDesign(site.theme?.design))}
${bgCss ? `<style>${bgCss}</style>` : ''}
${blockCss}
${themeJs}
<script>window.__AICMS=${config}</script>
<script src="${CLIENT_JS_URL}" defer></script>
${site.settings?.customHeadHtml || ''}
</head>
<body class="${esc(site.headMeta?.bodyClass || '')}">
${isPreview ? '' : gtmNoscript(tracking)}
${body}
${editOverlay ? EDIT_OVERLAY_SCRIPT : ''}
</body>
</html>`;

  const entry = makeEntry(html, is404 ? 404 : 200);
  if (cacheable) cacheSet(key, entry);
  return entry;
}

function cssSafeDesign(d = {}) {
  return cssSafe(d?.fontFamily) ? d : {};
}

/** Back-compat helper: just the HTML string. */
export async function renderFullPage({ site, page, isPreview = false, editOverlay = false, basePath }) {
  const base = basePath ?? (env.SITE_DOMAIN && site.domain === env.SITE_DOMAIN ? '' : `/sites/${site.domain}`);
  return (await renderPageEntry({ site, page, basePath: base, isPreview, editOverlay })).html;
}

export { canonicalBase };
