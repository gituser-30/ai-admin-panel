import crypto from 'crypto';
import path from 'path';
import * as cheerio from 'cheerio';
import sharp from 'sharp';
import { storage } from '../storage/local.js';
import { safeFetch } from '../security/ssrfGuard.js';
import { Media } from '../../models/Media.js';
import { ThemeAsset } from '../../models/ThemeAsset.js';

const MAX_ASSET_BYTES = 50 * 1024 * 1024; // 50 MB

function extFromMimeOrUrl(contentType, assetUrl) {
  const ct = (contentType || '').split(';')[0].trim().toLowerCase();
  const map = {
    'text/css': '.css',
    'application/javascript': '.js',
    'text/javascript': '.js',
    'image/png': '.png',
    'image/jpeg': '.jpg',
    'image/webp': '.webp',
    'image/gif': '.gif',
    'image/svg+xml': '.svg',
    'image/x-icon': '.ico',
    'font/woff2': '.woff2',
    'font/woff': '.woff',
    'font/ttf': '.ttf',
    'application/pdf': '.pdf'
  };
  if (map[ct]) return map[ct];
  try {
    const ext = path.extname(new URL(assetUrl).pathname);
    return ext || '.bin';
  } catch {
    return '.bin';
  }
}

function isThirdPartyTracker(src, siteOrigin) {
  try {
    const u = new URL(src, siteOrigin);
    if (u.origin === siteOrigin) return false;
    return /googletagmanager|google-analytics|gtag|facebook\.net|fbevents|hotjar|intercom|crisp|hubspot|clarity\.ms|doubleclick/i.test(
      u.hostname + u.pathname
    );
  } catch {
    return false;
  }
}

