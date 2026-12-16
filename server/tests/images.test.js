import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import sharp from 'sharp';

let tmpRoot;
let variants;
let paths;
let detect;
let script;
let LocalStorageProvider;

async function makeJpeg(width, height, { quality = 95, orientation } = {}) {
  let img = sharp({
    create: { width, height, channels: 3, background: '#888', noise: { type: 'gaussian', mean: 128, sigma: 40 } }
  }).jpeg({ quality });
  if (orientation) img = img.withMetadata({ orientation });
  return img.toBuffer();
}

function makeAnimatedGif() {
  // hand-built 2-frame 1x1 GIF89a
  const frame = '21f904000a000000' + '2c0000000001000100000202440100';
  return Buffer.from(
    '47494638396101000100800000000000ffffff' + '21ff0b4e45545343415045322e300301000000' + frame + frame + '3b',
    'hex'
  );
}

const SITE = '665f1c2a9b1e8a0012345678';
const url = (name) => `/assets/${SITE}/assets/${name}`;
async function put(name, buf) {
  const full = path.join(tmpRoot, 'sites', SITE, 'assets', name);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, buf);
  return full;
}

beforeAll(async () => {
  tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'nktt-img-'));
  process.env.NKTT_STORAGE_ROOT = tmpRoot;
  variants = await import('../src/services/images/variants.js');
  paths = await import('../src/services/images/paths.js');
  detect = await import('../src/services/images/detect.js');
  script = await import('../scripts/optimize-images.js');
  ({ LocalStorageProvider } = await import('../src/services/storage/local.js'));
  variants.setLogger({ warn() {} });
});

afterAll(async () => {
  await fs.rm(tmpRoot, { recursive: true, force: true });
});

describe('planWidths', () => {
  it('lists widths up to the original and never upscales', () => {
    expect(variants.planWidths(4000)).toEqual([320, 480, 768, 1024, 1440, 1920]);
    expect(variants.planWidths(1000)).toEqual([320, 480, 768, 1000]);
    expect(variants.planWidths(1024)).toEqual([320, 480, 768, 1024]);
    expect(variants.planWidths(1000).every((w) => w <= 1000)).toBe(true);
  });
  it('skips the original width when it is close to a listed one', () => {
    expect(variants.planWidths(1050)).toEqual([320, 480, 768, 1024]);
  });
  it('handles tiny images', () => {
    expect(variants.planWidths(100)).toEqual([100]);
    expect(variants.planWidths(0)).toEqual([]);
  });
});

