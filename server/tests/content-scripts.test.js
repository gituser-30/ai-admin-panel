import { describe, it, expect } from 'vitest';
import { isLocalMongoUri, sniff, checkType, dbNameOf } from '../scripts/content/lib.js';
import { collectDocUrls } from '../scripts/content/repair-files.js';
import { rankOf, isSuspect } from '../scripts/content/clean-theme-assets.js';
import { normalizePath, dupKey, isBlankTitle, internalPath, patternOf, extractLinks } from '../scripts/content/fix-pages.js';
import { titleCaseName, findName, findPhone, findEmail, findFounding, findSameAs, findAddress } from '../scripts/content/apply-site-settings.js';
import { MAP, HOME_COPY_PATHS } from '../scripts/content/redirects.js';

describe('content scripts: safety', () => {
  it('accepts only local mongo uris', () => {
    expect(isLocalMongoUri('mongodb://127.0.0.1:27017/nktt_dev')).toBe(true);
    expect(isLocalMongoUri('mongodb://localhost/x')).toBe(true);
    expect(isLocalMongoUri('mongodb://u:p@db.example.com:27017/x')).toBe(false);
    expect(isLocalMongoUri('mongodb+srv://localhost.example.net/x')).toBe(false);
    expect(isLocalMongoUri('mongodb://localhost,evil.com/x')).toBe(false);
    expect(dbNameOf('mongodb://127.0.0.1:27017/nktt_dev?x=1')).toBe('nktt_dev');
  });
  it('rejects html served in place of a file', () => {
    const html = Buffer.from('<!DOCTYPE html><html><body>Not found</body></html>');
    expect(checkType('.pdf', sniff(html), 'text/html', html.length)).toMatch(/HTML/);
    expect(checkType('.png', sniff(html), 'text/html', html.length)).toMatch(/HTML/);
    const pdf = Buffer.from('%PDF-1.4 ...');
    expect(checkType('.pdf', sniff(pdf), 'application/pdf', pdf.length)).toBe('');
    expect(checkType('.pdf', 'other', '', 0)).toMatch(/empty/);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(checkType('.jpg', sniff(png), 'image/png', 12)).toBe('');
  });
  it('collects only live-site document urls', () => {
    const urls = collectDocUrls([
      'https://www.nktt.edu.in/uploads/a b.pdf',
      '<a href="https://www.nktt.edu.in/x/y.docx?v=1">d</a>',
      'https://nktt-media.s3.ap-south-1.amazonaws.com/z.pdf',
      'https://www.nktt.edu.in/about-college'
    ]);
    expect(urls.sort()).toEqual(['https://www.nktt.edu.in/uploads/a%20b.pdf', 'https://www.nktt.edu.in/x/y.docx'].sort());
  });
});

describe('content scripts: theme assets', () => {
  it('orders css like the live home page', () => {
    const css = [
      'https://cdn.jsdelivr.net/npm/pe7-icon@1.0.4/dist/dist/pe-icon-7-stroke.min.css',
      'https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css',
      'https://www.nktt.edu.in/common/assets/css/style.css',
      'https://fonts.googleapis.com/css2?family=Alata',
      'https://www.nktt.edu.in/common/assets/css/lightbox.min.css'
    ];
    const sorted = [...css].sort((a, b) => rankOf('css', a) - rankOf('css', b));
    expect(sorted[0]).toMatch(/style\.css/);
    expect(sorted[1]).toMatch(/lightbox/);
    expect(sorted[2]).toMatch(/googleapis/);
    expect(sorted[3]).toMatch(/bootstrap@5\.3\.3/);
    expect(sorted[4]).toMatch(/pe-icon/);
    expect(rankOf('js', 'https://code.jquery.com/jquery-3.6.0.min.js')).toBeLessThan(rankOf('js', 'https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/js/bootstrap.min.js'));
  });
  it('flags admin css and the second bootstrap as suspect only', () => {
    expect(isSuspect({ originalUrl: 'https://www.nktt.edu.in/admin/assets/css/style.css', type: 'css' })).toBe(true);
    expect(isSuspect({ originalUrl: 'https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/css/bootstrap.min.css', type: 'css' })).toBe(true);
    expect(isSuspect({ originalUrl: 'https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css', type: 'css' })).toBe(false);
  });
});