export async function processAssets(siteId, siteOrigin, capturedPages, options = {}, onLog = () => {}) {
  const urlMap = new Map(); // originalUrl -> localPublicUrl
  const mediaMap = new Map(); // localPublicUrl -> Media doc
  const cssAssets = [];
  const fontAssets = [];
  const jsAssets = [];
  const thirdPartyScripts = [];
  const cssVariables = {};
  const detectedFonts = new Set();
  const inlineCssSet = new Set();

  async function downloadAndSave(rawUrl, baseUrl, kind = 'asset') {
    let absUrl;
    try {
      absUrl = new URL(rawUrl, baseUrl).toString();
    } catch {
      return null;
    }
    if (!absUrl.startsWith('http://') && !absUrl.startsWith('https://')) return null;
    if (urlMap.has(absUrl)) return urlMap.get(absUrl);

    try {
      const res = await safeFetch(absUrl, {
        allowLocalhostInTest: options.allowLocalhostInTest,
        timeoutMs: 15000
      });
      if (!res.ok) return null;

      const contentLength = Number(res.headers.get('content-length') || 0);
      if (contentLength > MAX_ASSET_BYTES) return null;

      const arrayBuf = await res.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);
      if (buffer.length > MAX_ASSET_BYTES) return null;

      const contentType = res.headers.get('content-type') || 'application/octet-stream';
      const hash = crypto.createHash('sha1').update(absUrl).digest('hex').slice(0, 16);
      const ext = extFromMimeOrUrl(contentType, absUrl);
      const filename = `${hash}${ext}`;
      const subpath = `assets/${filename}`;

      let finalBuffer = buffer;
      if (kind === 'css' || contentType.includes('text/css')) {
        let cssText = buffer.toString('utf8');
        // Extract CSS variables
        const varMatches = cssText.matchAll(/(--[a-zA-Z0-9-_]+)\s*:\s*([^;}{]+);/g);
        for (const m of varMatches) {
          cssVariables[m[1]] = m[2].trim();
        }
        // Rewrite url(...) inside CSS
        const matches = [...cssText.matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g)];
        for (const m of matches) {
          const ref = m[2];
          if (ref.startsWith('data:') || ref.startsWith('#')) continue;
          const subLocal = await downloadAndSave(ref, absUrl, 'font-or-img');
          if (subLocal) {
            cssText = cssText.split(m[0]).join(`url("${subLocal}")`);
          }
        }
        finalBuffer = Buffer.from(cssText, 'utf8');
      }

      await storage.saveFile(siteId, subpath, finalBuffer);
      const publicUrl = storage.getPublicUrl(siteId, subpath);
      urlMap.set(absUrl, publicUrl);

      if (contentType.startsWith('image/') && !contentType.includes('svg')) {
        let width = 0;
        let height = 0;
        let webpUrl = '';
        try {
          const meta = await sharp(finalBuffer).metadata();
          width = meta.width || 0;
          height = meta.height || 0;
          const webpBuf = await sharp(finalBuffer).webp({ quality: 85 }).toBuffer();
          const webpSub = `assets/${hash}.webp`;
          await storage.saveFile(siteId, webpSub, webpBuf);
          webpUrl = storage.getPublicUrl(siteId, webpSub);
        } catch {
          // Non-raster or unsupported image format
        }

        const media = await Media.create({
          siteId,
          filename,
          originalFilename: path.basename(new URL(absUrl).pathname) || filename,
          url: publicUrl,
          webpUrl,
          mimeType: contentType.split(';')[0],
          size: finalBuffer.length,
          width,
          height,
          originalUrl: absUrl
        });
        mediaMap.set(publicUrl, media);
      } else if (kind === 'css' || ext === '.css') {
        const asset = await ThemeAsset.create({
          siteId,
          type: 'css',
          url: publicUrl,
          originalUrl: absUrl,
          filename,
          order: cssAssets.length
        });
        cssAssets.push(asset);
      } else if (/\.(woff2?|ttf|eot|otf)$/i.test(ext)) {
        const asset = await ThemeAsset.create({
          siteId,
          type: 'font',
          url: publicUrl,
          originalUrl: absUrl,
          filename
        });
        fontAssets.push(asset);
      } else if (ext === '.js') {
        const asset = await ThemeAsset.create({
          siteId,
          type: 'js',
          url: publicUrl,
          originalUrl: absUrl,
          filename,
          order: jsAssets.length
        });
        jsAssets.push(asset);
      }

      return publicUrl;
    } catch {
      return null;
    }
  }

  for (const page of capturedPages) {
    const $ = cheerio.load(page.renderedHtml);

    // Stylesheets
    const linkEls = $('link[rel="stylesheet"]').toArray();
    for (const el of linkEls) {
      const href = $(el).attr('href');
      if (!href) continue;
      const localUrl = await downloadAndSave(href, page.url, 'css');
      if (localUrl) $(el).attr('href', localUrl);
    }

    // Icons
    const iconEls = $('link[rel*="icon"]').toArray();
    for (const el of iconEls) {
      const href = $(el).attr('href');
      if (!href) continue;
      const localUrl = await downloadAndSave(href, page.url, 'image');
      if (localUrl) $(el).attr('href', localUrl);
    }

    // Images (resolve lazy data-src too)
    const imgEls = $('img').toArray();
    for (const el of imgEls) {
      const dataSrc = $(el).attr('data-src') || $(el).attr('data-lazy-src');
      const src = $(el).attr('src') || dataSrc;
      if (src && !src.startsWith('data:')) {
        const localUrl = await downloadAndSave(src, page.url, 'image');
        if (localUrl) {
          $(el).attr('src', localUrl);
          if (dataSrc) $(el).attr('data-src', localUrl);
        }
      }
      const srcset = $(el).attr('srcset');
      if (srcset) {
        const parts = srcset.split(',').map((s) => s.trim()).filter(Boolean);
        const newParts = [];
        for (const p of parts) {
          const [u, descriptor] = p.split(/\s+/);
          const localUrl = await downloadAndSave(u, page.url, 'image');
          newParts.push(localUrl ? `${localUrl}${descriptor ? ' ' + descriptor : ''}` : p);
        }
        $(el).attr('srcset', newParts.join(', '));
      }
    }

    // Scripts
    const scriptEls = $('script[src]').toArray();
    for (const el of scriptEls) {
      const src = $(el).attr('src');
      if (!src) continue;
      if (isThirdPartyTracker(src, siteOrigin)) {
        const id = crypto.createHash('md5').update(src).digest('hex').slice(0, 8);
        if (!thirdPartyScripts.some((s) => s.id === id)) {
          thirdPartyScripts.push({
            id,
            src,
            label: new URL(src, siteOrigin).hostname,
            enabled: true
          });
        }
        $(el).attr('data-third-party-id', id);
        continue;
      }
      const localUrl = await downloadAndSave(src, page.url, 'js');
      if (localUrl) $(el).attr('src', localUrl);
    }

    // Inline style url(...)
    $('[style*="url("]').each((_, el) => {
      const styleVal = $(el).attr('style') || '';
      const updated = styleVal.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (full, _q, u) => {
        if (u.startsWith('data:')) return full;
        const abs = (() => {
          try {
            return new URL(u, page.url).toString();
          } catch {
            return null;
          }
        })();
        if (abs && urlMap.has(abs)) {
          return `url("${urlMap.get(abs)}")`;
        }
        return full;
      });
      $(el).attr('style', updated);
    });

    // Extract font families and preserve inline <style> blocks
    $('style').each((_, el) => {
      const txt = $(el).html() || '';
      if (txt.trim()) {
        inlineCssSet.add(txt);
      }
      for (const m of txt.matchAll(/font-family:\s*([^;}{]+)/gi)) {
        detectedFonts.add(m[1].trim().replace(/['"]/g, '').split(',')[0].trim());
      }
    });

    page.rewrittenHtml = $.html();
  }

  onLog(`Saved ${urlMap.size} website files and ${mediaMap.size} images`);

  return {
    urlMap,
    mediaMap,
    cssAssets,
    fontAssets,
    jsAssets,
    thirdPartyScripts,
    cssVariables,
    inlineCss: [...inlineCssSet].join('\n'),
    detectedFonts: [...detectedFonts].filter(Boolean)
  };
}
