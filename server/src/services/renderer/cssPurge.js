import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { PurgeCSS } from 'purgecss';
import { Block } from '../../models/Block.js';
import { STORAGE_ROOT } from '../../config/env.js';
import { logger } from '../../utils/logger.js';
import { SECTION_TEMPLATES } from '../editor/sectionTemplates.js';
import { clientJsBuffer } from './clientAssets.js';
import { fileURLToPath } from 'url';

// Server code that writes HTML itself (programme pages, menus, forms, messages, editor tools):
// its class names count as used even when no saved section contains them yet.
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER_HTML_SOURCES = [
  ...fs.readdirSync(HERE).filter((f) => f.endsWith('.js')).map((f) => path.join(HERE, f)),
  path.join(HERE, '..', 'editor', 'menuSync.js'),
  path.join(HERE, '..', 'editor', 'domOperations.js')
];
let serverTokens = null;
function serverHtmlTokens() {
  if (!serverTokens) {
    serverTokens = new Set();
    for (const f of SERVER_HTML_SOURCES) {
      try {
        for (const t of fs.readFileSync(f, 'utf8').match(TOKEN_RE) || []) serverTokens.add(t);
      } catch {
        /* file moved */
      }
    }
  }
  return serverTokens;
}

/**
 * Keeps only the CSS rules whose class, id and tag names appear somewhere in the site's sections,
 * the section templates, or the site's own scripts (which switch classes such as "show" at run time).
 * Runs in the background after content changes; until it has run, pages use the full stylesheet.
 * The result is kept in storage, so a restart does not lose it.
 */

// Classes that scripts add while the page runs, by naming pattern
const SAFELIST = {
  standard: [/^(show|showing|hide|hiding|active|disabled|collapsing|collapsed|fade|in|open|out|was-validated|is-valid|is-invalid|error|valid|sticky|fixed|scrolled|loaded)$/],
  deep: [/^(modal|carousel|dropdown|dropend|dropstart|dropup|offcanvas|bs-|lb-|lightbox|filtr|aicms|navbar|collapse)/],
  greedy: [/data-bs-/, /data-aicms/, /aria-/, /role/]
};

// Header comments of jQuery, Bootstrap, Popper and jQuery Validation
const LIBRARY_JS = /jQuery v\d|jQuery JavaScript Library|Bootstrap v\d|@popperjs|Popper|jQuery Validation Plugin/i;
const TOKEN_RE = /[A-Za-z_][A-Za-z0-9_-]{1,80}/g;
const DEBOUNCE_MS = 20_000;
const state = new Map(); // siteId -> { fullHash, tokensHash, css, running, timer }

const cacheFile = (siteId) => path.join(STORAGE_ROOT, 'sites', String(siteId), 'derived', 'site-css.json');

function readDisk(siteId) {
  try {
    return JSON.parse(fs.readFileSync(cacheFile(siteId), 'utf8'));
  } catch {
    return null;
  }
}

function writeDisk(siteId, value) {
  const file = cacheFile(siteId);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value));
  fs.renameSync(tmp, file);
}

async function collectTokens(siteId, jsFiles) {
  const tokens = new Set();
  const add = (s) => {
    if (typeof s === 'string') for (const t of s.match(TOKEN_RE) || []) tokens.add(t);
    else if (Array.isArray(s)) s.forEach(add);
    else if (s && typeof s === 'object') Object.values(s).forEach(add);
  };
  // every section of the site, drafts included, read one at a time to keep memory low
  const cursor = Block.find({ siteId }).select('template content css').lean().cursor();
  for await (const b of cursor) add([b.template, b.content, b.css]);
  add(SECTION_TEMPLATES.map((t) => t.html));
  add(clientJsBuffer.toString('utf8'));
  for (const t of serverHtmlTokens()) tokens.add(t);
  // Library scripts name every component they support; their run-time classes are in SAFELIST instead
  for (const f of jsFiles.filter((file) => !LIBRARY_JS.test(fs.readFileSync(file, 'utf8').slice(0, 400)))) {
    try {
      add(fs.readFileSync(f, 'utf8'));
    } catch {
      /* missing theme file: nothing to add */
    }
  }
  ['html', 'body', 'main', 'header', 'footer', 'nav', 'section', 'article', 'aside', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'img', 'picture', 'svg', 'video', 'iframe', 'table', 'button', 'input', 'select', 'textarea', 'label', 'form'].forEach((t) => tokens.add(t));
  return [...tokens].sort();
}

// A page's own stylesheet only has to be right for the first paint: the site stylesheet follows at once.
const PAGE_SAFELIST = {
  standard: [SAFELIST.standard[0], /^carousel-item-/, /^(modal-backdrop|modal-open|offcanvas-backdrop)$/, /^(lb-|lightbox|filtr|aicms)/],
  greedy: [/data-aicms/]
};

async function purge(fullCss, tokens, { page = false } = {}) {
  const [result] = await new PurgeCSS().purge({
    content: [{ raw: tokens.join(' '), extension: 'html' }],
    css: [{ raw: fullCss }],
    defaultExtractor: (c) => c.split(' '),
    safelist: page ? PAGE_SAFELIST : SAFELIST,
    fontFace: true,
    keyframes: page,
    variables: page
  });
  return result.css;
}

/** Trimmed CSS for this exact full stylesheet, or null while it is not ready. */
export function getPurgedCss(siteId, fullHash) {
  const key = String(siteId);
  let s = state.get(key);
  if (!s) {
    s = { ...(readDisk(key) || {}), running: false, timer: null };
    state.set(key, s);
  }
  return s.fullHash === fullHash && s.css ? s.css : null;
}

