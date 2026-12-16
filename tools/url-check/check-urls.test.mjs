import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { runCheck, formatSummary } from './check-urls.mjs';

const execFileAsync = promisify(execFile);
const SCRIPT_PATH = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  'check-urls.mjs',
);

function buildHtml({
  lang = 'en',
  title = 'Default Title',
  description = 'This is a valid meta description that is comfortably between fifty and one hundred seventy characters long.',
  canonical = 'http://localhost/good',
  h1 = 'Main Heading',
  robots = 'index, follow',
  imgAlt = 'Campus photo',
  jsonLd = '{"@context":"https://schema.org","@type":"WebPage"}',
  links = [],
} = {}) {
  const linkTags = links.map((l) => `<a href="${l.href}">${l.text}</a>`).join('\n');
  const altAttr = imgAlt === null ? '' : ` alt="${imgAlt}"`;
  const langAttr = lang ? ` lang="${lang}"` : '';
  const canonicalTag = canonical ? `<link rel="canonical" href="${canonical}">` : '';
  const descTag = description !== null ? `<meta name="description" content="${description}">` : '';
  const robotsTag = robots ? `<meta name="robots" content="${robots}">` : '';
  const jsonLdTag = jsonLd !== null ? `<script type="application/ld+json">${jsonLd}</script>` : '';
  const h1Tag = h1 !== null ? `<h1>${h1}</h1>` : '';

  return `<!doctype html>
<html${langAttr}>
<head>
  <meta charset="utf-8">
  <title>${title}</title>
  ${descTag}
  ${canonicalTag}
  ${robotsTag}
  ${jsonLdTag}
</head>
<body>
  ${h1Tag}
  <img src="/logo.png"${altAttr}>
  ${linkTags}
</body>
</html>`;
}

