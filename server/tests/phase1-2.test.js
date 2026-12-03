import { describe, it, expect } from 'vitest';
import { assertSafeUrl, isPrivateIP } from '../src/services/security/ssrfGuard.js';
import { sanitizeRichText } from '../src/services/security/sanitizeHtml.js';
import { normalizeUrl, isSameSite, urlToPagePath, pathToSlug } from '../src/services/clone/urlUtils.js';
import { templatizeBlock, renderTemplateRoundTrip } from '../src/services/clone/06-templatizer.js';

describe('Phase 1 & 2: Security, URLs, and Templatizer Round-Trip', () => {
  it('SSRF guard blocks private IPs and non-http protocols', async () => {
    expect(isPrivateIP('127.0.0.1')).toBe(true);
    expect(isPrivateIP('10.0.0.5')).toBe(true);
    expect(isPrivateIP('192.168.1.1')).toBe(true);
    expect(isPrivateIP('172.16.0.1')).toBe(true);
    expect(isPrivateIP('::1')).toBe(true);
    expect(isPrivateIP('8.8.8.8')).toBe(false);

    await expect(assertSafeUrl('http://127.0.0.1/admin')).rejects.toThrow();
    await expect(assertSafeUrl('http://10.0.0.1/')).rejects.toThrow();
    await expect(assertSafeUrl('file:///etc/passwd')).rejects.toThrow();
    await expect(assertSafeUrl('http://localhost:5000')).rejects.toThrow();
  });

  it('URL normalizer strips hashes and tracking parameters', () => {
    expect(normalizeUrl('https://example.com/about/?utm_source=fb#top')).toBe('https://example.com/about');
    expect(isSameSite('https://example.com/a', 'https://example.com/b')).toBe(true);
    expect(isSameSite('https://blog.example.com/a', 'https://example.com/b', true)).toBe(true);
    expect(isSameSite('https://evil.com/a', 'https://example.com/b')).toBe(false);
    expect(urlToPagePath('https://example.com/news/2026/')).toBe('/news/2026');
    expect(pathToSlug('/news/2026')).toBe('news-2026');
  });

  it('Rich text sanitizer removes XSS vectors', () => {
    const dirty = '<p>Hello <script>alert(1)</script><a href="javascript:alert(2)" onclick="steal()">Click</a></p>';
    const clean = sanitizeRichText(dirty);
    expect(clean).not.toContain('<script>');
    expect(clean).not.toContain('javascript:');
    expect(clean).not.toContain('onclick');
    expect(clean).toContain('<p>Hello ');
  });

  const fixtures = [
    '<section class="hero"><h1>Welcome to Acme</h1><p>We build great things.</p><a href="/contact" class="btn">Contact Us</a></section>',
    '<header class="site-header"><img src="/assets/logo.png" alt="Acme Logo"><nav><a href="/">Home</a><a href="/about">About</a></nav></header>',
    '<section class="cards"><div class="card"><img src="/a.jpg" alt="One"><h3>Card One</h3><p>First card text</p></div><div class="card"><img src="/b.jpg" alt="Two"><h3>Card Two</h3><p>Second card text</p></div></section>',
    '<footer class="footer"><p>Copyright 2026 Acme Inc.</p><a href="/privacy">Privacy Policy</a></footer>'
  ];

  fixtures.forEach((html, idx) => {
    it(`Templatizer round-trip preserves exact HTML on fixture #${idx + 1}`, () => {
      const { template, schema, content } = templatizeBlock(html, `Fixture ${idx + 1}`);
      expect(schema.length).toBeGreaterThan(0);
      const rendered = renderTemplateRoundTrip(template, content);
      expect(rendered).toBe(html);
    });
  });
});