/**
 * Recomputes in the background. onChange runs when the trimmed stylesheet differs from before,
 * so the caller can drop cached pages that point at the old one.
 */
export function schedulePurge(siteId, fullCss, fullHash, jsFiles, onChange, { delay = DEBOUNCE_MS } = {}) {
  const key = String(siteId);
  const s = state.get(key) || { running: false, timer: null };
  state.set(key, s);
  clearTimeout(s.timer);
  s.timer = setTimeout(async () => {
    if (s.running) return schedulePurge(siteId, fullCss, fullHash, jsFiles, onChange, { delay });
    s.running = true;
    try {
      const started = Date.now();
      const tokens = await collectTokens(siteId, jsFiles);
      const tokensHash = crypto.createHash('sha1').update(tokens.join(' ')).digest('hex');
      if (s.fullHash === fullHash && s.tokensHash === tokensHash && s.css) return;
      const css = await purge(fullCss, tokens);
      const changed = css !== s.css;
      Object.assign(s, { fullHash, tokensHash, css });
      writeDisk(key, { fullHash, tokensHash, css });
      logger.info({ siteId: key, ms: Date.now() - started, fullKb: Math.round(fullCss.length / 1024), kb: Math.round(css.length / 1024) }, 'trimmed site stylesheet');
      if (changed) onChange?.();
    } catch (err) {
      logger.warn({ err: err.message }, 'could not trim the site stylesheet; the full one stays in use');
    } finally {
      s.running = false;
    }
  }, delay);
  s.timer.unref?.();
}

// ---------------------------------------------------------------- per page

const PAGE_CACHE_MAX = 400;
const pageCss = new Map(); // `${siteHash}:${tokensHash}` -> css (LRU)
const pageQueue = [];
let pageWorking = false;
let libraryFreeJsTokens = new Map(); // siteId -> tokens of the site's own scripts

const pageDir = (siteId) => path.join(STORAGE_ROOT, 'sites', String(siteId), 'derived', 'page-css');

function pageKey(siteHash, html) {
  const tokens = [...new Set(html.match(TOKEN_RE) || [])].sort();
  return { tokens, key: `${siteHash}-${crypto.createHash('sha1').update(tokens.join(' ')).digest('hex').slice(0, 16)}` };
}

function remember(key, css) {
  pageCss.delete(key);
  pageCss.set(key, css);
  if (pageCss.size > PAGE_CACHE_MAX) pageCss.delete(pageCss.keys().next().value);
}

async function siteScriptTokens(siteId, jsFiles) {
  const k = String(siteId);
  if (!libraryFreeJsTokens.has(k)) {
    const tokens = new Set(clientJsBuffer.toString('utf8').match(TOKEN_RE) || []);
    for (const t of serverHtmlTokens()) tokens.add(t);
    for (const f of jsFiles) {
      try {
        const text = fs.readFileSync(f, 'utf8');
        if (!LIBRARY_JS.test(text.slice(0, 400))) for (const t of text.match(TOKEN_RE) || []) tokens.add(t);
      } catch {
        /* missing file */
      }
    }
    libraryFreeJsTokens.set(k, [...tokens]);
  }
  return libraryFreeJsTokens.get(k);
}

async function drainPageQueue() {
  if (pageWorking) return;
  pageWorking = true;
  try {
    while (pageQueue.length) {
      const job = pageQueue.shift();
      if (pageCss.has(job.key)) continue;
      try {
        const extra = await siteScriptTokens(job.siteId, job.jsFiles);
        const css = await purge(job.siteCss, [...job.tokens, ...extra], { page: true });
        fs.mkdirSync(pageDir(job.siteId), { recursive: true });
        fs.writeFileSync(path.join(pageDir(job.siteId), `${job.key}.css`), css);
        remember(job.key, css);
        job.onReady?.();
      } catch (err) {
        logger.warn({ err: err.message }, 'could not make a page stylesheet');
      }
      await new Promise((r) => setTimeout(r, 50)); // leave room for visitors on a small server
    }
  } finally {
    pageWorking = false;
  }
}

/**
 * The CSS one page needs, or null when it is not ready yet (it is then made in the background
 * and onReady runs, so the cached page can be dropped and rendered again with it).
 */
export function getPageCss({ siteId, siteCss, siteHash, html, jsFiles, onReady }) {
  const { tokens, key } = pageKey(siteHash, html);
  const hit = pageCss.get(key);
  if (hit !== undefined) {
    remember(key, hit);
    return { css: hit, key };
  }
  try {
    const css = fs.readFileSync(path.join(pageDir(siteId), `${key}.css`), 'utf8');
    remember(key, css);
    return { css, key };
  } catch {
    /* not made yet */
  }
  if (!pageQueue.some((j) => j.key === key) && pageQueue.length < 1000) {
    pageQueue.push({ key, siteId, siteCss, tokens, jsFiles, onReady });
    setTimeout(drainPageQueue, 0).unref?.();
  }
  return null;
}

/** Old page stylesheets (from earlier site stylesheets) are removed when the site one changes. */
export function prunePageCss(siteId, keepSiteHash) {
  try {
    for (const f of fs.readdirSync(pageDir(siteId))) if (!f.startsWith(`${keepSiteHash}-`)) fs.rmSync(path.join(pageDir(siteId), f), { force: true });
  } catch {
    /* nothing yet */
  }
  for (const k of pageCss.keys()) if (!k.startsWith(`${keepSiteHash}-`)) pageCss.delete(k);
}
