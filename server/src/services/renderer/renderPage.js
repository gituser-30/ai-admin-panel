import Handlebars from 'handlebars';
import * as cheerio from 'cheerio';
import { Block } from '../../models/Block.js';
import { ThemeAsset } from '../../models/ThemeAsset.js';
import { registerHandlebarsHelpers } from './helpers.js';

registerHandlebarsHelpers();

const pageCache = new Map();

export function invalidateSiteCache(siteId) {
  const prefix = `${siteId}:`;
  for (const key of pageCache.keys()) {
    if (key.startsWith(prefix)) pageCache.delete(key);
  }
}

const EDIT_OVERLAY_SCRIPT = `
<script>
(function() {
  if (window.__aicmsOverlayInit) return;
  window.__aicmsOverlayInit = true;
  var style = document.createElement('style');
  style.textContent = \`
    .aicms-blk-wrap { position: relative; outline: 2px solid transparent; transition: outline-color 0.15s; }
    .aicms-blk-wrap:hover { outline-color: #3b82f6; }
    .aicms-blk-wrap.aicms-selected { outline: 2px solid #2563eb; }
    [data-aicms-editable]:hover { outline: 1.5px dashed #2563eb; cursor: pointer; }
  \`;
  document.head.appendChild(style);

  document.addEventListener('click', function(e) {
    var isCloseBtn = e.target.closest('[data-dismiss="modal"], [data-bs-dismiss="modal"], .btn-close, .modal .close, [aria-label*="close" i]');
    if (isCloseBtn) return;
    var blockEl = e.target.closest('[data-block-id]');
    if (!blockEl) return;
    var link = e.target.closest('a');
    if (link) e.preventDefault();
    var blockId = blockEl.getAttribute('data-block-id');
    document.querySelectorAll('.aicms-selected').forEach(function(el) { el.classList.remove('aicms-selected'); });
    blockEl.classList.add('aicms-selected');
    window.parent.postMessage({ type: 'AICMS_SELECT_BLOCK', blockId: blockId }, '*');
  }, true);
})();
</script>
`;

const MODAL_FALLBACK_SCRIPT = `
<script>
(function() {
  document.addEventListener('click', function(e) {
    var btn = e.target.closest('[data-dismiss="modal"], [data-bs-dismiss="modal"], .btn-close, .close, [aria-label*="close" i], button, a, span');
    if (!btn) return;
    var modal = btn.closest('.modal, [role="dialog"], [aria-modal="true"], .popup, .fancybox-container');
    if (!modal) {
      // Check if btn is inside a fixed/absolute overlay
      var cur = btn.parentElement;
      while (cur && cur !== document.body) {
        var cs = window.getComputedStyle(cur);
        if (cs.position === 'fixed' && parseInt(cs.zIndex || '0', 10) >= 50) {
          modal = cur;
          break;
        }
        cur = cur.parentElement;
      }
    }
    if (!modal) return;
    var txt = (btn.textContent || '').trim();
    var cls = (btn.className && typeof btn.className === 'string') ? btn.className.toLowerCase() : '';
    var hasSvgClose = btn.matches('button, a') && txt === '' && btn.querySelector('svg') &&
      (cls.includes('close') || (btn.getAttribute('title') || '').toLowerCase().includes('close') || modal.querySelector('button, a') === btn);
    var isClose = btn.matches('[data-dismiss="modal"], [data-bs-dismiss="modal"], .btn-close, .close, [aria-label*="close" i]') ||
      hasSvgClose ||
      txt === '×' || txt === '✕' || txt === '✖' || txt === 'X' || txt.toLowerCase() === 'close';
    if (!isClose) return;
    e.preventDefault();
    modal.classList.remove('show', 'in', 'open', 'active');
    modal.style.display = 'none';
    modal.setAttribute('aria-hidden', 'true');
    document.querySelectorAll('.modal-backdrop').forEach(function(b) { b.remove(); });
    document.body.classList.remove('modal-open');
    document.body.style.overflow = '';
  });
})();
</script>
`;

