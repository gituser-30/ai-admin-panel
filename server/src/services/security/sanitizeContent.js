import sanitizeHtml from 'sanitize-html';
import { sanitizeRichText } from './sanitizeHtml.js';

/**
 * Write-side sanitizing for block content (F1/F13).
 *
 * Rules that keep existing content stable:
 * - A string without "<" cannot contain a tag, so it is returned untouched
 *   (raw "&", "&amp;", quotes and newlines survive a save).
 * - A string with tags is cleaned; if the clean result is the same markup
 *   (only "<br/>" vs "<br />" or "&" vs "&amp;" differ) the original is kept.
 */

const SAFE_SCHEMES = ['http', 'https', 'mailto', 'tel'];
const INLINE_TAGS = ['b', 'strong', 'i', 'em', 'u', 's', 'br', 'span', 'sub', 'sup', 'small', 'mark', 'a', 'abbr'];
const IFRAME_HOSTS = [
  'www.youtube.com',
  'www.youtube-nocookie.com',
  'player.vimeo.com',
  'www.google.com',
  'maps.google.com'
];
const MAX_DEPTH = 8;

function canon(s) {
  return String(s).replace(/\s*\/>/g, '>').replace(/&amp;/g, '&');
}

function keepIfEquivalent(input, clean) {
  return canon(input) === canon(clean) ? input : clean;
}

/** Inline text: only formatting tags, no attributes except a[href] and span[class]. */
export function sanitizeInlineText(value) {
  if (typeof value !== 'string') return value;
  if (!value.includes('<')) return value;
  const clean = sanitizeHtml(value, {
    allowedTags: INLINE_TAGS,
    allowedAttributes: { a: ['href', 'title', 'target', 'rel'], span: ['class'], abbr: ['title'] },
    allowedSchemes: SAFE_SCHEMES
  });
  return keepIfEquivalent(value, clean);
}

export function sanitizeRichTextKeep(value) {
  if (typeof value !== 'string') return value;
  if (!value.includes('<')) return value;
  return keepIfEquivalent(value, sanitizeRichText(value));
}

export function sanitizeEmbed(value) {
  if (typeof value !== 'string') return value;
  if (!value.includes('<')) return safeUrl(value);
  const clean = sanitizeHtml(value, {
    allowedTags: ['iframe'],
    allowedAttributes: {
      iframe: ['src', 'width', 'height', 'title', 'allow', 'allowfullscreen', 'frameborder', 'loading']
    },
    allowedIframeHostnames: IFRAME_HOSTS,
    allowedSchemes: ['https']
  });
  return keepIfEquivalent(value, clean);
}

