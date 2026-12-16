import { sanitizeRichText } from '../security/sanitizeHtml.js';

const STRIP_RE = /[\u0000-\u0020\u007f-\u009f\u200b-\u200f\u2028\u2029\ufeff]/g;
const SCHEME_RE = /^([a-z][a-z0-9+.-]*):/i;

/** http(s), mailto, tel, relative and #-links only; anything else becomes "#". */
export function safeUrl(raw, { allowDataImage = false } = {}) {
  const value = String(raw ?? '').trim();
  if (!value) return '';
  const probe = value.replace(STRIP_RE, '');
  const m = probe.match(SCHEME_RE);
  if (!m) return value;
  const scheme = m[1].toLowerCase();
  if (['http', 'https', 'mailto', 'tel'].includes(scheme)) return value;
  if (allowDataImage && /^data:image\/(png|gif|jpe?g|webp);base64,/i.test(probe)) return value;
  return '#';
}

// Content is stored as raw text, so "&" is left alone (existing entities keep working);
// the characters that can open a tag or leave an attribute are neutralised.
export const escapeText = (s) =>
  s.replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/`/g, '&#96;');

const URL_KEYS = /^(url|href|src|link|image|poster|action)$/i;

function stripActive(html) {
  return String(html)
    .replace(/<\s*script\b[\s\S]*?<\s*\/\s*script\s*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(["']?)\s*(javascript|vbscript):[^"'>\s]*\2/gi, '$1="#"');
}

function walk(value, type, key) {
  if (typeof value === 'string') {
    if (type === 'richtext') return sanitizeRichText(value);
    if (type === 'embed') return stripActive(value);
    if (key && URL_KEYS.test(key)) return escapeText(safeUrl(value, { allowDataImage: true }));
    return escapeText(value);
  }
  if (Array.isArray(value)) return value.map((v) => walk(v, type, key));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = walk(v, type, k);
    return out;
  }
  return value;
}

/** Block content made safe for templates rendered without Handlebars escaping. */
export function safeContent(block) {
  const types = {};
  for (const f of block.schema || []) types[f.key] = f.type;
  const out = {};
  for (const [k, v] of Object.entries(block.content || {})) out[k] = walk(v, types[k], k);
  return out;
}

const URL_ATTRS = ['href', 'src', 'action', 'formaction', 'poster', 'xlink:href', 'data'];
/** Last line of defence on the finished DOM. */
export function neutralizeDangerousUrls($) {
  for (const attr of URL_ATTRS) {
    $(`[${attr.replace(':', '\\:')}]`).each((_, el) => {
      const v = $(el).attr(attr);
      const next = safeUrl(v, { allowDataImage: attr === 'src' || attr === 'poster' });
      if (next !== v && next === '#') $(el).attr(attr, el.tagName === 'a' ? '#' : 'about:blank');
    });
  }
}
