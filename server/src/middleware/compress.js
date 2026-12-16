import zlib from 'zlib';

const COMPRESSIBLE = /^(text\/|application\/(json|javascript|x-javascript|xml|manifest\+json|ld\+json)|image\/svg\+xml|font\/(ttf|otf)|application\/vnd\.ms-fontobject)|\+(json|xml)$/i;
const THRESHOLD = 1024;

function pickEncoding(header) {
  const h = String(header || '').toLowerCase();
  const ok = (name) => new RegExp(`(^|[,\\s])${name}(;q=(?!0(\\.0*)?(,|$)))?\\s*(,|$)`).test(h);
  if (ok('br')) return 'br';
  if (ok('gzip') || /(^|,)\s*\*/.test(h)) return 'gzip';
  return null;
}

/**
 * Streaming Brotli/gzip for text responses (including express.static and res.send).
 * Dynamic responses use a fast Brotli quality; pages are compressed once and cached elsewhere.
 */
export function compress() {
  return (req, res, next) => {
    if (req.method === 'HEAD') return next();
    const encoding = pickEncoding(req.headers['accept-encoding']);
    if (!encoding) return next();

    const { write, end, writeHead } = res;
    let stream = null;
    let decided = false;

    const decide = () => {
      if (decided) return;
      decided = true;
      const type = String(res.getHeader('Content-Type') || '');
      const length = Number(res.getHeader('Content-Length') || 0);
      const cc = String(res.getHeader('Cache-Control') || '');
      if (
        res.getHeader('Content-Encoding') ||
        res.statusCode === 204 ||
        res.statusCode === 304 ||
        !COMPRESSIBLE.test(type) ||
        /no-transform/i.test(cc) ||
        (length && length < THRESHOLD)
      ) {
        return;
      }
      stream =
        encoding === 'br'
          ? zlib.createBrotliCompress({ params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } })
          : zlib.createGzip({ level: 6 });
      res.setHeader('Content-Encoding', encoding);
      res.removeHeader('Content-Length');
      const vary = String(res.getHeader('Vary') || '');
      if (!/accept-encoding/i.test(vary)) res.setHeader('Vary', vary ? `${vary}, Accept-Encoding` : 'Accept-Encoding');
      const etag = String(res.getHeader('ETag') || '');
      if (etag && !etag.startsWith('W/')) res.setHeader('ETag', `W/${etag}`);
      stream.on('data', (chunk) => {
        if (write.call(res, chunk) === false) stream.pause();
      });
      stream.on('end', () => end.call(res));
      res.on('drain', () => stream && stream.resume());
    };

    res.writeHead = function patched(...args) {
      decide();
      return writeHead.apply(this, args);
    };
    res.write = function patchedWrite(chunk, enc, cb) {
      if (!decided) this.writeHead(this.statusCode);
      if (!stream) return write.call(this, chunk, enc, cb);
      return stream.write(chunk, enc, cb);
    };
    res.end = function patchedEnd(chunk, enc, cb) {
      if (typeof chunk === 'function') { cb = chunk; chunk = null; }
      if (!decided) {
        // Size is known here for res.send(): decide before headers go out.
        if (chunk && !this.getHeader('Content-Length')) this.setHeader('Content-Length', Buffer.byteLength(chunk, typeof enc === 'string' ? enc : undefined));
        this.writeHead(this.statusCode);
      }
      if (!stream) return end.call(this, chunk, enc, cb);
      if (chunk) stream.write(chunk, enc);
      stream.end();
      return this;
    };
    next();
  };
}
