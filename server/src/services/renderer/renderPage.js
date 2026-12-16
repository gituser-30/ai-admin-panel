import fs from 'fs';
import path from 'path';
import Handlebars from 'handlebars';
import * as cheerio from 'cheerio';
import { Block } from '../../models/Block.js';
import { ThemeAsset } from '../../models/ThemeAsset.js';
import { STORAGE_ROOT } from '../../config/env.js';
import { registerHandlebarsHelpers } from './helpers.js';

registerHandlebarsHelpers();

const pageCache = new Map();
const webpCache = new Map();

function resolveWebpIfExists(src) {
  if (!src || !src.startsWith('/assets/') || !/\.(png|jpe?g)$/i.test(src)) return src;
  const webpSrc = src.replace(/\.(png|jpe?g)$/i, '.webp');
  if (webpCache.has(webpSrc)) return webpCache.get(webpSrc) ? webpSrc : src;
  const rel = webpSrc.replace(/^\/assets\//, '');
  const fullPath = path.join(STORAGE_ROOT, 'sites', rel);
  const exists = fs.existsSync(fullPath);
  webpCache.set(webpSrc, exists);
  return exists ? webpSrc : src;
}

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
    .aicms-blk-wrap:hover { outline-color: rgba(59,130,246,0.35); }
    .aicms-blk-wrap.aicms-selected { outline: 2px solid rgba(37,99,235,0.45); }
    .aicms-el-hover { outline: 1.5px dashed #3b82f6 !important; outline-offset: 2px; cursor: pointer !important; }
    .aicms-el-selected { outline: 2px solid #2563eb !important; outline-offset: 2px; }
    [contenteditable="true"].aicms-inline-editing { outline: 2px solid #16a34a !important; background: rgba(220,252,231,0.25); }
  \`;
  document.head.appendChild(style);

  function getElementPath(blockEl, targetEl) {
    var path = [];
    var cur = targetEl;
    while (cur && cur !== blockEl) {
      var parent = cur.parentElement;
      if (!parent) break;
      var siblings = Array.prototype.slice.call(parent.children);
      var idx = siblings.indexOf(cur);
      if (idx === -1) break;
      path.unshift(idx);
      cur = parent;
    }
    return path;
  }

  function rgbToHex(rgb) {
    if (!rgb || rgb === 'transparent' || rgb === 'rgba(0, 0, 0, 0)') return '';
    var m = rgb.match(/^rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/);
    if (!m) return '';
    return '#' + [m[1], m[2], m[3]].map(function(x) {
      var h = parseInt(x, 10).toString(16);
      return h.length === 1 ? '0' + h : h;
    }).join('');
  }

  var lastHover = null;
  document.addEventListener('mouseover', function(e) {
    var blockEl = e.target.closest('[data-block-id]');
    if (!blockEl || e.target === blockEl) return;
    if (lastHover && lastHover !== e.target) lastHover.classList.remove('aicms-el-hover');
    e.target.classList.add('aicms-el-hover');
    lastHover = e.target;
  }, true);

  document.addEventListener('mouseout', function(e) {
    if (e.target && e.target.classList) e.target.classList.remove('aicms-el-hover');
  }, true);

  document.addEventListener('click', function(e) {
    if (e.target.isContentEditable) return;
    var isCloseBtn = e.target.closest('[data-dismiss="modal"], [data-bs-dismiss="modal"], .btn-close, .modal .close, [aria-label*="close" i]');
    if (isCloseBtn) return;
    var blockEl = e.target.closest('[data-block-id]');
    if (!blockEl) return;
    var link = e.target.closest('a');
    if (link) e.preventDefault();

    var target = e.target === blockEl ? blockEl.firstElementChild : e.target;
    if (!target) return;

    var blockId = blockEl.getAttribute('data-block-id');
    var elementPath = getElementPath(blockEl, target);
    document.querySelectorAll('.aicms-selected').forEach(function(el) { el.classList.remove('aicms-selected'); });
    document.querySelectorAll('.aicms-el-selected').forEach(function(el) { el.classList.remove('aicms-el-selected'); });
    blockEl.classList.add('aicms-selected');
    target.classList.add('aicms-el-selected');

    var cs = window.getComputedStyle(target);
    var tag = target.tagName.toLowerCase();
    var directText = '';
    for (var i = 0; i < target.childNodes.length; i++) {
      if (target.childNodes[i].nodeType === 3) directText += target.childNodes[i].nodeValue;
    }
    var textVal = target.children.length === 0 ? (target.textContent || '') : directText;
    var rawHref = tag === 'a' ? (target.getAttribute('href') || '') : '';
    if (rawHref.indexOf('/sites/') === 0) {
      rawHref = rawHref.replace(/^\\/sites\\/[^/]+/, '') || '/';
    }

    var parentChildren = target.parentElement ? Array.prototype.slice.call(target.parentElement.children) : [target];
    var indexInParent = Math.max(0, parentChildren.indexOf(target));

    var tableEl = target.closest('table');
    var trEl = target.closest('tr');
    var cellEl = target.closest('td, th');
    var tableInfo = null;
    if (tableEl) {
      var allRows = tableEl.querySelectorAll('tr');
      var refRow = trEl || allRows[0];
      var refCells = refRow ? refRow.querySelectorAll('td, th') : [];
      tableInfo = {
        rowCount: allRows.length,
        colCount: refCells.length,
        rowIndex: trEl ? Array.prototype.indexOf.call(allRows, trEl) : 0,
        colIndex: cellEl && refRow ? Array.prototype.indexOf.call(refCells, cellEl) : 0
      };
    }

    var slideEl = target.closest('.carousel-item, .swiper-slide, .slick-slide');
    var carouselRoot = target.closest('.carousel, .swiper, .slick-slider, [data-carousel], [style*="scroll-snap-type"]');
    if (!slideEl && carouselRoot) {
      var directSlide = target;
      while (directSlide && directSlide.parentElement && directSlide.parentElement !== carouselRoot) {
        directSlide = directSlide.parentElement;
      }
      if (directSlide && directSlide.parentElement === carouselRoot) slideEl = directSlide;
    }
    var carouselInfo = null;
    if (slideEl && slideEl.parentElement) {
      var slides = slideEl.parentElement.children;
      carouselInfo = {
        slideCount: slides.length,
        slideIndex: Array.prototype.indexOf.call(slides, slideEl)
      };
    }

    var formEl = target.closest('form');
    var formInfo = null;
    if (formEl) {
      var fieldWrap = target.closest('.form-group, .mb-3, .field, .form-field') || target;
      var ctrl = /^(input|select|textarea)$/i.test(tag) ? target : (fieldWrap.querySelector('input, select, textarea') || null);
      var lbl = tag === 'label' ? target : fieldWrap.querySelector('label');
      var opts = [];
      if (ctrl && ctrl.tagName.toLowerCase() === 'select') {
        opts = Array.prototype.map.call(ctrl.querySelectorAll('option'), function(o) { return (o.textContent || o.value || '').trim(); });
      }
      formInfo = {
        hasField: Boolean(ctrl),
        controlTag: ctrl ? ctrl.tagName.toLowerCase() : '',
        fieldType: ctrl ? (ctrl.getAttribute('type') || ctrl.tagName.toLowerCase()) : '',
        labelText: lbl ? (lbl.textContent || '').trim() : '',
        placeholder: ctrl ? (ctrl.getAttribute('placeholder') || '') : '',
        required: ctrl ? ctrl.hasAttribute('required') : false,
        options: opts
      };
    }

    var videoSrc = '';
    if (tag === 'iframe') videoSrc = target.getAttribute('src') || '';
    else if (tag === 'video') {
      var srcTag = target.querySelector('source');
      videoSrc = target.getAttribute('src') || (srcTag ? srcTag.getAttribute('src') || '' : '');
    }

    window.parent.postMessage({
      type: 'AICMS_SELECT_ELEMENT',
      blockId: blockId,
      elementPath: elementPath,
      info: {
        tagName: tag,
        text: textVal.trim(),
        hasChildren: target.children.length > 0,
        href: rawHref,
        src: tag === 'img' ? (target.getAttribute('src') || '') : '',
        alt: tag === 'img' ? (target.getAttribute('alt') || '') : '',
        videoSrc: videoSrc,
        inListItem: Boolean(target.closest('li')),
        insideTable: Boolean(tableEl),
        tableInfo: tableInfo,
        insideCarousel: Boolean(slideEl || carouselRoot),
        carouselInfo: carouselInfo,
        insideForm: Boolean(formEl),
        formInfo: formInfo,
        indexInParent: indexInParent,
        siblingCount: parentChildren.length,
        styles: {
          color: rgbToHex(cs.color),
          backgroundColor: rgbToHex(cs.backgroundColor),
          fontSize: cs.fontSize,
          textAlign: cs.textAlign,
          padding: target.style.padding || '',
          borderRadius: target.style.borderRadius || ''
        }
      }
    }, '*');
  }, true);

  document.addEventListener('dblclick', function(e) {
    var blockEl = e.target.closest('[data-block-id]');
    if (!blockEl || e.target === blockEl) return;
    var target = e.target;
    var tag = target.tagName.toLowerCase();
    if (!/^(h[1-6]|p|span|a|button|li|td|th|label|strong|em|div|summary)$/.test(tag)) return;
    if (target.children.length > 0 && tag === 'div') return;

    e.preventDefault();
    e.stopPropagation();
    var blockId = blockEl.getAttribute('data-block-id');
    var elementPath = getElementPath(blockEl, target);
    var origText = target.textContent;
    target.setAttribute('contenteditable', 'true');
    target.classList.add('aicms-inline-editing');
    target.focus();

    function finish(save) {
      target.removeAttribute('contenteditable');
      target.classList.remove('aicms-inline-editing');
      target.removeEventListener('blur', onBlur);
      target.removeEventListener('keydown', onKey);
      if (save && target.textContent !== origText) {
        window.parent.postMessage({
          type: 'AICMS_INLINE_TEXT',
          blockId: blockId,
          elementPath: elementPath,
          text: target.textContent
        }, '*');
      } else if (!save) {
        target.textContent = origText;
      }
    }
    function onBlur() { finish(true); }
    function onKey(ev) {
      if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); finish(true); }
      if (ev.key === 'Escape') { ev.preventDefault(); finish(false); }
    }
    target.addEventListener('blur', onBlur);
    target.addEventListener('keydown', onKey);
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
  let sourceOrigin = '';
  try {
    const parsedSource = new URL(site.sourceUrl);
    sourceBareHost = parsedSource.hostname.toLowerCase().replace(/^www\./, '');
    sourceOrigin = parsedSource.origin;
  } catch {
    sourceBareHost = (site.domain || '').toLowerCase().replace(/^www\./, '');
    sourceOrigin = site.domain ? `https://${site.domain}` : '';
  }
  const sitePrefix = `/sites/${site.domain}`;
  const FILE_EXT_RE = /\.(pdf|docx?|xlsx?|pptx?|zip|rar|csv|mp4|mp3)$/i;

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
          if (FILE_EXT_RE.test(u.pathname)) {
            return; // keep original URL for downloadable PDFs/docs
          }
          const cleanPath = u.pathname.length > 1 && u.pathname.endsWith('/') ? u.pathname.slice(0, -1) : u.pathname;
          $(el).attr('href', `${sitePrefix}${cleanPath}${u.search}${u.hash}`);
        }
      } catch {
        // leave malformed URL untouched
      }
      return;
    }

    if (raw.startsWith('/')) {
      if (raw.startsWith('/assets/') || raw.startsWith('/api/')) return;
      if (raw.startsWith('/sites/')) {
        const sub = raw.replace(/^\/sites\/[^/]+/, '');
        const subPath = sub.split(/[?#]/)[0];
        if (FILE_EXT_RE.test(subPath) && sourceOrigin) {
          $(el).attr('href', `${sourceOrigin}${sub}`);
        }
        return;
      }
      const [pathPart, rest = ''] = raw.split(/(?=[?#])/);
      if (FILE_EXT_RE.test(pathPart) && sourceOrigin) {
        $(el).attr('href', `${sourceOrigin}${pathPart}${rest}`);
        return;
      }
      const cleanPath = pathPart.length > 1 && pathPart.endsWith('/') ? pathPart.slice(0, -1) : pathPart;
      $(el).attr('href', `${sitePrefix}${cleanPath}${rest}`);
      return;
    }

    // Relative link like "about-college"
    if (!raw.includes(':')) {
      const cleanRel = raw.replace(/^\.\//, '');
      if (FILE_EXT_RE.test(cleanRel.split(/[?#]/)[0]) && sourceOrigin) {
        $(el).attr('href', `${sourceOrigin}/${cleanRel}`);
        return;
      }
      $(el).attr('href', `${sitePrefix}/${cleanRel}`);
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

  const uniqueCss = [];
  const seenCss = new Set();
  for (const a of assets) {
    if (a.type === 'css' && a.url && !seenCss.has(a.url)) {
      seenCss.add(a.url);
      uniqueCss.push(a);
    }
  }
  const cssLinks = uniqueCss
    .map((a, idx) =>
      idx < 2
        ? `<link rel="stylesheet" href="${a.url}" />`
        : `<link rel="stylesheet" href="${a.url}" media="print" onload="this.media='all'" /><noscript><link rel="stylesheet" href="${a.url}" /></noscript>`
    )
    .join('\n');

  const uniqueJs = [];
  const seenJs = new Set();
  for (const a of assets) {
    if (a.type === 'js' && a.url && !seenJs.has(a.url)) {
      seenJs.add(a.url);
      uniqueJs.push(a);
    }
  }
  const jsScripts = uniqueJs
    .map((a) => `<script src="${a.url}" defer></script>`)
    .join('\n');

  // CSS variables from Theme settings
  const cssVars = site.theme?.cssVariables || {};
  const cssVarLines = Object.entries(cssVars)
    .map(([k, v]) => `${k}: ${v};`)
    .join(' ');
  const themeVarStyle = cssVarLines ? `<style>:root { ${cssVarLines} }</style>` : '';
  const rawGlobalCss = site.theme?.globalCss
    ? site.theme.globalCss.replace(/@font-face\s*\{([^}]*)\}/gi, (m, inner) =>
        /font-display\s*:/i.test(inner) ? m : `@font-face { font-display: swap; ${inner} }`
      )
    : '';
  const globalCssStyle = rawGlobalCss ? `<style>${rawGlobalCss}</style>` : '';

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
  let imgCounter = 0;
  const renderedBlocks = orderedBlocks.map((block) => {
    const compiled = Handlebars.compile(block.template, { noEscape: true });
    let html = rewriteInternalLinks(compiled(block.content || {}), site);

    // Performance, Accessibility, and SEO enhancements on rendered HTML
    const $b = cheerio.load(html, { decodeEntities: false }, false);
    $b('img').each((_, el) => {
      const $el = $b(el);
      const src = $el.attr('src');
      if (src) $el.attr('src', resolveWebpIfExists(src));
      if ($el.attr('alt') === undefined) $el.attr('alt', '');
      if (imgCounter < 2) {
        if (imgCounter === 1 && !$el.attr('fetchpriority')) $el.attr('fetchpriority', 'high');
      } else {
        if (!$el.attr('loading')) $el.attr('loading', 'lazy');
        if (!$el.attr('decoding')) $el.attr('decoding', 'async');
      }
      imgCounter += 1;
    });

    $b('a').each((_, el) => {
      const $el = $b(el);
      const href = ($el.attr('href') || '').trim();
      if (/^javascript:/i.test(href)) {
        $el.attr('href', '#top');
        if (!$el.attr('role')) $el.attr('role', 'button');
      }
      const text = $el.text().trim();
      const imgAlt = $el.find('img[alt]').attr('alt') || '';
      if (!text && !imgAlt.trim() && !$el.attr('aria-label') && !$el.attr('aria-labelledby')) {
        const iconCls = ($el.find('i, svg').attr('class') || '').toLowerCase();
        const label = iconCls.includes('home') || iconCls.includes('house')
          ? 'Home'
          : iconCls.includes('facebook')
            ? 'Facebook'
            : iconCls.includes('instagram')
              ? 'Instagram'
              : iconCls.includes('linkedin')
                ? 'LinkedIn'
                : iconCls.includes('youtube')
                  ? 'YouTube'
                  : iconCls.includes('twitter') || iconCls.includes('x-twitter')
                    ? 'Twitter'
                    : $el.attr('title') || 'Navigation link';
        $el.attr('aria-label', label);
      }
    });

    $b('button').each((_, el) => {
      const $el = $b(el);
      if (!$el.text().trim() && !$el.attr('aria-label') && !$el.attr('aria-labelledby')) {
        const cls = ($el.attr('class') || '').toLowerCase();
        const label = $el.attr('title')
          || (cls.includes('prev') ? 'Previous slide'
            : cls.includes('next') ? 'Next slide'
            : cls.includes('close') ? 'Close'
            : cls.includes('navbar-toggler') ? 'Toggle navigation'
            : 'Button');
        $el.attr('aria-label', label);
      }
    });

    $b('[role="dialog"], [role="alertdialog"], .modal').each((_, el) => {
      const $el = $b(el);
      if (!$el.attr('aria-label') && !$el.attr('aria-labelledby')) {
        $el.attr('aria-label', 'Dialog');
      }
    });

    html = $b.html();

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

  let sourceBareHostForScript = '';
  try {
    sourceBareHostForScript = new URL(site.sourceUrl).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    sourceBareHostForScript = (site.domain || '').toLowerCase().replace(/^www\./, '');
  }

  const interactiveScript = `
<script>
(function() {
  var siteId = ${JSON.stringify(String(site._id))};
  var pageId = ${JSON.stringify(String(page._id))};
  var sitePrefix = ${JSON.stringify(`/sites/${site.domain}`)};
  var sourceBareHost = ${JSON.stringify(sourceBareHostForScript)};
  var fileExtRe = /\\.(pdf|docx?|xlsx?|pptx?|zip|rar|csv|mp4|mp3)$/i;

  function rewriteDynamicHref(raw) {
    if (!raw) return raw;
    var trimmed = raw.trim();
    if (!trimmed || trimmed[0] === '#' || /^(mailto:|tel:|javascript:|data:)/i.test(trimmed)) return raw;
    if (trimmed.indexOf('/sites/') === 0 || trimmed.indexOf('/assets/') === 0 || trimmed.indexOf('/api/') === 0) return raw;

    if (/^https?:\\/\\//i.test(trimmed)) {
      try {
        var u = new URL(trimmed);
        var host = u.hostname.toLowerCase().replace(/^www\\./, '');
        if (sourceBareHost && host === sourceBareHost && !fileExtRe.test(u.pathname)) {
          var cleanPath = u.pathname.length > 1 && u.pathname.endsWith('/') ? u.pathname.slice(0, -1) : u.pathname;
          return sitePrefix + cleanPath + u.search + u.hash;
        }
      } catch (_e) {}
      return raw;
    }

    if (trimmed[0] === '/') {
      var pathOnly = trimmed.split(/[?#]/)[0];
      if (fileExtRe.test(pathOnly)) return raw;
      return sitePrefix + trimmed;
    }
    return raw;
  }

  function rewriteLinksInNode(root) {
    if (!root || !root.querySelectorAll) return;
    var anchors = root.tagName === 'A' ? [root] : root.querySelectorAll('a[href]');
    for (var i = 0; i < anchors.length; i++) {
      var a = anchors[i];
      var orig = a.getAttribute('href');
      var next = rewriteDynamicHref(orig);
      if (next && next !== orig) {
        a.setAttribute('href', next);
        if (a.getAttribute('target') === '_blank') a.removeAttribute('target');
      }
    }
  }

  // Rewrite any links dynamically injected by chatbot or widgets
  if (window.MutationObserver && document.body) {
    new MutationObserver(function(mutations) {
      for (var i = 0; i < mutations.length; i++) {
        var added = mutations[i].addedNodes;
        for (var j = 0; j < added.length; j++) {
          if (added[j].nodeType === 1) rewriteLinksInNode(added[j]);
        }
      }
    }).observe(document.body, { childList: true, subtree: true });
  }

  // Fallback click guard for dynamic links
  document.addEventListener('click', function(e) {
    var a = e.target.closest('a[href]');
    if (!a) return;
    var orig = a.getAttribute('href');
    var next = rewriteDynamicHref(orig);
    if (next && next !== orig) {
      a.setAttribute('href', next);
      if (a.getAttribute('target') === '_blank') a.removeAttribute('target');
    }
  }, true);

  // Fallback dropdown toggle if Bootstrap JS isn't attached
  document.addEventListener('click', function(e) {
    var toggle = e.target.closest('.dropdown-toggle, [data-bs-toggle="dropdown"]');
    if (!toggle) {
      if (!e.target.closest('.dropdown-menu')) {
        document.querySelectorAll('.dropdown-menu.show').forEach(function(m) {
          m.classList.remove('show');
          if (m.parentElement) m.parentElement.classList.remove('show');
        });
      }
      return;
    }
    if (window.bootstrap && window.bootstrap.Dropdown) return;
    e.preventDefault();
    var parent = toggle.closest('.dropdown, .nav-item');
    var menu = parent ? parent.querySelector('.dropdown-menu') : null;
    if (!menu) return;
    var isOpen = menu.classList.contains('show');
    document.querySelectorAll('.dropdown-menu.show').forEach(function(m) {
      m.classList.remove('show');
      if (m.parentElement) m.parentElement.classList.remove('show');
    });
    if (!isOpen) {
      menu.classList.add('show');
      if (parent) parent.classList.add('show');
    }
  });

  // Ensure filterizr gallery items are visible, responsive images don't overflow, and nested .dropend submenus work
  var nestedStyle = document.createElement('style');
  nestedStyle.textContent =
    '.dropdown-menu .dropend { position: relative; } ' +
    '.dropdown-menu .dropend > .dropdown-menu { top: 0; left: 100%; margin-top: -1px; } ' +
    '.dropdown-menu .dropend:hover > .dropdown-menu { display: block; } ' +
    '.filtr-container { display: flex !important; flex-wrap: wrap !important; height: auto !important; } ' +
    '.filtr-item { opacity: 1 !important; transform: none !important; position: relative !important; left: auto !important; top: auto !important; } ' +
    'img { max-width: 100%; }';
  document.head.appendChild(nestedStyle);

  // Make [data-filter] gallery filter buttons work cleanly
  document.addEventListener('click', function(e) {
    var filterBtn = e.target.closest('[data-filter]');
    if (!filterBtn) return;
    var filterVal = filterBtn.getAttribute('data-filter');
    if (!filterVal) return;
    e.preventDefault();
    document.querySelectorAll('[data-filter]').forEach(function(b) { b.classList.remove('active'); });
    filterBtn.classList.add('active');
    document.querySelectorAll('.filtr-item').forEach(function(item) {
      var cat = item.getAttribute('data-category') || '';
      var cats = cat.split(',').map(function(s) { return s.trim(); });
      item.style.display = (filterVal === 'all' || cats.indexOf(filterVal) !== -1) ? '' : 'none';
    });
  });

  // Live program-only search / autocomplete for #search-input + #suggestions
  var searchInput = document.getElementById('search-input');
  var suggestionsEl = document.getElementById('suggestions');
  if (searchInput) {
    var lastResults = [];
    var debounceTimer = null;
    var parentForm = searchInput.closest('form');

    function renderSuggestions(results, hadQuery) {
      lastResults = results || [];
      if (!suggestionsEl) return;
      suggestionsEl.innerHTML = '';
      if (!lastResults.length) {
        if (hadQuery) {
          suggestionsEl.style.display = 'block';
          suggestionsEl.style.zIndex = '1050';
          var emptyLi = document.createElement('li');
          emptyLi.className = 'list-group-item text-muted';
          emptyLi.textContent = 'No matching programs found';
          suggestionsEl.appendChild(emptyLi);
        } else {
          suggestionsEl.style.display = 'none';
        }
        return;
      }
      suggestionsEl.style.display = 'block';
      suggestionsEl.style.zIndex = '1050';
      suggestionsEl.style.maxHeight = '320px';
      suggestionsEl.style.overflowY = 'auto';
      lastResults.forEach(function(item) {
        var li = document.createElement('li');
        li.className = 'list-group-item list-group-item-action';
        var a = document.createElement('a');
        a.href = sitePrefix + item.url;
        a.style.display = 'flex';
        a.style.justifyContent = 'space-between';
        a.style.alignItems = 'center';
        a.style.gap = '8px';
        a.style.textDecoration = 'none';
        a.style.color = 'inherit';

        var titleSpan = document.createElement('span');
        titleSpan.textContent = item.title;
        titleSpan.style.fontWeight = '600';
        a.appendChild(titleSpan);

        if (item.subtitle) {
          var subSpan = document.createElement('span');
          subSpan.textContent = item.subtitle;
          subSpan.style.fontSize = '11px';
          subSpan.style.opacity = '0.75';
          subSpan.style.whiteSpace = 'nowrap';
          a.appendChild(subSpan);
        }

        li.appendChild(a);
        suggestionsEl.appendChild(li);
      });
    }

    async function runSearch(q) {
      var trimmed = (q || '').trim();
      try {
        var res = await fetch('/api/public/search?siteId=' + encodeURIComponent(siteId) + '&q=' + encodeURIComponent(trimmed));
        var data = await res.json();
        renderSuggestions(data.results || [], Boolean(trimmed));
        return data.results || [];
      } catch (_err) {
        return [];
      }
    }

    searchInput.addEventListener('focus', function() {
      runSearch(searchInput.value);
    });

    searchInput.addEventListener('input', function() {
      clearTimeout(debounceTimer);
      var q = searchInput.value;
      debounceTimer = setTimeout(function() { runSearch(q); }, 180);
    });

    if (parentForm) {
      parentForm.addEventListener('submit', async function(e) {
        e.preventDefault();
        e.stopPropagation();
        var results = lastResults.length ? lastResults : await runSearch(searchInput.value);
        if (results.length > 0) {
          window.location.href = sitePrefix + results[0].url;
        }
      }, true);
    }

    document.addEventListener('click', function(e) {
      if (suggestionsEl && !e.target.closest('#search-input') && !e.target.closest('#suggestions')) {
        suggestionsEl.style.display = 'none';
      }
    });
  }

  // Dynamic persisted Like button (.like-btn[data-id])
  var likeButtons = document.querySelectorAll('.like-btn');
  if (likeButtons.length > 0) {
    fetch('/api/public/pages/' + encodeURIComponent(pageId) + '/likes')
      .then(function(r) { return r.json(); })
      .then(function(data) {
        var counts = (data && data.likesById) || {};
        likeButtons.forEach(function(btn) {
          var key = btn.getAttribute('data-id') || 'default';
          var countEl = btn.querySelector('.like-count');
          if (counts[key] !== undefined && countEl) {
            countEl.textContent = String(counts[key]);
          }
          if (localStorage.getItem('aicms_liked_' + pageId + '_' + key) === '1') {
            btn.classList.add('liked');
          }
        });
      })
      .catch(function() {});

    document.addEventListener('click', function(e) {
      var btn = e.target.closest('.like-btn');
      if (!btn) return;
      e.preventDefault();
      var key = btn.getAttribute('data-id') || 'default';
      var storageKey = 'aicms_liked_' + pageId + '_' + key;
      var countEl = btn.querySelector('.like-count');
      var currentCount = parseInt((countEl && countEl.textContent) || '0', 10) || 0;
      var alreadyLiked = localStorage.getItem(storageKey) === '1';
      var action = alreadyLiked ? 'unlike' : 'like';
      var optimistic = action === 'unlike' ? Math.max(0, currentCount - 1) : currentCount + 1;

      if (countEl) countEl.textContent = String(optimistic);
      if (action === 'like') {
        btn.classList.add('liked');
        localStorage.setItem(storageKey, '1');
      } else {
        btn.classList.remove('liked');
        localStorage.removeItem(storageKey);
      }

      fetch('/api/public/pages/' + encodeURIComponent(pageId) + '/like', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ itemId: key, action: action, initialCount: currentCount })
      })
        .then(function(r) { return r.json(); })
        .then(function(res) {
          if (res && typeof res.likes === 'number' && countEl) {
            countEl.textContent = String(res.likes);
          }
        })
        .catch(function() {});
    });
  }

  // Universal handler for Contact Us, Inquiry, Feedback, and custom page forms
  document.addEventListener('submit', async function(e) {
    var form = e.target;
    if (!form || form.tagName !== 'FORM') return;
    if (form.querySelector('#search-input') || form.closest('#aicms-chatbot-panel') || form.hasAttribute('data-no-aicms')) {
      return;
    }

    e.preventDefault();
    e.stopPropagation();

    var data = {};
    var fd = new FormData(form);
    fd.forEach(function(val, key) {
      if (key === '_token' || key === 'csrf_token' || key === '_hp_field') return;
      if (val instanceof File) {
        if (val.name) data[key] = val.name;
      } else {
        data[key] = String(val);
      }
    });

    // Fallback for any inputs/textareas/selects without a name attribute
    form.querySelectorAll('input, textarea, select').forEach(function(el, idx) {
      var type = (el.getAttribute('type') || '').toLowerCase();
      if (type === 'submit' || type === 'button' || type === 'hidden' || el.name) return;
      if (type === 'checkbox' && !el.checked) return;
      var key = el.id || el.getAttribute('placeholder') || ('field_' + (idx + 1));
      if (el.value) data[key] = el.value;
    });

    var submitBtn = form.querySelector('button[type="submit"], input[type="submit"]');
    var origBtnText = submitBtn ? (submitBtn.tagName === 'INPUT' ? submitBtn.value : submitBtn.textContent) : '';
    if (submitBtn) {
      submitBtn.disabled = true;
      if (submitBtn.tagName === 'INPUT') submitBtn.value = 'Sending...';
      else submitBtn.textContent = 'Sending...';
    }

    var statusBox = form.querySelector('.aicms-form-status');
    if (!statusBox) {
      statusBox = document.createElement('div');
      statusBox.className = 'aicms-form-status';
      statusBox.style.marginTop = '12px';
      statusBox.style.padding = '10px 14px';
      statusBox.style.borderRadius = '8px';
      statusBox.style.fontSize = '14px';
      statusBox.style.fontWeight = '600';
      form.appendChild(statusBox);
    }

    var actionAttr = form.getAttribute('action') || '';
    var formIdMatch = actionAttr.match(/\\/forms\\/([a-f0-9]{24})\\/submit/i);
    var headingEl = form.querySelector('h1, h2, h3, h4');
    var formName = form.getAttribute('data-form-name') || (headingEl ? headingEl.textContent.trim() : '') || document.title.split('|')[0].trim() || 'Website Form';
    var pagePath = window.location.pathname.replace(/^\\/sites\\/[^/]+/, '') || '/';

    try {
      var resp = await fetch('/api/public/sites/' + encodeURIComponent(siteId) + '/forms/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({
          formId: formIdMatch ? formIdMatch[1] : undefined,
          formName: formName,
          pagePath: pagePath,
          data: data
        })
      });
      var json = await resp.json().catch(function() { return {}; });
      if (!resp.ok) {
        throw new Error((json.error && json.error.message) || json.message || 'Could not submit form');
      }
      statusBox.style.backgroundColor = '#ecfdf5';
      statusBox.style.color = '#065f46';
      statusBox.style.border = '1px solid #a7f3d0';
      statusBox.textContent = json.message || 'Thank you! Your message has been sent.';
      form.reset();
    } catch (err) {
      statusBox.style.backgroundColor = '#fef2f2';
      statusBox.style.color = '#991b1b';
      statusBox.style.border = '1px solid #fecaca';
      statusBox.textContent = err.message || 'Submission failed. Please try again.';
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        if (submitBtn.tagName === 'INPUT') submitBtn.value = origBtnText;
        else submitBtn.textContent = origBtnText;
      }
    }
  }, true);
})();
</script>
`;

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
  ${interactiveScript}
  ${editOverlay ? EDIT_OVERLAY_SCRIPT : ''}
</body>
</html>`;

  if (!isPreview && !editOverlay) {
    pageCache.set(cacheKey, fullHtml);
  }

  return fullHtml;
}
