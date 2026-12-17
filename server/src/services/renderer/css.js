import fs from 'fs';
import crypto from 'crypto';
import { getThemeAssets } from './themeAssets.js';
import { getPurgedCss, schedulePurge, prunePageCss } from './cssPurge.js';
import { cacheInvalidatePrefix } from './pageCache.js';
import path from 'path';
import { STORAGE_ROOT } from '../../config/env.js';

// Files the stylesheet points at (fonts, background pictures) get a version tag from their size and
// date, so browsers may keep them for a year and still fetch a replaced file.
const SITE_FILE_URL = /url\((["']?)(\/assets\/([0-9a-f]{24})\/((?:assets|uploads|files)\/[^"')?#]+))(["']?)\)/g;
function versionFileUrls(css) {
  return css.replace(SITE_FILE_URL, (whole, q1, url, siteId, rel, q2) => {
    try {
      const st = fs.statSync(path.join(STORAGE_ROOT, 'sites', siteId, rel));
      return `url(${q1}${url}?v=${(Math.floor(st.mtimeMs) * 1000 + (st.size % 1000)).toString(36)}${q2})`;
    } catch {
      return whole;
    }
  });
}

// Screen-reader-only text, UA heading defaults for re-tagged headings, image aspect ratio.
const PRELUDE = `
.aicms-sr-only{position:absolute!important;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
:where([data-aicms-tag]){display:block;font-weight:bold}
:where([data-aicms-tag="1"]){font-size:2em;margin:.67em 0}
:where([data-aicms-tag="2"]){font-size:1.5em;margin:.83em 0}
:where([data-aicms-tag="3"]){font-size:1.17em;margin:1em 0}
:where([data-aicms-tag="4"]){margin:1.33em 0}
:where([data-aicms-tag="5"]){font-size:.83em;margin:1.67em 0}
:where([data-aicms-tag="6"]){font-size:.67em;margin:2.33em 0}
:where(img[width][height]){height:auto}
`;

// Rules the old client script injected at runtime; now present from the first paint.
const RUNTIME_FIXES = `
.dropdown-menu .dropend{position:relative}
.dropdown-menu .dropend>.dropdown-menu{top:0;left:100%;margin-top:-1px}
.dropdown-menu .dropend:hover>.dropdown-menu{display:block}
.filtr-container{display:flex!important;flex-wrap:wrap!important;height:auto!important}
.filtr-item{opacity:1!important;transform:none!important;position:relative!important;left:auto!important;top:auto!important}
img{max-width:100%}
`;

/**
 * Re-tagged headings keep their look: every rule that targets hN also targets
 * elements carrying data-aicms-tag="N" (zero specificity so real rules still win).
 */
