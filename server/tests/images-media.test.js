import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import cookieParser from 'cookie-parser';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import sharp from 'sharp';

const TEST_MONGO_URI = 'mongodb://127.0.0.1:27017/aicms_images_test';

let tmpRoot;
let app;
let token;
let editorToken;
let site;
let otherSite;
let Media;
let Block;
let variants;

const jpeg = (w, h, opts = {}) =>
  sharp({ create: { width: w, height: h, channels: 3, background: '#888', noise: { type: 'gaussian', mean: 128, sigma: 40 } } })
    .jpeg({ quality: 95 })
    .withMetadata(opts.orientation ? { orientation: opts.orientation } : {})
    .toBuffer();
const png = (w, h) => sharp({ create: { width: w, height: h, channels: 3, background: '#0a0' } }).png().toBuffer();

beforeAll(async () => {
  tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'nktt-media-'));
  process.env.NKTT_STORAGE_ROOT = tmpRoot;
  const { env } = await import('../src/config/env.js');
  const { errorHandler } = await import('../src/middleware/error.js');
  const mediaRoutes = (await import('../src/routes/media.js')).default;
  ({ Media } = await import('../src/models/Media.js'));
  ({ Block } = await import('../src/models/Block.js'));
  variants = await import('../src/services/images/variants.js');
  variants.setLogger({ warn() {} });
  const { User } = await import('../src/models/User.js');
  const { Site } = await import('../src/models/Site.js');

  await mongoose.connect(TEST_MONGO_URI);
  await mongoose.connection.dropDatabase();

  const admin = await User.create({
    name: 'Super', email: 'super-img@test.local', passwordHash: 'x', role: 'superadmin', active: true
  });
  site = await Site.create({ name: 'Img', domain: 'img.test.local', ownerId: admin._id, previewToken: 'p1' });
  otherSite = await Site.create({ name: 'Img2', domain: 'img2.test.local', ownerId: admin._id, previewToken: 'p2' });
  const editor = await User.create({
    name: 'Ed', email: 'ed-img@test.local', passwordHash: 'x', role: 'editor', siteIds: [site._id], active: true
  });
  token = jwt.sign({ sub: String(admin._id) }, env.JWT_SECRET);
  editorToken = jwt.sign({ sub: String(editor._id) }, env.JWT_SECRET);

  app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api', mediaRoutes);
  app.use(errorHandler);
});

afterAll(async () => {
  await mongoose.connection.dropDatabase().catch(() => {});
  await mongoose.disconnect();
  await fs.rm(tmpRoot, { recursive: true, force: true });
});

const auth = (r, t = token) => r.set('Authorization', `Bearer ${t}`);
const upload = (buf, filename, mime, fields = {}, t = token) => {
  let r = auth(request(app).post(`/api/sites/${site._id}/media`), t).attach('file', buf, { filename, contentType: mime });
  for (const [k, v] of Object.entries(fields)) r = r.field(k, v);
  return r;
};
const siteFile = (...p) => path.join(tmpRoot, 'sites', String(site._id), ...p);

