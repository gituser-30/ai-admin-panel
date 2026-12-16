import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import http from 'http';
import * as cheerio from 'cheerio';
import { createApp } from '../src/app.js';
import { env, STORAGE_ROOT } from '../src/config/env.js';
import { Site } from '../src/models/Site.js';
import { Page } from '../src/models/Page.js';
import { Block } from '../src/models/Block.js';
import { Redirect } from '../src/models/Redirect.js';
import { clearSiteLookups } from '../src/services/site/lookup.js';
import { invalidateSiteCache } from '../src/services/renderer/renderPage.js';

const MONGO = 'mongodb://127.0.0.1:27017/aicms_public_site_test';
const DOMAIN = 'college.test';
const PARA = 'Our college offers undergraduate programmes in arts, commerce and science with experienced faculty and modern laboratories for every student.';

const app = createApp();
let site;
let storageDir;
const originals = {};

async function mkPage(p, title, template, extra = {}, content = {}) {
  const block = await Block.create({ siteId: site._id, name: 'Content Section', type: 'section', template, content });
  return Page.create({
    siteId: site._id, title, slug: p.split('/').pop() || 'home', path: p, status: 'published',
    blockIds: [block._id], ...extra
  });
}

beforeAll(async () => {
  await mongoose.connect(MONGO);
  await mongoose.connection.dropDatabase();
  for (const k of ['SITE_DOMAIN', 'SITE_URL', 'SITE_URL_SET', 'NODE_ENV']) originals[k] = env[k];
  env.SITE_DOMAIN = DOMAIN;
  env.SITE_URL = 'https://www.college.test';
  env.SITE_URL_SET = true;

  const ownerId = new mongoose.Types.ObjectId();
  site = await Site.create({
    name: 'Test College', domain: DOMAIN, sourceUrl: `https://${DOMAIN}`, ownerId, previewToken: 'tok123',
    settings: {
      analyticsId: 'G-TEST1234', gtmId: 'GTM-ABCD123', googleSiteVerification: 'abcdefghijklmnopqrstuvwxyz0123',
      organization: { legalName: 'Test College of Arts', telephone: '+91 22 0000 0000', sameAs: ['https://facebook.com/test', 'javascript:alert(1)'], address: { addressLocality: 'Thane' } }
    }
  });
  storageDir = path.join(STORAGE_ROOT, 'sites', String(site._id));
  fs.mkdirSync(path.join(storageDir, 'derived'), { recursive: true });
  fs.mkdirSync(path.join(storageDir, 'files', 'docs'), { recursive: true });
  fs.writeFileSync(path.join(storageDir, 'files', 'docs', 'syllabus.pdf'), '%PDF-1.4 test');
  const heroUrl = `/assets/${site._id}/assets/hero.jpg`;
  fs.writeFileSync(path.join(storageDir, 'derived', 'manifest.json'), JSON.stringify({
    version: 1,
    images: { [heroUrl]: { width: 2000, height: 1000, variants: [
      { w: 480, h: 240, bytes: 1, url: `/assets/${site._id}/derived/hero-aaaaaaaa-480.webp` },
      { w: 1024, h: 512, bytes: 1, url: `/assets/${site._id}/derived/hero-aaaaaaaa-1024.webp` }] } }
  }));

  await mkPage('/', 'Home', `<section><h1>Welcome to Test College</h1><p>${PARA}</p><img src="${heroUrl}" alt=""><img src="/assets/x/other.jpg" alt="Library"><a href="/about/">About us</a><a href="https://${DOMAIN}/old/">Old</a><a href="javascript:alert(1)">Bad</a></section>`);
  await mkPage('/about', 'Home', `<section><h1>About the college</h1><h1>Second heading</h1><p>${PARA} Founded long ago.</p></section>`, { seo: { metaTitle: 'Home', metaDescription: 'x' } });
  await mkPage('/noheading', 'No heading page', `<section><h2>Admissions open</h2><p>${PARA}</p></section>`);
  await mkPage('/noindex', 'Private', '<section><h1>Private</h1></section>', { seo: { noindex: true } });
  await mkPage('/notfound-page', 'Gone', '<section><h1>Gone</h1></section>', { is404: true });
  await mkPage('/non-statutory-committees/dept-of-lifelong-learning-and-extension-(dlle)', 'DLLE', '<section><h1>DLLE</h1></section>');
  await mkPage('/library/CSA-SDI', 'CSA', '<section><h1>CSA SDI</h1></section>');
  await mkPage('/q&a', 'Q and A', '<section><h1>Q &amp; A</h1></section>');
  await mkPage('/xss', 'Escapes', '<section><h1>{{text_1}}</h1><a href="{{link_1.url}}">go</a></section>', {}, { text_1: '<img src=x onerror=alert(1)>', link_1: { url: 'java\tscript:alert(1)' } });
  await Redirect.create({ siteId: site._id, fromPath: '/old', toPath: '/about', statusCode: 301 });
  clearSiteLookups();
});