export function aliasHeadingSelectors(css) {
  if (!/\bh[1-6]\b/i.test(css)) return css;
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out = stripped.replace(/([^{}]+)\{/g, (m, prelude) => {
    const trimmed = prelude.trim();
    if (trimmed.startsWith('@') || !/(^|[\s>+~,(])h[1-6](?![\w-])/i.test(prelude)) return m;
    const alias = prelude
      .split(',')
      .filter((sel) => /(^|[\s>+~(])h[1-6](?![\w-])/i.test(sel))
      .map((sel) =>
        sel.replace(/(^|[\s>+~(])h([1-6])(?![\w-])/gi, (_, pre, n) => `${pre}:where([data-aicms-tag="${n}"])`)
      );
    return alias.length ? `${prelude},${alias.join(',')}{` : m;
  });
  const balanced = (t) => (t.match(/{/g) || []).length === (t.match(/}/g) || []).length;
  return balanced(out) && balanced(stripped) ? out : css;
}

function addFontDisplay(css) {
  return css.replace(/@font-face\s*\{([^}]*)\}/gi, (m, inner) =>
    /font-display\s*:/i.test(inner) ? m : `@font-face { font-display: swap; ${inner} }`
  );
}

// Theme values come from admins who may not be allowed to add code: refuse anything that could leave the declaration.
const BAD_CSS_VALUE = /[<>{};@\\]|url\s*\(|expression\s*\(|\/\*/i;
export const cssSafe = (v) => typeof v === 'string' || typeof v === 'number' ? !BAD_CSS_VALUE.test(String(v)) : false;

function designCss(raw = {}) {
  const design = {};
  for (const [k, v] of Object.entries(raw || {})) if (cssSafe(v)) design[k] = v;
  const r = [];
  if (design.backgroundColor) r.push(`body { background-color: ${design.backgroundColor} !important; }`);
  if (design.textColor) r.push(`body { color: ${design.textColor} !important; }`);
  if (design.fontFamily) r.push(`body, h1, h2, h3, h4, h5, h6, p, a, button, input { font-family: "${design.fontFamily}", sans-serif !important; }`);
  if (design.linkColor) r.push(`a:not(.btn) { color: ${design.linkColor} !important; }`);
  if (design.accentColor) r.push(`.btn-primary, button[type="submit"], .bg-primary { background-color: ${design.accentColor} !important; border-color: ${design.accentColor} !important; }`);
  if (design.buttonRadius) r.push(`button, .btn, a.btn { border-radius: ${design.buttonRadius} !important; }`);
  return r.join('\n');
}

const bundles = new Map(); // hash -> { css, siteId }
const siteBundle = new Map(); // `${siteId}:${updatedAt}` -> { at, value }
const TTL_MS = 5 * 60_000;

const contentChanged = new Set(); // sites whose sections changed since the last trim

export function invalidateCssCache(siteId, { content = true } = {}) {
  for (const k of siteBundle.keys()) if (k.startsWith(`${siteId}:`)) siteBundle.delete(k);
  if (content) contentChanged.add(String(siteId));
}

// Small enough to put in the page itself, which saves a render-blocking request
const INLINE_MAX = 40 * 1024;

export function getBundleById(siteId, hash) {
  const b = bundles.get(hash);
  return b && b.siteId === String(siteId) ? b : null;
}

/**
 * The site's stylesheet as one content-hashed file. A later step can swap this
 * body for a purged per-site bundle; callers only use { href, css, hash }.
 */
export async function getSiteCss(site) {
  const key = `${site._id}:${new Date(site.updatedAt || 0).getTime()}`;
  const hit = siteBundle.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;

  const { css: files, js } = await getThemeAssets(site._id);
  const imports = [];
  const parts = [PRELUDE];
  for (const f of files) {
    let text;
    try {
      text = fs.readFileSync(f.file, 'utf8');
    } catch {
      continue;
    }
    text = text.replace(/^﻿/, '').replace(/@charset\s+[^;]+;/gi, '');
    text = text.replace(/@import\s+[^;]+;/gi, (m) => (imports.push(m), ''));
    parts.push(text);
  }
  const vars = Object.entries(site.theme?.cssVariables || {})
    .filter(([k, v]) => /^--[a-zA-Z0-9_-]+$/.test(k) && cssSafe(v))
    .map(([k, v]) => `${k}: ${v};`)
    .join(' ');
  if (vars) parts.push(`:root { ${vars} }`);
  if (site.theme?.globalCss) parts.push(addFontDisplay(site.theme.globalCss));
  parts.push(designCss(site.theme?.design));
  parts.push(RUNTIME_FIXES);

  const fullCss = versionFileUrls(aliasHeadingSelectors(`${imports.join('\n')}\n${parts.join('\n')}`));
  const fullHash = crypto.createHash('sha1').update(fullCss).digest('hex').slice(0, 12);
  const purged = getPurgedCss(site._id, fullHash);
  if (!purged || contentChanged.delete(String(site._id))) {
    schedulePurge(site._id, fullCss, fullHash, js.map((f) => f.file), () => {
      invalidateCssCache(site._id, { content: false });
      prunePageCss(site._id, '');
      cacheInvalidatePrefix(`${site._id}:`);
    }, purged ? {} : { delay: 1000 });
  }
  const css = purged || fullCss;
  const hash = crypto.createHash('sha1').update(css).digest('hex').slice(0, 12);
  bundles.set(hash, { css, siteId: String(site._id) });
  // The editor's preview always uses the full stylesheet, so a newly added section looks right at once
  if (purged) bundles.set(fullHash, { css: fullCss, siteId: String(site._id) });
  while (bundles.size > 40) bundles.delete(bundles.keys().next().value);
  const value = { css, hash, href: `/assets/${site._id}/_css/site.${hash}.css`, fullHref: `/assets/${site._id}/_css/site.${fullHash}.css`, inline: Boolean(purged) && css.length <= INLINE_MAX, trimmed: Boolean(purged), jsFiles: js.map((f) => f.file) };
  siteBundle.set(key, { at: Date.now(), value });
  return value;
}