function rewriteInternalLinks(html, site) {
  let sourceBareHost = '';
  try {
    sourceBareHost = new URL(site.sourceUrl).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    sourceBareHost = (site.domain || '').toLowerCase().replace(/^www\./, '');
  }
  const sitePrefix = `/sites/${site.domain}`;

  const $ = cheerio.load(html, null, false);
  $('a[href]').each((_, el) => {
    const raw = ($(el).attr('href') || '').trim();
    if (!raw || raw.startsWith('#') || raw.startsWith('mailto:') || raw.startsWith('tel:') || raw.startsWith('javascript:') || raw.startsWith('data:')) {
      return;
    }
    if (raw.startsWith('//')) return;

    if (raw.startsWith('http://') || raw.startsWith('https://')) {
      try {
        const u = new URL(raw);
        const targetBareHost = u.hostname.toLowerCase().replace(/^www\./, '');
        if (sourceBareHost && targetBareHost === sourceBareHost) {
          const cleanPath = u.pathname.length > 1 && u.pathname.endsWith('/') ? u.pathname.slice(0, -1) : u.pathname;
          $(el).attr('href', `${sitePrefix}${cleanPath}${u.search}${u.hash}`);
        }
      } catch {
        // leave malformed URL untouched
      }
      return;
    }

    if (raw.startsWith('/')) {
      if (raw.startsWith('/sites/') || raw.startsWith('/assets/') || raw.startsWith('/api/')) return;
      const [pathPart, rest = ''] = raw.split(/(?=[?#])/);
      const cleanPath = pathPart.length > 1 && pathPart.endsWith('/') ? pathPart.slice(0, -1) : pathPart;
      $(el).attr('href', `${sitePrefix}${cleanPath}${rest}`);
      return;
    }

    // Relative link like "about-college"
    if (!raw.includes(':')) {
      $(el).attr('href', `${sitePrefix}/${raw.replace(/^\.\//, '')}`);
    }
  });
  return $.html();
}

export async function renderFullPage({ site, page, isPreview = false, editOverlay = false }) {
  const cacheKey = `${site._id}:${page._id}`;
  if (!isPreview && !editOverlay && pageCache.has(cacheKey)) {
    return pageCache.get(cacheKey);
  }

  const [blocks, assets] = await Promise.all([
    Block.find({ _id: { $in: page.blockIds } }).lean(),
    ThemeAsset.find({ siteId: site._id }).sort({ order: 1 }).lean()
  ]);

  const blockMap = new Map(blocks.map((b) => [b._id.toString(), b]));
  const orderedBlocks = page.blockIds
    .map((id) => blockMap.get(id.toString()))
    .filter((b) => b && !b.hidden);

  const cssLinks = assets
    .filter((a) => a.type === 'css')
    .map((a) => `<link rel="stylesheet" href="${a.url}" />`)
    .join('\n');

  const jsScripts = assets
    .filter((a) => a.type === 'js')
    .map((a) => `<script src="${a.url}" defer></script>`)
    .join('\n');

  // CSS variables from Theme settings
  const cssVars = site.theme?.cssVariables || {};
  const cssVarLines = Object.entries(cssVars)
    .map(([k, v]) => `${k}: ${v};`)
    .join(' ');
  const themeVarStyle = cssVarLines ? `<style>:root { ${cssVarLines} }</style>` : '';
  const globalCssStyle = site.theme?.globalCss ? `<style>${site.theme.globalCss}</style>` : '';

  const design = site.theme?.design || {};
  const googleFonts = ['Inter', 'Poppins', 'Roboto', 'Open Sans', 'Merriweather', 'Playfair Display'];
  const fontLink =
    design.fontFamily && googleFonts.includes(design.fontFamily)
      ? `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=${encodeURIComponent(design.fontFamily)}:wght@400;500;600;700&display=swap" />`
      : '';
  const designRules = [];
  if (design.backgroundColor) designRules.push(`body { background-color: ${design.backgroundColor} !important; }`);
  if (design.textColor) designRules.push(`body { color: ${design.textColor} !important; }`);
  if (design.fontFamily) designRules.push(`body, h1, h2, h3, h4, h5, h6, p, a, button, input { font-family: "${design.fontFamily}", sans-serif !important; }`);
  if (design.linkColor) designRules.push(`a:not(.btn) { color: ${design.linkColor} !important; }`);
  if (design.accentColor) {
    designRules.push(`.btn-primary, button[type="submit"], .bg-primary { background-color: ${design.accentColor} !important; border-color: ${design.accentColor} !important; }`);
  }
  if (design.buttonRadius) {
    designRules.push(`button, .btn, a.btn { border-radius: ${design.buttonRadius} !important; }`);
  }
  const designStyle = designRules.length ? `<style id="aicms-design-overrides">${designRules.join('\n')}</style>` : '';

  const blockCssList = [];
  const renderedBlocks = orderedBlocks.map((block) => {
    const compiled = Handlebars.compile(block.template, { noEscape: true });
    let html = rewriteInternalLinks(compiled(block.content || {}), site);
    if (block.css) {
      blockCssList.push(`<style data-block-css="${block._id}">${block.css}</style>`);
    }
    if (editOverlay) {
      return `<div class="aicms-blk-wrap" data-block-id="${block._id}" style="display:contents;">${html}</div>`;
    }
    return html;
  });

  const seoTitle = page.seo?.metaTitle || page.title || site.name;
  const seoDesc = page.seo?.metaDescription || '';
  const lang = site.headMeta?.lang || 'en';
  const dir = site.headMeta?.dir || 'ltr';
  const bodyClass = site.headMeta?.bodyClass || '';

  const customHead = site.settings?.customHeadHtml || '';
  const analyticsTag = site.settings?.analyticsId
    ? `<script async src="https://www.googletagmanager.com/gtag/js?id=${site.settings.analyticsId}"></script>`
    : '';

  const fullHtml = `<!doctype html>
<html lang="${lang}" dir="${dir}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${Handlebars.escapeExpression(seoTitle)}</title>
  ${seoDesc ? `<meta name="description" content="${Handlebars.escapeExpression(seoDesc)}" />` : ''}
  ${page.seo?.noindex ? '<meta name="robots" content="noindex,nofollow" />' : ''}
  ${page.seo?.canonical ? `<link rel="canonical" href="${Handlebars.escapeExpression(page.seo.canonical)}" />` : ''}
  ${cssLinks}
  ${fontLink}
  ${themeVarStyle}
  ${globalCssStyle}
  ${designStyle}
  ${blockCssList.join('\n')}
  ${analyticsTag}
  ${customHead}
</head>
<body class="${Handlebars.escapeExpression(bodyClass)}">
  ${renderedBlocks.join('\n')}
  ${jsScripts}
  ${MODAL_FALLBACK_SCRIPT}
  ${editOverlay ? EDIT_OVERLAY_SCRIPT : ''}
</body>
</html>`;

  if (!isPreview && !editOverlay) {
    pageCache.set(cacheKey, fullHtml);
  }

  return fullHtml;
}