describe('media uploads', () => {
  it('detects the real type, stores variants and returns dimensions', async () => {
    // a JPEG labelled as png with a .png name: content wins
    const res = await upload(await jpeg(2000, 1000), 'photo.png', 'image/png', { alt: ' A photo ' });
    expect(res.status).toBe(201);
    expect(res.body.media.filename).toMatch(/\.jpg$/);
    expect(res.body.media.mimeType).toBe('image/jpeg');
    expect(res.body.media.width).toBe(2000);
    expect(res.body.media.height).toBe(1000);
    expect(res.body.media.alt).toBe('A photo');
    const entry = variants.getManifest(String(site._id)).images[res.body.media.url];
    expect(entry.variants.length).toBeGreaterThan(2);
    for (const v of entry.variants) await fs.stat(siteFile('derived', path.basename(v.url)));
  });

  it('rejects files that are not what they claim', async () => {
    const res = await upload(Buffer.from('MZ not really an image, just bytes'), 'evil.jpg', 'image/jpeg');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_FILE_TYPE');
  });

  it('accepts a PDF by its %PDF- signature regardless of mimetype', async () => {
    const res = await upload(Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\n'), 'a.bin', 'application/octet-stream');
    expect(res.status).toBe(201);
    expect(res.body.media.filename).toMatch(/\.pdf$/);
  });

  it('refuses unsafe SVG and accepts a clean one', async () => {
    const bad = await upload(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), 'a.svg', 'image/svg+xml');
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('UNSAFE_SVG');
    const ok = await upload(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><rect width="4" height="4"/></svg>'), 'a.svg', 'image/svg+xml');
    expect(ok.status).toBe(201);
    expect(ok.body.media.mimeType).toBe('image/svg+xml');
  });

  it('returns a friendly 413 for oversize files', async () => {
    const big = Buffer.alloc(15 * 1024 * 1024 + 1024, 1);
    const res = await upload(big, 'big.jpg', 'image/jpeg');
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('FILE_TOO_LARGE');
    expect(res.body.error.message).toMatch(/15 MB/);
  });

  it('validates alt, ids and department id', async () => {
    const img = await png(50, 50);
    expect((await upload(img, 'a.png', 'image/png', { alt: 'x'.repeat(301) })).status).toBe(400);
    const badSite = await auth(request(app).post('/api/sites/not-an-id/media')).attach('file', img, 'a.png');
    expect(badSite.status).toBe(400);
    expect((await upload(img, 'a.png', 'image/png', { departmentId: 'zzz' })).status).toBe(400);
    expect((await auth(request(app).patch('/api/media/zzz')).send({ alt: 'x' })).status).toBe(400);
    const m = (await upload(img, 'a.png', 'image/png')).body.media;
    expect((await auth(request(app).patch(`/api/media/${m._id}`)).send({ alt: { $ne: 1 } })).status).toBe(400);
    const ok = await auth(request(app).patch(`/api/media/${m._id}`)).send({ alt: 'fine' });
    expect(ok.status).toBe(200);
    expect(ok.body.media.alt).toBe('fine');
  });

  it('blocks an editor with no access to a site', async () => {
    const res = await auth(request(app).post(`/api/sites/${otherSite._id}/media`), editorToken).attach('file', await png(10, 10), 'a.png');
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
  });
});

describe('replace', () => {
  it('replaces same-type content, updates dimensions and rebuilds variants', async () => {
    const created = (await upload(await jpeg(1600, 800), 'a.jpg', 'image/jpeg')).body.media;
    const before = variants.getManifest(String(site._id)).images[created.url];
    const res = await auth(request(app).post(`/api/media/${created._id}/replace`))
      .attach('file', await jpeg(1200, 1200), { filename: 'new.jpeg', contentType: 'image/jpeg' });
    expect(res.status).toBe(200);
    expect(res.body.media.width).toBe(1200);
    expect(res.body.media.filename).toBe(created.filename);
    const after = variants.getManifest(String(site._id)).images[created.url];
    expect(after.sourceHash).not.toBe(before.sourceHash);
    expect(after.width).toBe(1200);
  });

  it('refuses a different file type with a clear message', async () => {
    const created = (await upload(await jpeg(400, 300), 'a.jpg', 'image/jpeg')).body.media;
    const res = await auth(request(app).post(`/api/media/${created._id}/replace`))
      .attach('file', await png(40, 40), { filename: 'x.jpg', contentType: 'image/jpeg' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('REPLACE_TYPE_MISMATCH');
  });
});

describe('delete', () => {
  it('removes the file and its variants when unused', async () => {
    const m = (await upload(await jpeg(1500, 900), 'del.jpg', 'image/jpeg')).body.media;
    const entry = variants.getManifest(String(site._id)).images[m.url];
    const res = await auth(request(app).delete(`/api/media/${m._id}`));
    expect(res.status).toBe(200);
    expect(res.body.fileKept).toBe(false);
    await expect(fs.stat(siteFile('assets', m.filename))).rejects.toBeTruthy();
    for (const v of entry.variants) await expect(fs.stat(siteFile('derived', path.basename(v.url)))).rejects.toBeTruthy();
    expect(variants.getManifest(String(site._id)).images[m.url]).toBeUndefined();
  });

  it('keeps the file when a block still uses it', async () => {
    const m = (await upload(await jpeg(800, 500), 'used.jpg', 'image/jpeg')).body.media;
    await Block.create({
      siteId: site._id, type: 'hero', name: 'B', template: '<img src="{{img}}">', content: { img: m.url }
    });
    const res = await auth(request(app).delete(`/api/media/${m._id}`));
    expect(res.status).toBe(200);
    expect(res.body.fileKept).toBe(true);
    await fs.stat(siteFile('assets', m.filename));
    expect(await Media.findById(m._id)).toBeNull();
  });

  it('keeps the file when another media record shares it', async () => {
    const m = (await upload(await jpeg(800, 500), 'dup.jpg', 'image/jpeg')).body.media;
    await Media.create({ siteId: site._id, filename: m.filename, url: m.url, mimeType: 'image/jpeg' });
    const res = await auth(request(app).delete(`/api/media/${m._id}`));
    expect(res.body.fileKept).toBe(true);
    await fs.stat(siteFile('assets', m.filename));
  });
});