afterAll(async () => {
  Object.assign(env, originals);
  fs.rmSync(storageDir, { recursive: true, force: true });
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

const html = (res) => cheerio.load(res.text);

// supertest cannot read Brotli, so these go through a real socket and fetch.
async function fetchLocal(url, headers) {
  const server = http.createServer(app).listen(0);
  try {
    return await fetch(`http://127.0.0.1:${server.address().port}${url}`, { headers });
  } finally {
    server.close();
  }
}

describe('root serving', () => {
  it('serves the home page at / with root-relative links and redirects links to their final target', async () => {
    const res = await request(app).get('/');
    expect(res.status).toBe(200);
    expect(res.text).not.toContain('/sites/');
    const $ = html(res);
    expect($('a[href="/about"]').length).toBe(2); // /about/ and the link that pointed at the /old redirect
    expect($('a[href^="javascript"]').length).toBe(0);
  });

  it('keeps odd stored paths working', async () => {
    expect((await request(app).get('/non-statutory-committees/dept-of-lifelong-learning-and-extension-(dlle)')).status).toBe(200);
    expect((await request(app).get('/library/CSA-SDI')).status).toBe(200);
    expect((await request(app).get('/q&a')).status).toBe(200);
  });

  it('answers trailing slash, wrong case and index variants with one 301 and keeps the query', async () => {
    for (const [from, to] of [['/about/', '/about'], ['/ABOUT?x=1', '/about?x=1'], ['/index.html', '/'], ['/about/index.html?a=b', '/about?a=b'], ['/library/csa-sdi', '/library/CSA-SDI']]) {
      const res = await request(app).get(from);
      expect(res.status, from).toBe(301);
      expect(res.headers.location).toBe(to);
    }
  });

  it('turns bad encoding into 400 and never redirects to another host', async () => {
    expect((await request(app).get('/%E0%A4%A')).status).toBe(400);
    for (const bad of ['//evil.com', '//evil.com/', '/%2F%2Fevil.com', '/\\evil.com', '//evil.com/ABOUT']) {
      const res = await request(app).get(bad);
      const loc = res.headers.location || '';
      expect(loc.startsWith('//'), bad).toBe(false);
      expect(loc.includes('evil.com') && /^(https?:)?\/\//.test(loc), bad).toBe(false);
      expect([301, 400, 404]).toContain(res.status);
    }
  });

  it('applies stored redirects', async () => {
    const res = await request(app).get('/old');
    expect(res.status).toBe(301);
    expect(res.headers.location).toBe('/about');
  });

  it('leaves /api alone and answers HEAD', async () => {
    expect((await request(app).get('/api/health')).body.ok).toBe(true);
    expect((await request(app).get('/api/config')).body).toMatchObject({ siteDomain: DOMAIN, cloneEnabled: expect.any(Boolean) });
    const head = await request(app).head('/about');
    expect(head.status).toBe(200);
    expect(head.text || '').toBe('');
  });

  it('redirects /sites/<domain> to the root in production, but not with a preview token', async () => {
    expect((await request(app).get(`/sites/${DOMAIN}/about`)).status).toBe(200); // test env
    env.NODE_ENV = 'production';
    try {
      const res = await request(app).get(`/sites/${DOMAIN}/about?x=1`);
      expect(res.status).toBe(301);
      expect(res.headers.location).toBe('/about?x=1');
      const preview = await request(app).get(`/sites/${DOMAIN}/about?preview=tok123&editOverlay=1`);
      expect(preview.status).toBe(200);
      expect(preview.text).toContain(`/sites/${DOMAIN}`);
      expect(preview.headers['cache-control']).toContain('no-store');
      expect(preview.text).toContain('noindex');
    } finally {
      env.NODE_ENV = originals.NODE_ENV;
    }
  });
});

describe('documents and 404', () => {
  it('serves stored documents and never redirects to its own host', async () => {
    const ok = await request(app).get('/docs/syllabus.pdf');
    expect(ok.status).toBe(200);
    const missing = await request(app).get('/docs/missing.pdf');
    expect(missing.status).toBe(404);
    expect(missing.headers.location).toBeUndefined();
    expect(missing.text).toContain('Test College');
    expect((await request(app).get('/docs/%2e%2e/%2e%2e/derived/manifest.json.pdf')).status).toBe(404);
    expect((await request(app).get('/docs/..%2f..%2fderived%2fmanifest.pdf')).status).toBe(404);
  });

  it('returns a real 404 with noindex, using the stored 404 page when there is one', async () => {
    const res = await request(app).get('/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.headers['x-robots-tag']).toContain('noindex');
    expect(res.text).toContain('noindex');
  });
});

describe('head and SEO', () => {
  it('derives a unique title and description for pages that copy the home page', async () => {
    const home = html(await request(app).get('/'));
    const about = html(await request(app).get('/about'));
    expect(about('title').text()).not.toBe('Home');
    expect(about('title').text()).toContain('About the college');
    expect(about('meta[name=description]').attr('content')).toContain('undergraduate programmes');
    expect(about('title').text()).not.toBe(home('title').text());
    expect(about('meta[name=description]').attr('content').length).toBeLessThanOrEqual(160);
  });

  it('computes canonical, Open Graph, Twitter, viewport and lang', async () => {
    const $ = html(await request(app).get('/about'));
    expect($('link[rel=canonical]').attr('href')).toBe('https://www.college.test/about');
    expect($('meta[property="og:url"]').attr('content')).toBe('https://www.college.test/about');
    expect($('meta[property="og:title"]').attr('content')).toBe($('title').text());
    expect($('meta[name="twitter:card"]').length).toBe(1);
    expect($('meta[name=viewport]').length).toBe(1);
    expect($('html').attr('lang')).toBe('en');
    expect($('meta[name=google-site-verification]').attr('content')).toBe('abcdefghijklmnopqrstuvwxyz0123');
  });

  it('adds organization and website JSON-LD on home and breadcrumbs inside, using only known values', async () => {
    const home = html(await request(app).get('/'));
    const ld = home('script[type="application/ld+json"]').map((_, e) => JSON.parse(home(e).text())).get();
    const org = ld.find((o) => o['@type'] === 'CollegeOrUniversity');
    expect(org.name).toBe('Test College of Arts');
    expect(org.telephone).toBe('+91 22 0000 0000');
    expect(org.sameAs).toEqual(['https://facebook.com/test']);
    expect(org.email).toBeUndefined();
    expect(ld.some((o) => o['@type'] === 'WebSite')).toBe(true);
    const inner = html(await request(app).get('/library/CSA-SDI'));
    const bc = JSON.parse(inner('script[type="application/ld+json"]').first().text());
    expect(bc['@type']).toBe('BreadcrumbList');
    expect(bc.itemListElement.at(-1).item).toBe('https://www.college.test/library/CSA-SDI');
  });

  it('loads GA and GTM late with queued calls', async () => {
    const res = await request(app).get('/about');
    expect(res.text).toContain("gtag('config'");
    expect(res.text).toContain('G-TEST1234');
    expect(res.text).toContain('GTM-ABCD123');
    expect(res.text).not.toMatch(/<script[^>]+googletagmanager\.com\/gtag\/js/);
    const preview = await request(app).get(`/about?preview=tok123`);
    expect(preview.text).not.toContain('G-TEST1234');
  });

  it('has exactly one h1 per page and keeps heading styling hooks', async () => {
    const about = html(await request(app).get('/about'));
    expect(about('h1').length).toBe(1);
    expect(about('[role=heading][data-aicms-tag="1"]').text()).toContain('Second heading');
    const nohead = html(await request(app).get('/noheading'));
    expect(nohead('h1').length).toBe(1);
    expect(nohead('h1').text()).toContain('Admissions open');
  });

  it('marks noindex pages and keeps them out of sitemap.xml', async () => {
    expect(html(await request(app).get('/noindex'))('meta[name=robots]').attr('content')).toContain('noindex');
    const sm = await request(app).get('/sitemap.xml');
    expect(sm.status).toBe(200);
    expect(sm.text).toContain('<loc>https://www.college.test/about</loc>');
    expect(sm.text).toContain('<lastmod>');
    expect(sm.text).not.toContain('/noindex');
    expect(sm.text).not.toContain('notfound-page');
    expect(sm.text).not.toContain('/old<');
    expect(sm.text).toContain('/q&amp;a');
  });

  it('serves robots.txt at the root', async () => {
    const res = await request(app).get('/robots.txt');
    expect(res.text).toContain('Disallow: /api/');
    expect(res.text).toContain('Sitemap: https://www.college.test/sitemap.xml');
    env.SITE_URL_SET = false;
    try {
      expect((await request(app).get('/robots.txt')).text).toContain('Disallow: /\n');
    } finally {
      env.SITE_URL_SET = true;
    }
  });
});

describe('images, CSS and JS', () => {
  it('gives the hero a preload, srcset and high priority, and lazy-loads the rest', async () => {
    const res = await request(app).get('/');
    const $ = html(res);
    const hero = $('img').first();
    expect(hero.attr('fetchpriority')).toBe('high');
    expect(hero.attr('loading')).toBeUndefined();
    expect(hero.attr('srcset')).toContain('480w');
    expect(hero.attr('width')).toBe('2000');
    expect($('link[rel=preload][as=image]').attr('imagesrcset')).toContain('1024w');
    expect($('img').eq(1).attr('loading')).toBe('lazy');
    expect($('img').eq(1).attr('alt')).toBe('Library');
  });

  it('moves styles and scripts to hashed, immutable files', async () => {
    const $ = html(await request(app).get('/'));
    const css = $('link[rel=stylesheet]').attr('href');
    expect(css).toMatch(/\/_css\/site\.[0-9a-f]{12}\.css$/);
    const cssRes = await request(app).get(css);
    expect(cssRes.status).toBe(200);
    expect(cssRes.headers['cache-control']).toContain('immutable');
    expect(cssRes.text).toContain('aicms-sr-only');
    const js = $('script[src*="aicms-client"]').attr('src');
    const jsRes = await request(app).get(js);
    expect(jsRes.status).toBe(200);
    expect(jsRes.headers['cache-control']).toContain('immutable');
    expect($('script[src*="aicms-client"]').attr('defer')).toBeDefined();
    expect(html(await request(app).get('/'))('style').length).toBe(0);
  });
});

describe('caching and compression', () => {
  it('sends ETag, revalidates with 304 and compresses with brotli and gzip', async () => {
    const first = await request(app).get('/about');
    const etag = first.headers.etag;
    expect(etag).toBeTruthy();
    expect(first.headers['cache-control']).toBe('public, max-age=0, s-maxage=300, stale-while-revalidate=86400');
    expect((await request(app).get('/about').set('If-None-Match', etag)).status).toBe(304);

    const br = await fetchLocal('/about', { 'Accept-Encoding': 'br' });
    expect(br.headers.get('content-encoding')).toBe('br');
    expect(await br.text()).toContain('<h1');
    const gz = await request(app).get('/about').set('Accept-Encoding', 'gzip');
    expect(gz.headers['content-encoding']).toBe('gzip');
    expect(gz.headers.vary).toContain('Accept-Encoding');
  });

  it('compresses text files under /assets and the admin API stays no-store', async () => {
    fs.mkdirSync(path.join(storageDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(storageDir, 'assets', 'big.svg'), `<svg xmlns="http://www.w3.org/2000/svg">${'<g/>'.repeat(600)}</svg>`);
    const svgBr = await fetchLocal(`/assets/${site._id}/assets/big.svg`, { 'Accept-Encoding': 'br' });
    expect(svgBr.headers.get('content-encoding')).toBe('br');
    const svg = await fetchLocal(`/assets/${site._id}/assets/big.svg`, { 'Accept-Encoding': 'gzip' });
    expect(svg.headers.get('content-encoding')).toBe('gzip');
    expect((await request(app).get('/api/health')).headers['cache-control']).toBe('no-store');
  });

  it('only marks content-hashed assets immutable and blocks raw/ and screenshots/', async () => {
    fs.mkdirSync(path.join(storageDir, 'assets'), { recursive: true });
    fs.mkdirSync(path.join(storageDir, 'raw'), { recursive: true });
    fs.writeFileSync(path.join(storageDir, 'assets', 'logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
    fs.writeFileSync(path.join(storageDir, 'raw', 'home.html'), '<html></html>');
    fs.writeFileSync(path.join(storageDir, 'derived', 'hero-aaaaaaaa-480.webp'), 'x');
    const orig = await request(app).get(`/assets/${site._id}/assets/logo.svg`);
    expect(orig.headers['cache-control']).not.toContain('immutable');
    expect(orig.headers['content-security-policy']).toContain('sandbox');
    expect(orig.headers['x-content-type-options']).toBe('nosniff');
    expect((await request(app).get(`/assets/${site._id}/derived/hero-aaaaaaaa-480.webp`)).headers['cache-control']).toContain('immutable');
    expect((await request(app).get(`/assets/${site._id}/raw/home.html`)).status).toBe(404);
  });

  it('sets a CSP that does not break inline scripts', async () => {
    const csp = (await request(app).get('/about')).headers['content-security-policy'];
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'self'");
    expect(csp).not.toContain('script-src');
  });
});

describe('content safety', () => {
  it('escapes block text and drops script URLs', async () => {
    const res = await request(app).get('/xss');
    expect(res.text).not.toContain('<img src=x');
    expect(res.text).toContain('&lt;img');
    expect(res.text).not.toMatch(/href="java/i);
  });

  it('invalidates the page cache after invalidateSiteCache', async () => {
    const page = await Page.findOne({ siteId: site._id, path: '/noheading' });
    await request(app).get('/noheading');
    await Block.updateOne({ _id: page.blockIds[0] }, { template: '<section><h2>Changed heading</h2></section>' });
    invalidateSiteCache(site._id);
    expect((await request(app).get('/noheading')).text).toContain('Changed heading');
  });
});
