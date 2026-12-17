import fs from 'fs';
import path from 'path';
import { STORAGE_ROOT } from '../../config/env.js';
import { getManifest } from '../images/variants.js';
import { elText, squash } from './text.js';
import { nearbyHeading } from './a11y.js';

const HIDDEN_SEL = '[hidden],[aria-hidden="true"],.d-none,.modal,.dropdown-menu,.offcanvas,.collapse:not(.show),noscript,.carousel-item:not(.active),.swiper-slide:not(:first-child),.slick-slide:not(:first-child),template';
const BP = [['xl', 1200], ['lg', 992], ['md', 768], ['sm', 576]];
const DISPLAY_W = [320, 640, 1280]; // background-image tiers: mobile, tablet, desktop

const webpCache = new Map();
function webpSibling(src) {
  if (!/^\/assets\/.*\.(png|jpe?g)$/i.test(src) || src.includes('..')) return src;
  const webp = src.replace(/\.(png|jpe?g)$/i, '.webp');
  if (!webpCache.has(webp)) {
    webpCache.set(webp, fs.existsSync(path.join(STORAGE_ROOT, 'sites', webp.replace(/^\/assets\//, ''))));
  }
  return webpCache.get(webp) ? webp : src;
}

const pick = (entry, w) => entry.variants.find((v) => v.w >= w) || entry.variants[entry.variants.length - 1];

function findEntry(manifestFor, src) {
  if (!src) return null;
  const key = src.split(/[?#]/)[0];
  const manifest = manifestFor(key);
  let e = manifest.images[key];
  if (!e) {
    try {
      e = manifest.images[decodeURI(key)];
    } catch {
      /* ignore */
    }
  }
  return e && Array.isArray(e.variants) && e.variants.length ? e : e || null;
}

/** sizes="" from Bootstrap column classes on the closest ancestor; 100vw otherwise. */
export function inferSizes($, el) {
  const $el = $(el);
  const style = $el.attr('style') || '';
  const px = (style.match(/(?:^|;)\s*(?:max-)?width:\s*(\d+)px/i) || [])[1] || $el.attr('width');
  if (px && /^\d+$/.test(px) && Number(px) < 1000) return `(max-width: ${px}px) 100vw, ${px}px`;

  let cur = $el.parent();
  for (let i = 0; i < 8 && cur.length; i += 1, cur = cur.parent()) {
    const cls = (cur.attr('class') || '').split(/\s+/);
    const cols = {};
    for (const c of cls) {
      const m = c.match(/^col(?:-(sm|md|lg|xl))?-(\d{1,2})$/);
      if (m) cols[m[1] || 'base'] = Math.round((Number(m[2]) / 12) * 100);
    }
    if (c0(cols)) {
      const parts = [];
      let last = cols.base ?? 100;
      for (const [name, min] of BP) {
        if (cols[name] !== undefined) parts.push(`(min-width: ${min}px) ${cols[name]}vw`);
      }
      return parts.length ? `${parts.join(', ')}, ${last}vw` : `${last}vw`;
    }
  }
  return '100vw';
}
const c0 = (o) => Object.keys(o).length > 0;

function deriveAlt($, el) {
  const $el = $(el);
  if ($el.attr('role') === 'presentation' || $el.attr('aria-hidden') === 'true') return '';
  const title = squash($el.attr('title'));
  if (title) return title;
  const cap = $el.closest('figure').find('figcaption').first();
  if (cap.length && elText(cap)) return elText(cap).slice(0, 125);
  const $a = $el.closest('a');
  if ($a.length) {
    const t = squash($a.attr('aria-label') || $a.attr('title')) || elText($a);
    if (t) return t.slice(0, 125);
  }
  let cur = $el.parent();
  for (let i = 0; i < 3 && cur.length; i += 1, cur = cur.parent()) {
    if (cur.find('img').length > 3) return '';
    const t = nearbyHeading($, cur.children().first()[0] ? cur.children().first()[0] : el);
    if (t) return t.slice(0, 125);
  }
  return '';
}

/**
 * Responsive variants, sizes, dimensions, loading priority and alt text.
 * Returns { preload, bgCss } for the head.
 */
export function optimizeImages(units, site, { structural = true } = {}) {
  if (!structural) return { preload: '', bgCss: '' };
  // Blocks may point at an older site id's folder: use the manifest of the id in the URL.
  const manifests = new Map();
  const manifestFor = (url) => {
    const id = (url.match(/^\/assets\/([0-9a-f]{24})\//) || [])[1] || String(site._id);
    if (!manifests.has(id)) manifests.set(id, getManifest(id));
    return manifests.get(id);
  };
  let hero = null;
  let headerImg = null;

  for (const u of units) {
    for (const el of u.$('img').toArray()) {
      const $el = u.$(el);
      if ($el.closest(HIDDEN_SEL).length) continue;
      if (u.global && !headerImg) headerImg = el;
      // The main picture is the first large one: never a logo, icon or small image
      const label = `${$el.attr('class') || ''} ${$el.attr('src') || ''} ${$el.attr('alt') || ''}`;
      const w = Number($el.attr('width')) || findEntry(manifestFor, $el.attr('src') || $el.attr('data-src') || '')?.width || 0;
      if (/logo|icon|avatar/i.test(label) || (w && w < 400)) continue;
      if (!hero) hero = el;
    }
    if (hero) break;
  }

  let preload = '';
  let bgCss = '';
  let bgCount = 0;

  for (const u of units) {
    const $ = u.$;
    $('img').each((_, el) => {
      const $el = $(el);
      if ($el.closest('picture').length) return;
      let src = ($el.attr('src') || '').trim();
      const dataSrc = ($el.attr('data-src') || '').trim();
      if ((!src || src.startsWith('data:')) && dataSrc) {
        src = dataSrc;
        $el.removeAttr('data-src');
      }
      if (src) {
        const entry = findEntry(manifestFor, src);
        if (entry && entry.variants?.length) {
          const mid = pick(entry, 768);
          $el.attr('src', mid.url);
          if (!$el.attr('srcset')) {
            $el.attr('srcset', entry.variants.map((v) => `${v.url} ${v.w}w`).join(', '));
            $el.attr('sizes', $el.attr('sizes') || inferSizes($, el));
          }
          if (entry.width && entry.height && !$el.attr('width') && !$el.attr('height')) {
            $el.attr({ width: String(entry.width), height: String(entry.height) });
          }
        } else {
          $el.attr('src', webpSibling(src));
          if (entry?.width && entry?.height && !$el.attr('width') && !$el.attr('height')) {
            $el.attr({ width: String(entry.width), height: String(entry.height) });
          }
        }
      }

      const isHero = el === hero;
      if (isHero) {
        $el.removeAttr('loading');
        $el.attr('fetchpriority', 'high');
        if ($el.attr('src') && !$el.attr('src').startsWith('data:')) {
          const attr = (n, v) => (v ? ` ${n}="${String(v).replace(/"/g, '&quot;')}"` : '');
          preload = `<link rel="preload" as="image" href="${$el.attr('src').replace(/"/g, '&quot;')}"${attr('imagesrcset', $el.attr('srcset'))}${attr('imagesizes', $el.attr('srcset') ? $el.attr('sizes') : '')} fetchpriority="high">`;
        }
      } else {
        $el.removeAttr('fetchpriority');
        if (el === headerImg) $el.removeAttr('loading');
        else if (!$el.attr('loading')) $el.attr('loading', 'lazy');
        if (!$el.attr('decoding')) $el.attr('decoding', 'async');
      }

      const alt = $el.attr('alt');
      if (alt === undefined || !squash(alt)) $el.attr('alt', deriveAlt($, el));
    });

    $('iframe').each((_, el) => {
      if (!$(el).attr('loading')) $(el).attr('loading', 'lazy');
    });

    $('[style*="url("]').each((_, el) => {
      const $el = $(el);
      const style = $el.attr('style');
      const m = style.match(/url\(\s*(['"]?)([^'")]+)\1\s*\)/);
      if (!m) return;
      const entry = findEntry(manifestFor, m[2]);
      if (!entry?.variants?.length) return;
      const desktop = pick(entry, DISPLAY_W[2]);
      $el.attr('style', style.replace(m[0], `url("${desktop.url}")`));
      const single = /(?:^|;)\s*background-image\s*:\s*url\([^)]*\)\s*(?:;|$)/i.test(style);
      if (single) {
        const cls = `aicms-bg-${(bgCount += 1)}-${String(site._id).slice(-4)}`;
        $el.addClass(cls);
        bgCss += `@media(max-width:575px){.${cls}{background-image:url("${pick(entry, DISPLAY_W[0]).url}")!important}}@media(min-width:576px) and (max-width:991px){.${cls}{background-image:url("${pick(entry, DISPLAY_W[1]).url}")!important}}`;
      }
    });
  }
  return { preload, bgCss };
}