describe('ensureVariants and manifest', () => {
  it('returns an empty manifest when none exists', () => {
    expect(variants.getManifest('doesnotexist')).toEqual({ version: 1, images: {} });
  });

  it('generates webp variants, applies EXIF rotation and records the manifest', async () => {
    // stored 2400x1200 with orientation 6 => displayed 1200x2400
    await put('rot.jpg', await makeJpeg(2400, 1200, { orientation: 6 }));
    const entry = await variants.ensureVariants(SITE, url('rot.jpg'));
    expect(entry.width).toBe(1200);
    expect(entry.height).toBe(2400);
    expect(entry.variants.length).toBeGreaterThan(2);
    const widths = entry.variants.map((v) => v.w);
    expect(widths).toEqual([...widths].sort((a, b) => a - b));
    expect(Math.max(...widths)).toBeLessThanOrEqual(1200);
    for (const v of entry.variants) {
      expect(v.url).toMatch(new RegExp(`^/assets/${SITE}/derived/rot-[0-9a-f]{8}-\\d+\\.webp$`));
      const file = path.join(tmpRoot, 'sites', SITE, 'derived', path.basename(v.url));
      const meta = await sharp(file).metadata();
      expect(meta.format).toBe('webp');
      expect(meta.width).toBe(v.w);
      expect(meta.height).toBe(v.h);
      expect(v.h).toBeGreaterThan(v.w); // rotated, portrait
    }
    const m = variants.getManifest(SITE);
    expect(m.images[url('rot.jpg')].sourceHash).toMatch(/^[0-9a-f]{12}$/);
  });

  it('is idempotent and regenerates when content changes, removing stale variants', async () => {
    await put('chg.jpg', await makeJpeg(1600, 900));
    const a = await variants.ensureVariants(SITE, url('chg.jpg'));
    const again = await variants.ensureVariants(SITE, url('chg.jpg'));
    expect(again).toEqual(a);
    await put('chg.jpg', await makeJpeg(1600, 900, { quality: 90 }));
    const b = await variants.ensureVariants(SITE, url('chg.jpg'));
    expect(b.sourceHash).not.toBe(a.sourceHash);
    const names = await fs.readdir(path.join(tmpRoot, 'sites', SITE, 'derived'));
    for (const v of a.variants) expect(names).not.toContain(path.basename(v.url));
    for (const v of b.variants) expect(names).toContain(path.basename(v.url));
  });

  it('skips animated gifs, svg and corrupt files without throwing', async () => {
    const anim = makeAnimatedGif();
    await put('anim.gif', anim);
    await put('x.svg', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'));
    await put('bad.jpg', Buffer.from('not an image at all'));
    expect(await variants.ensureVariants(SITE, url('anim.gif'))).toBeNull();
    expect(await variants.ensureVariants(SITE, url('x.svg'))).toBeNull();
    expect(await variants.ensureVariants(SITE, url('bad.jpg'))).toBeNull();
    expect(variants.getManifest(SITE).images[url('bad.jpg')]).toBeUndefined();
  });

  it('refuses path traversal in the public url', async () => {
    expect(await variants.ensureVariants(SITE, `/assets/${SITE}/assets/../../../etc/passwd`)).toBeNull();
    expect(paths.originalPathFromUrl(SITE, `/assets/${SITE}/assets/%2e%2e/x.jpg`)).toBeNull();
  });

  it('rejects images above the pixel limit', async () => {
    const big = await sharp({ create: { width: 12000, height: 9000, channels: 3, background: '#fff' } })
      .png({ compressionLevel: 9 })
      .toBuffer();
    await put('bomb.png', big);
    expect(await variants.ensureVariants(SITE, url('bomb.png'))).toBeNull();
  });

  it('does not lose entries under parallel updates', async () => {
    const names = [];
    for (let i = 0; i < 6; i += 1) {
      await put(`par${i}.jpg`, await makeJpeg(700 + i, 400));
      names.push(`par${i}.jpg`);
    }
    await Promise.all(names.map((n) => variants.ensureVariants(SITE, url(n))));
    const m = variants.getManifest(SITE);
    for (const n of names) expect(m.images[url(n)]).toBeTruthy();
    const raw = JSON.parse(await fs.readFile(paths.manifestPathOf(SITE), 'utf8'));
    for (const n of names) expect(raw.images[url(n)]).toBeTruthy();
  });

  it('removeVariants drops the entry and files', async () => {
    const e = await variants.ensureVariants(SITE, url('par0.jpg'));
    expect(await variants.removeVariants(SITE, url('par0.jpg'))).toBe(true);
    expect(variants.getManifest(SITE).images[url('par0.jpg')]).toBeUndefined();
    const names = await fs.readdir(path.join(tmpRoot, 'sites', SITE, 'derived'));
    for (const v of e.variants) expect(names).not.toContain(path.basename(v.url));
  });
});

describe('optimize-images script', () => {
  it('parses arguments', () => {
    expect(script.parseArgs(['--dry-run', '--prune', '--site-id', 'abc'])).toMatchObject({
      dryRun: true, prune: true, siteId: 'abc', domain: 'www.nktt.edu.in'
    });
    expect(() => script.parseArgs(['--nope'])).toThrow();
  });

  it('is idempotent, handles nested files, and --prune removes only unreferenced derived files', async () => {
    const site = '665f1c2a9b1e8a00aaaaaaaa';
    const dir = path.join(tmpRoot, 'sites', site, 'assets');
    await fs.mkdir(path.join(dir, 'sub'), { recursive: true });
    await fs.writeFile(path.join(dir, 'one.jpg'), await makeJpeg(1500, 1000));
    await fs.writeFile(path.join(dir, 'sub', 'two.jpg'), await makeJpeg(900, 600));
    await fs.writeFile(path.join(dir, 'doc.pdf'), '%PDF-1.4');
    const lines = [];
    const out = (l) => lines.push(l);

    const dry = await script.optimizeSite(site, { dryRun: true, out });
    expect(dry.files).toBe(2);
    await expect(fs.stat(path.join(tmpRoot, 'sites', site, 'derived'))).rejects.toBeTruthy();

    const first = await script.optimizeSite(site, { out });
    expect(first.generated).toBe(2);
    expect(first.variantsTotal).toBeLessThan(first.originalTotal);
    const second = await script.optimizeSite(site, { out });
    expect(second.generated).toBe(0);
    expect(second.unchanged).toBe(2);
    expect(lines.join('\n')).toContain('10 biggest originals');

    const derived = path.join(tmpRoot, 'sites', site, 'derived');
    await fs.writeFile(path.join(derived, 'orphan-deadbeef-480.webp'), 'x');
    await fs.writeFile(path.join(tmpRoot, 'sites', site, 'assets', 'keep.txt'), 'x');
    const before = (await fs.readdir(derived)).length;
    await script.optimizeSite(site, { prune: true, dryRun: true, out });
    expect((await fs.readdir(derived)).length).toBe(before);
    const pruned = await script.optimizeSite(site, { prune: true, out });
    expect(pruned.pruned).toBe(1);
    expect(await fs.readdir(derived)).not.toContain('orphan-deadbeef-480.webp');
    expect(await fs.readdir(derived)).toContain('manifest.json');
    await fs.stat(path.join(tmpRoot, 'sites', site, 'assets', 'keep.txt'));

    // content reload: the original changes -> regenerated
    await fs.writeFile(path.join(dir, 'one.jpg'), await makeJpeg(1500, 1000, { quality: 80 }));
    const third = await script.optimizeSite(site, { out });
    expect(third.generated).toBe(1);
    expect(third.unchanged).toBe(1);
  });
});

describe('content detection', () => {
  it('detects by content, not by name', async () => {
    const png = await sharp({ create: { width: 10, height: 10, channels: 3, background: '#0f0' } }).png().toBuffer();
    expect((await detect.detectFileType(png)).kind).toBe('png');
    expect((await detect.detectFileType(Buffer.from('%PDF-1.7\n....'))).kind).toBe('pdf');
    expect((await detect.detectFileType(Buffer.from('<?xml version="1.0"?><svg xmlns="x"></svg>'))).kind).toBe('svg');
    expect(await detect.detectFileType(Buffer.from('MZ\x90\x00 executable bytes here'))).toBeNull();
    expect(await detect.detectFileType(Buffer.from('<html><script>alert(1)</script></html>'))).toBeNull();
  });
  it('flags unsafe svg', () => {
    const bad = [
      '<svg><script>alert(1)</script></svg>',
      '<svg onload="x()"></svg>',
      '<svg><foreignObject/></svg>',
      '<svg><image href="https://evil.example/a.png"/></svg>',
      '<svg><a href="&#106;avascript:alert(1)"><rect/></a></svg>',
      '<svg><style>@import url(x.css);</style></svg>'
    ];
    for (const b of bad) expect(detect.svgProblem(Buffer.from(b))).toBeTruthy();
    expect(detect.svgProblem(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><use href="#a"/><rect id="a"/></svg>'))).toBeNull();
  });
});

describe('LocalStorageProvider', () => {
  it('rejects the sibling directory and traversal, writes atomically', async () => {
    const s = new LocalStorageProvider();
    const id = 'site1';
    expect(() => s.resolvePath(id, '../site1x/a.txt')).toThrow('Invalid storage path');
    expect(() => s.resolvePath(id, '../../etc/passwd')).toThrow('Invalid storage path');
    expect(() => s.resolvePath(id, '.')).toThrow('Invalid storage path');
    const full = await s.saveFile(id, 'assets/a.txt', Buffer.from('hello'));
    expect((await fs.readFile(full)).toString()).toBe('hello');
    await s.saveFile(id, 'assets/a.txt', Buffer.from('world'));
    expect((await s.readFile(id, 'assets/a.txt')).toString()).toBe('world');
    const names = await fs.readdir(path.dirname(full));
    expect(names.filter((n) => n.endsWith('.tmp'))).toEqual([]);
    await s.deleteFile(id, 'assets/a.txt');
    expect(await s.exists(id, 'assets/a.txt')).toBe(false);
  });
});
