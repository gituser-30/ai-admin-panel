import zlib from 'zlib';
import crypto from 'crypto';
import { promisify } from 'util';
import { env } from '../../config/env.js';

const brotli = promisify(zlib.brotliCompress);
const gzip = promisify(zlib.gzip);

const maxBytes = () => env.PAGE_CACHE_MAX_MB * 1024 * 1024;
const cache = new Map(); // key -> entry; Map order = recency (LRU)
let total = 0;

const sizeOf = (e) => e.bytes + (e.br?.length || 0) + (e.gz?.length || 0);

export function makeEntry(html, status = 200, extra = {}) {
  const buf = Buffer.from(html, 'utf8');
  return {
    html,
    buf,
    bytes: buf.length,
    status,
    etag: `W/"${crypto.createHash('sha1').update(buf).digest('base64url').slice(0, 22)}"`,
    br: null,
    gz: null,
    ...extra
  };
}

/** Compressed copy, made once per cache entry. */
export async function encodedBody(entry, encoding) {
  if (encoding === 'br') {
    if (!entry.br) entry.br = await brotli(entry.buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } });
    return entry.br;
  }
  if (encoding === 'gzip') {
    if (!entry.gz) entry.gz = await gzip(entry.buf, { level: 6 });
    return entry.gz;
  }
  return entry.buf;
}

export function cacheGet(key) {
  const e = cache.get(key);
  if (!e) return null;
  cache.delete(key);
  cache.set(key, e);
  return e;
}

export function cacheSet(key, entry) {
  const old = cache.get(key);
  if (old) total -= sizeOf(old);
  cache.set(key, entry);
  total += sizeOf(entry);
  while (total > maxBytes() && cache.size > 1) {
    const [k, v] = cache.entries().next().value;
    cache.delete(k);
    total -= sizeOf(v);
  }
}

export function cacheInvalidatePrefix(prefix) {
  for (const [k, v] of cache) {
    if (k.startsWith(prefix)) {
      cache.delete(k);
      total -= sizeOf(v);
    }
  }
}

export const cacheStats = () => ({ entries: cache.size, bytes: total });