function decodeForProbe(v) {
  return v
    .replace(/&#x([0-9a-f]+);?/gi, (_, h) => String.fromCodePoint(parseInt(h, 16) || 32))
    .replace(/&#(\d+);?/g, (_, d) => String.fromCodePoint(parseInt(d, 10) || 32))
    .replace(/&colon;/gi, ':')
    .replace(/&(tab|newline);/gi, '');
}

/**
 * One rule for every stored or rendered URL. Returns the original string when it is
 * safe, "#" when it uses a script-capable scheme. Quotes and angle brackets are
 * percent-encoded so the value cannot break out of an attribute.
 */
export function safeUrl(raw, { allowDataImage = false, httpsOnly = false } = {}) {
  if (raw === null || raw === undefined) return raw;
  if (typeof raw !== 'string') return '#';
  const probe = decodeForProbe(raw).replace(/[\u0000-\u0020\u007f-\u009f\u00a0\u200b-\u200f\u2028\u2029\ufeff]/g, '');
  // Inert placeholders used by cloned menus and tabs: they do nothing, so keep them as they are
  if (/^javascript:(;|void\(0\);?)?$/i.test(probe)) return raw;
  const scheme = probe.match(/^([a-z][a-z0-9+.-]*):/i);
  if (scheme) {
    const s = scheme[1].toLowerCase();
    const ok = httpsOnly ? s === 'https' : SAFE_SCHEMES.includes(s);
    const okData = allowDataImage && /^data:image\/(png|gif|jpe?g|webp|avif);base64,/i.test(probe);
    if (!ok && !okData) return '#';
  } else if (/^\/\/[^/]/.test(probe) && httpsOnly) {
    return '#';
  } else if (httpsOnly && !/^\//.test(probe) && probe !== '') {
    return '#';
  }
  return raw.replace(/"/g, '%22').replace(/</g, '%3C').replace(/>/g, '%3E');
}

/** Plain text destined for an attribute value (alt, title, placeholder). */
export function sanitizeAttrText(value) {
  if (typeof value !== 'string') return value;
  if (!/["<>]/.test(value)) return value;
  return value.replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

const URL_KEY = /(^|_)(url|href|src|link|image|poster)$/i;

function cleanLinkLike(v, opts) {
  if (typeof v === 'string') return safeUrl(v, opts);
  if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
  const out = {};
  for (const [k, x] of Object.entries(v)) {
    if (k === 'url' || k === 'href' || k === 'src') out[k] = safeUrl(x, opts);
    else if (k === 'alt' || k === 'title') out[k] = sanitizeAttrText(x);
    else if (k === 'target') out[k] = ['_blank', '_self'].includes(x) ? x : '_self';
    else out[k] = sanitizeGeneric(x, k, 1);
  }
  return out;
}

function sanitizeGeneric(v, key = '', depth = 0) {
  if (depth > MAX_DEPTH) return null;
  if (typeof v === 'string') {
    if (URL_KEY.test(key)) return safeUrl(v, { allowDataImage: /image|src|poster/i.test(key) });
    if (/^(alt|title|placeholder)$/i.test(key)) return sanitizeAttrText(v);
    return sanitizeInlineText(v);
  }
  if (Array.isArray(v)) return v.map((x) => sanitizeGeneric(x, key, depth + 1));
  if (v && typeof v === 'object') {
    const out = {};
    for (const [k, x] of Object.entries(v)) {
      if (k.startsWith('$') || k.includes('.')) continue;
      out[k] = sanitizeGeneric(x, k, depth + 1);
    }
    return out;
  }
  return v;
}

function sanitizeByType(value, field, depth) {
  if (depth > MAX_DEPTH) return null;
  const type = field?.type;
  switch (type) {
    case 'richtext':
      return typeof value === 'string' ? sanitizeRichTextKeep(value) : sanitizeGeneric(value, field.key, depth);
    case 'link':
    case 'button':
      return cleanLinkLike(value, {});
    case 'image':
      return cleanLinkLike(value, { allowDataImage: true });
    case 'gallery':
      return Array.isArray(value) ? value.map((x) => cleanLinkLike(x, { allowDataImage: true })) : sanitizeGeneric(value, field.key, depth);
    case 'embed':
      return typeof value === 'string' ? sanitizeEmbed(value) : cleanLinkLike(value, { httpsOnly: true });
    case 'repeater': {
      if (!Array.isArray(value)) return sanitizeGeneric(value, field.key, depth);
      const sub = Array.isArray(field.fields) ? field.fields : [];
      return value.map((row) =>
        row && typeof row === 'object' && !Array.isArray(row) ? sanitizeObject(sub, row, depth + 1) : sanitizeGeneric(row, field.key, depth + 1)
      );
    }
    case 'boolean':
    case 'toggle':
    case 'number':
      return value;
    case 'text':
    case 'textarea':
    default:
      return sanitizeGeneric(value, field?.key || '', depth);
  }
}

function sanitizeObject(schema, content, depth = 0) {
  const fields = new Map();
  for (const f of schema || []) {
    const plain = typeof f?.toObject === 'function' ? f.toObject() : f;
    if (plain?.key) fields.set(plain.key, plain);
  }
  const out = {};
  for (const [k, v] of Object.entries(content || {})) {
    if (k.startsWith('$') || k.includes('.')) continue;
    out[k] = fields.has(k) ? sanitizeByType(v, fields.get(k), depth) : sanitizeGeneric(v, k, depth);
  }
  return out;
}

/** Single entry point used by every write path that stores block content. */
export function sanitizeContent(schema, content) {
  if (!content || typeof content !== 'object' || Array.isArray(content)) return {};
  return sanitizeObject(schema, content, 0);
}

/** Heading/title strings used in HTML templates. */
export function escapeText(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** CSS-safe style values for inline style edits. */
export function safeStyleValue(val) {
  const s = String(val);
  if (!/^[#\w\s.,%()+\-/!]+$/.test(s) || /url\s*\(|expression|@import|javascript/i.test(s)) return null;
  return s;
}