describe('content scripts: pages', () => {
  it('normalises paths and keeps base64 ids case-sensitive', () => {
    expect(normalizePath('/About-College/')).toBe('/About-College');
    expect(dupKey('/About-College/')).toBe(dupKey('/about-college'));
    expect(dupKey('/faculty/profile/Mw==')).not.toBe(dupKey('/faculty/profile/MW=='));
  });
  it('spots blank titles', () => {
    expect(isBlankTitle('', '/x')).toBe(true);
    expect(isBlankTitle('https://www.nktt.edu.in/student-registration', '/student-registration')).toBe(true);
    expect(isBlankTitle('Contact Us', '/contact-us')).toBe(false);
  });
  it('judges internal links', () => {
    expect(internalPath('https://www.nktt.edu.in/library?x=1#a')).toBe('/library');
    expect(internalPath('https://example.com/x')).toBeNull();
    expect(internalPath('mailto:a@b.c')).toBeNull();
    expect(internalPath('#top')).toBeNull();
    expect(extractLinks(['<a href="/a">x</a> <a href=\'https://www.nktt.edu.in/b\'>y</a>']).sort()).toEqual(['/a', 'https://www.nktt.edu.in/b']);
    expect(patternOf('/notice/eyJpdiI6Imlwb1RjQnBtL0pGSG9OZ05IWnZWWmc9PSIs/view')).toBe('/notice/:id/...');
  });
});

describe('content scripts: settings and redirects', () => {
  it('reads organisation facts from site text only', () => {
    expect(titleCaseName("SHETH N.K.T.T. COLLEGE OF COMMERCE & SHETH J.T.T. COLLEGE OF ARTS (AUTONOMOUS)")).toBe('Sheth N.K.T.T. College of Commerce & Sheth J.T.T. College of Arts (Autonomous)');
    expect(findName(['x', "SHETH N.K.T.T COLLEGE OF COMMERCE & SHETH J.T.T COLLEGE OF\n ARTS (AUTONOMOUS)"])).toBe('Sheth N.K.T.T. College of Commerce & Sheth J.T.T. College of Arts (Autonomous)');
    expect(findPhone(['DEGREE COLLEGE (022-25431119)'])).toBe('+91-22-25431119');
    expect(findEmail(['mailto: Admin@nktt.edu.in'])).toBe('admin@nktt.edu.in');
    expect(findFounding(['College of Commerce, established in August 1990, was'])).toBe('1990-08');
    expect(findFounding(['nothing here'])).toBe('');
    expect(findAddress(['Ganpat Jairam Kharkar Alley Marg, Behind Collector Office, Kharkar Alley,\n\n Thane West, Thane, Maharashtra 400601'])).toMatch(/400601$/);
    expect(findSameAs(['https://www.facebook.com/profile.php?id=1&mibextid=x', 'https://www.instagram.com/invites/contact/?i=1'])).toEqual(['https://www.facebook.com/profile.php?id=1']);
  });
  it('redirect map is well formed and never points home', () => {
    for (const [from, [to]] of Object.entries(MAP)) {
      expect(from.startsWith('/')).toBe(true);
      expect(to.startsWith('/') && to !== '/').toBe(true);
      expect(to).not.toBe(from);
    }
    for (const p of HOME_COPY_PATHS) expect(MAP[p]).toBeTruthy();
    expect(Object.keys(MAP).filter((k) => /\/research\//.test(k))).toHaveLength(14);
  });
});

describe('localize-images', () => {
  it('replaces only known picture addresses, anywhere in the content', async () => {
    const { replaceUrls } = await import('../scripts/content/localize-images.js');
    const map = { 'https://a.example/x 1.jpg': 'no', 'https://a.example/b.jpg': '/assets/s/b.jpg' };
    const [out, n] = replaceUrls({ t: '<div style="background:url(https://a.example/b.jpg)">', l: [{ url: 'https://a.example/b.jpg' }], d: 'https://a.example/c.jpg', p: 'https://a.example/b.pdf', k: 3 }, map);
    expect(n).toBe(2);
    expect(out).toEqual({ t: '<div style="background:url(/assets/s/b.jpg)">', l: [{ url: '/assets/s/b.jpg' }], d: 'https://a.example/c.jpg', p: 'https://a.example/b.pdf', k: 3 });
  });
});