describe('check-urls', () => {
  let server;
  let baseUrl;
  let tmpDir;

  before(async () => {
    tmpDir = await mkdtemp(path.join(os.tmpdir(), 'nktt-url-check-'));

    server = http.createServer((req, res) => {
      const reqUrl = new URL(req.url, 'http://localhost');
      const p = reqUrl.pathname;

      if (p === '/good') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(
          buildHtml({
            title: 'Good Page',
            description: 'A perfectly valid page description whose length is well within the fifty to one hundred seventy limit.',
            canonical: `${baseUrl}/good`,
            h1: 'Welcome to NKTT',
            links: [
              { href: '/head-only-get', text: 'Head fallback' },
              { href: '/broken-link-target', text: 'Broken link' },
            ],
          }),
        );
        return;
      }

      if (p === '/head-only-get') {
        if (req.method === 'HEAD') {
          res.writeHead(405);
          res.end();
          return;
        }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(
          buildHtml({
            title: 'GET Fallback Page',
            description: 'A page that rejects HEAD with 405 and responds 200 to GET requests cleanly.',
            canonical: `${baseUrl}/head-only-get`,
            h1: 'GET Fallback',
          }),
        );
        return;
      }

      if (p === '/dup-1') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(
          buildHtml({
            title: 'Shared Duplicate Title',
            description: 'Unique description number one that satisfies the fifty to one hundred seventy character length.',
            canonical: `${baseUrl}/dup-1`,
            h1: 'Duplicate 1',
          }),
        );
        return;
      }

      if (p === '/dup-2') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(
          buildHtml({
            title: 'Shared Duplicate Title',
            description: 'Unique description number two that satisfies the fifty to one hundred seventy character length.',
            canonical: `${baseUrl}/dup-2`,
            h1: 'Duplicate 2',
          }),
        );
        return;
      }

      if (p === '/seo-bad') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(
          buildHtml({
            lang: '',
            title: 'Bad SEO Page',
            description: 'Too short',
            canonical: '/relative-canonical',
            h1: '',
            robots: 'noindex, nofollow',
            imgAlt: null,
            jsonLd: '{bad-json',
            links: [{ href: 'javascript:void(0)', text: 'Bad JS link' }],
          }),
        );
        return;
      }

      if (p === '/redir-301') {
        res.writeHead(301, { Location: '/good' });
        res.end();
        return;
      }

      if (p === '/redir-308') {
        res.writeHead(308, { Location: '/good' });
        res.end();
        return;
      }

      if (p === '/redir-302') {
        res.writeHead(302, { Location: '/good' });
        res.end();
        return;
      }

      if (p === '/redir-external') {
        res.writeHead(301, { Location: 'https://example.org/other' });
        res.end();
        return;
      }

      if (p === '/loop-a') {
        res.writeHead(301, { Location: '/loop-b' });
        res.end();
        return;
      }

      if (p === '/loop-b') {
        res.writeHead(301, { Location: '/loop-a' });
        res.end();
        return;
      }

      if (p.startsWith('/hop-')) {
        const n = Number.parseInt(p.slice(5), 10);
        if (n < 6) {
          res.writeHead(301, { Location: `/hop-${n + 1}` });
          res.end();
          return;
        }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(buildHtml({ title: 'Hop End', canonical: `${baseUrl}/hop-6` }));
        return;
      }

      if (p === '/robots.txt') {
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end(`User-agent: *\nAllow: /\nSitemap: ${baseUrl}/sitemap.xml\n`);
        return;
      }

      if (p === '/sitemap.xml') {
        res.writeHead(200, { 'Content-Type': 'application/xml' });
        res.end(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${baseUrl}/good</loc></url>
  <url><loc>${baseUrl}/dup-1</loc></url>
  <url><loc>${baseUrl}/dup-2</loc></url>
</urlset>`);
        return;
      }

      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<h1>Not Found</h1>');
    });

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await rm(tmpDir, { recursive: true, force: true });
  });

  it('refuses nktt.edu.in without --allow-live', async () => {
    const urlsFile = path.join(tmpDir, 'single.txt');
    await writeFile(urlsFile, '/\n', 'utf8');

    await assert.rejects(
      () => runCheck({ base: 'https://www.nktt.edu.in', urlsFile }),
      /Refusing to run against live host/,
    );
  });

  it('checks good, duplicate-title, redirect, loop, 404, internal links, robots, and sitemap', async () => {
    const urlsFile = path.join(tmpDir, 'mixed-urls.txt');
    await writeFile(
      urlsFile,
      [
        '/good',
        '/dup-1',
        '/dup-2',
        '/seo-bad',
        '/redir-301',
        '/redir-308',
        '/redir-302',
        '/redir-external',
        '/loop-a',
        '/hop-0',
        '/missing-404',
      ].join('\n') + '\n',
      'utf8',
    );

    const report = await runCheck({ base: baseUrl, urlsFile, concurrency: 3 });
    const byPath = new Map(report.results.map((r) => [r.path, r]));

    assert.equal(byPath.get('/good').pass, true);
    assert.deepEqual(byPath.get('/good').seoIssues, []);

    assert.equal(byPath.get('/dup-1').pass, true);
    assert.equal(byPath.get('/dup-2').pass, true);
    assert.ok(byPath.get('/dup-1').seoIssues.some((i) => i.includes('duplicate <title>')));
    assert.ok(byPath.get('/dup-2').seoIssues.some((i) => i.includes('duplicate <title>')));

    const seoBadIssues = byPath.get('/seo-bad').seoIssues;
    assert.ok(seoBadIssues.some((i) => i.includes('missing lang')));
    assert.ok(seoBadIssues.some((i) => i.includes('not in 50-170 chars')));
    assert.ok(seoBadIssues.some((i) => i.includes('not absolute')));
    assert.ok(seoBadIssues.some((i) => i.includes('<h1> has no text')));
    assert.ok(seoBadIssues.some((i) => i.includes('noindex')));
    assert.ok(seoBadIssues.some((i) => i.includes('missing alt')));
    assert.ok(seoBadIssues.some((i) => i.includes('invalid JSON-LD')));
    assert.ok(seoBadIssues.some((i) => i.includes('javascript:')));

    assert.equal(byPath.get('/redir-301').pass, true);
    assert.equal(byPath.get('/redir-301').chain.length, 2);
    assert.equal(byPath.get('/redir-308').pass, true);
    assert.equal(byPath.get('/redir-302').pass, false);
    assert.equal(byPath.get('/redir-external').pass, false);
    assert.match(byPath.get('/redir-external').reason, /another host/);
    assert.equal(byPath.get('/loop-a').pass, false);
    assert.match(byPath.get('/loop-a').reason, /loop/);
    assert.equal(byPath.get('/hop-0').pass, false);
    assert.match(byPath.get('/hop-0').reason, /too many redirects/);
    assert.equal(byPath.get('/missing-404').pass, false);
    assert.equal(byPath.get('/missing-404').status, 404);

    // HEAD->GET fallback succeeded for /head-only-get; /broken-link-target is reported broken
    assert.equal(report.brokenInternalLinks.length, 1);
    assert.ok(report.brokenInternalLinks[0].url.endsWith('/broken-link-target'));
    assert.equal(report.brokenInternalLinks[0].foundOn, '/good');

    // robots.txt OK; sitemap.xml warns because /seo-bad is direct 200 and not in sitemap
    assert.equal(report.robots.ok, true);
    assert.equal(report.sitemap.ok, false);
    assert.deepEqual(report.sitemap.missingPaths, ['/seo-bad']);

    assert.equal(report.exitCode, 1);
    assert.match(formatSummary(report), /FAIL/);
  });

  it('distinguishes normal vs --strict exit codes and writes --json output', async () => {
    const urlsFile = path.join(tmpDir, 'warn-only.txt');
    const jsonOut = path.join(tmpDir, 'report.json');
    await writeFile(urlsFile, '/dup-1\n/dup-2\n', 'utf8');

    // Normal mode: all old URLs return 200, SEO duplicate title is warning -> exit 0
    const normalRes = await execFileAsync('node', [
      SCRIPT_PATH,
      '--base',
      baseUrl,
      '--urls',
      urlsFile,
      '--json',
      jsonOut,
    ]);
    assert.match(normalRes.stdout, /Result: PASS/);
    const written = JSON.parse(await readFile(jsonOut, 'utf8'));
    assert.equal(written.summary.passed, 2);
    assert.equal(written.summary.seoWarningPages, 2);

    // Strict mode: SEO warning causes exit 1
    await assert.rejects(
      () =>
        execFileAsync('node', [
          SCRIPT_PATH,
          '--base',
          baseUrl,
          '--urls',
          urlsFile,
          '--strict',
        ]),
      (err) => err.code === 1 && /Result: FAIL \(strict\)/.test(err.stdout),
    );
  });
});
