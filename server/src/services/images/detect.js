import sharp from 'sharp';
import { MAX_INPUT_PIXELS } from './variants.js';

export const TYPES = {
  jpeg: { ext: '.jpg', mime: 'image/jpeg' },
  png: { ext: '.png', mime: 'image/png' },
  webp: { ext: '.webp', mime: 'image/webp' },
  gif: { ext: '.gif', mime: 'image/gif' },
  svg: { ext: '.svg', mime: 'image/svg+xml' },
  pdf: { ext: '.pdf', mime: 'application/pdf' }
};

function looksLikeSvg(buf) {
  const head = buf.subarray(0, 2048).toString('utf8').replace(/^﻿/, '');
  return /^\s*(<\?xml[^>]*\?>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE\s+svg[^>]*>\s*)?<svg[\s>]/i.test(head);
}

/** Returns a reason string when the SVG is unsafe, otherwise null. */
export function svgProblem(buf) {
  let text = buf.toString('utf8');
  // decode numeric entities so "&#106;avascript:" cannot hide
  text = text.replace(/&#x([0-9a-f]+);?/gi, (_, h) => String.fromCodePoint(parseInt(h, 16) || 32))
    .replace(/&#(\d+);?/g, (_, d) => String.fromCodePoint(parseInt(d, 10) || 32));
  if (/<\s*script/i.test(text)) return 'scripts';
  if (/<\s*foreignObject/i.test(text)) return 'foreignObject';
  if (/<\s*(iframe|embed|object|audio|video|animate|set)\b/i.test(text)) return 'embedded content';
  if (/\son[a-z]+\s*=/i.test(text)) return 'event handlers';
  if (/javascript\s*:/i.test(text)) return 'javascript links';
  if (/<!ENTITY/i.test(text)) return 'entity declarations';
  if (/@import/i.test(text)) return 'CSS imports';
  if (/url\(\s*["']?\s*(https?:)?\/\//i.test(text)) return 'external references';
  const hrefRe = /(?:xlink:)?href\s*=\s*(["'])(.*?)\1/gi;
  let m;
  while ((m = hrefRe.exec(text))) {
    const v = m[2].trim();
    if (v && !v.startsWith('#') && !/^data:image\/(png|jpe?g|gif|webp);base64,/i.test(v)) {
      return 'external references';
    }
  }
  return null;
}

/**
 * Detect the real type from file content. Returns
 * { kind: 'jpeg'|'png'|'webp'|'gif'|'svg'|'pdf', ext, mime, width?, height?, animated? } or null.
 */
export async function detectFileType(buf) {
  if (!buf || buf.length < 8) return null;
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') return { kind: 'pdf', ...TYPES.pdf };
  if (looksLikeSvg(buf)) return { kind: 'svg', ...TYPES.svg };
  try {
    const meta = await sharp(buf, { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'error' }).metadata();
    if (!TYPES[meta.format] || meta.format === 'svg' || meta.format === 'pdf') return null;
    let { width = 0, height = 0 } = meta;
    if (meta.orientation && meta.orientation >= 5) [width, height] = [height, width];
    return { kind: meta.format, ...TYPES[meta.format], width, height, animated: (meta.pages || 1) > 1 };
  } catch {
    return null;
  }
}
