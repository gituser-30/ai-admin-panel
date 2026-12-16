import { encodedBody } from './pageCache.js';

export const PUBLIC_HTML_CACHE_CONTROL = 'public, max-age=0, s-maxage=300, stale-while-revalidate=86400';
// max-age=0 + ETag: browsers always revalidate (a 304 is nearly free) so an
// edit is never hidden for long; a CDN may serve a page for 5 minutes and
// refresh it in the background for a day.

/**
 * Sends a cache entry with ETag/304 and br/gzip. `cacheable` false = preview/editor.
 */
export async function sendEntry(req, res, entry, { cacheable = true, status = entry.status, headers = {} } = {}) {
  res.set('Content-Type', 'text/html; charset=utf-8');
  res.set('Vary', 'Accept-Encoding');
  res.set('Cache-Control', cacheable && status === 200 ? PUBLIC_HTML_CACHE_CONTROL : cacheable ? 'public, max-age=60' : 'private, no-store');
  for (const [k, v] of Object.entries(headers)) res.set(k, v);
  if (cacheable && status === 200) {
    res.set('ETag', entry.etag);
    if (req.fresh) return res.status(304).end();
  }
  const enc = entry.bytes >= 1024 ? req.acceptsEncodings('br', 'gzip') : false;
  const body = await encodedBody(entry, enc || 'identity');
  if (enc) res.set('Content-Encoding', enc);
  res.set('Content-Length', String(body.length));
  return res.status(status).end(body);
}
