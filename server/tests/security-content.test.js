import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { sanitizeContent, safeUrl, sanitizeInlineText } from '../src/services/security/sanitizeContent.js';
import { applyDomAction } from '../src/services/editor/domOperations.js';
import { templatizeBlock } from '../src/services/clone/06-templatizer.js';
import { Block } from '../src/models/Block.js';
import { Page } from '../src/models/Page.js';
import { FormDef } from '../src/models/FormDef.js';
import { Collection } from '../src/models/Collection.js';
import { CollectionItem } from '../src/models/CollectionItem.js';
import { Menu } from '../src/models/Menu.js';
import { Version } from '../src/models/Version.js';
import { makeApp, connectTestDb, disconnectTestDb, makeUser, bearer, makeSiteAndDept } from './helpers/security-app.js';

const XSS = '<img src=x onerror=alert(1)><script>alert(2)</script>';

describe('sanitizeContent (unit)', () => {
  it('keeps entities, raw ampersands and inline formatting unchanged', () => {
    const schema = [
      { key: 't', type: 'text' },
      { key: 'r', type: 'richtext' }
    ];
    const content = {
      t: 'Arts &amp; Commerce<br>second line<strong>bold</strong> A & B',
      r: '<p>Fish &amp; chips<br>again</p>'
    };
    expect(sanitizeContent(schema, content)).toEqual(content);
  });

  it('strips script and handlers from text fields', () => {
    const out = sanitizeContent([{ key: 't', type: 'text' }], { t: `hello ${XSS}` });
    expect(out.t).not.toMatch(/<script|onerror|<img/i);
    expect(out.t).toContain('hello');
  });

  it('blocks script-capable URLs in link and image fields, however they are disguised', () => {
    const schema = [
      { key: 'l', type: 'link' },
      { key: 'i', type: 'image' }
    ];
    const out = sanitizeContent(schema, {
      l: { url: 'java\tscript:alert(1)', label: 'x' },
      i: { url: 'data:text/html;base64,AAAA', alt: 'a" onerror="x' }
    });
    expect(out.l.url).toBe('#');
    expect(out.i.url).toBe('#');
    expect(out.i.alt).not.toContain('"');
    expect(safeUrl('\u0001javascript:alert(1)')).toBe('#');
    expect(safeUrl('javascript&colon;alert(1)')).toBe('#');
    expect(safeUrl('/about')).toBe('/about');
    expect(safeUrl('https://nktt.edu.in/a?b=1')).toBe('https://nktt.edu.in/a?b=1');
    expect(safeUrl('mailto:a@b.in')).toBe('mailto:a@b.in');
  });

  it('cleans repeater rows and unknown keys', () => {
    const out = sanitizeContent(
      [{ key: 'rows', type: 'repeater', fields: [{ key: 'u', type: 'link' }] }],
      { rows: [{ u: { url: 'javascript:1', label: 'k' } }], extra: `x${XSS}`, $bad: 1 }
    );
    expect(out.rows[0].u.url).toBe('#');
    expect(out.extra).not.toMatch(/script|onerror/i);
    expect(out.$bad).toBeUndefined();
  });

  it('inline text helper never lets a stray "<" through as markup', () => {
    expect(sanitizeInlineText('Hello <img src=x onerror=alert(1)')).not.toMatch(/<img/i);
    expect(sanitizeInlineText('plain & simple, no markup')).toBe('plain & simple, no markup');
    expect(safeUrl('javascript:;')).toBe('javascript:;');
    expect(safeUrl('javascript:alert(1)')).toBe('#');
  });
});

const REAL_DB = 'mongodb://127.0.0.1:27017/nktt_dev';

describe('sanitizeContent on real blocks from nktt_dev (read only)', () => {
  it('does not change any existing block content', async () => {
    const conn = await mongoose.createConnection(REAL_DB, { serverSelectionTimeoutMS: 3000 }).asPromise().catch(() => null);
    if (!conn) return; // local database not available: nothing to compare
    try {
      const blocks = await conn.db.collection('blocks').find({}, { projection: { schema: 1, content: 1 } }).toArray();
      if (blocks.length === 0) return;
      let changed = 0;
      for (const b of blocks) {
        const out = sanitizeContent(b.schema || [], b.content || {});
        if (JSON.stringify(out) !== JSON.stringify(b.content || {})) changed += 1;
      }
      expect(changed).toBe(0);
    } finally {
      await conn.close();
    }
  }, 60000);
});

describe('sanitizing on every write path (API)', () => {
  const app = makeApp();
  let site, deptA, deptB, editor, otherDeptEditor, viewer, pageA, pageB, block;

  beforeAll(async () => {
    await connectTestDb('nktt_security_content_test');
    ({ site, deptA, deptB } = await makeSiteAndDept());
    ({ user: editor } = await makeUser({ role: 'department_editor', siteIds: [site._id], departmentIds: [deptA._id] }));
    ({ user: otherDeptEditor } = await makeUser({ role: 'department_editor', siteIds: [site._id], departmentIds: [deptB._id] }));
    ({ user: viewer } = await makeUser({ role: 'viewer', siteIds: [site._id], departmentIds: [deptA._id] }));
    const tpl = templatizeBlock('<section><h1>Welcome</h1><a href="/x">Go</a></section>', 'Hero');
    block = await Block.create({ siteId: site._id, name: 'Hero', type: 'section', ...tpl });
    pageA = await Page.create({ siteId: site._id, departmentId: deptA._id, title: 'A', slug: 'a', path: '/a', blockIds: [block._id] });
    const bB = await Block.create({ siteId: site._id, name: 'B', type: 'section', ...tpl });
    pageB = await Page.create({ siteId: site._id, departmentId: deptB._id, title: 'B', slug: 'b', path: '/b', blockIds: [bB._id] });
    pageB.__block = bB;
  }, 30000);

  afterAll(disconnectTestDb);

  it('PATCH /blocks/:id strips script from text and bad link URLs', async () => {
    const keys = Object.keys(block.content);
    const textKey = keys.find((k) => typeof block.content[k] === 'string');
    const linkKey = keys.find((k) => block.content[k] && typeof block.content[k] === 'object');
    const res = await request(app)
      .patch(`/api/blocks/${block._id}`)
      .set(bearer(editor))
      .send({ content: { [textKey]: `Hi${XSS}`, [linkKey]: { url: 'javascript:alert(1)', label: 'x' } } });
    expect(res.status).toBe(200);
    expect(res.body.block.content[textKey]).not.toMatch(/script|onerror/i);
    expect(res.body.block.content[linkKey].url).toBe('#');
  });

  it('PATCH keeps &amp; and <br> unchanged when saved', async () => {
    const textKey = Object.keys(block.content).find((k) => typeof block.content[k] === 'string');
    const value = 'Arts &amp; Commerce<br>line two';
    const res = await request(app).patch(`/api/blocks/${block._id}`).set(bearer(editor)).send({ content: { [textKey]: value } });
    expect(res.body.block.content[textKey]).toBe(value);
  });

  it('dom-action cannot inject markup through text, href, src or style', async () => {
    const res = await request(app)
      .post(`/api/blocks/${block._id}/dom-action`)
      .set(bearer(editor))
      .send({ action: 'update_element', elementPath: [0, 1], updates: { text: `<script>1</script>Go`, href: 'java\nscript:alert(1)', styles: { color: 'red" onmouseover="x' } } });
    expect(res.status).toBe(200);
    const all = JSON.stringify(res.body.block);
    expect(all).not.toMatch(/<script/i);
    expect(all).not.toMatch(/onmouseover/i);
    expect(all).not.toMatch(/"url":"java/i);
  });

  it('duplicate/insert via dom-action do not render update text as HTML', () => {
    const b = { name: 'x', ...templatizeBlock('<section><ul><li><a href="/a">A</a></li></ul></section>', 'x') };
    const out = applyDomAction(b, { action: 'duplicate_element', elementPath: [0, 0, 0, 0], updates: { text: '<img src=x onerror=alert(1)>' } });
    expect(JSON.stringify(out.content)).not.toMatch(/<[a-z]/i);
    const ins = applyDomAction(b, { action: 'insert_element', elementPath: [0], insertType: 'heading', position: 'inside', updates: { text: '<script>1</script>' } });
    expect(JSON.stringify(ins.template)).not.toMatch(/<script/i);
  });

  it('find-and-replace needs blocks:bulk_replace, stays in own department and sanitizes the replacement', async () => {
    const denied = await request(app)
      .post(`/api/sites/${site._id}/find-replace/apply`)
      .set(bearer(editor))
      .send({ find: 'line two', replace: 'x' });
    expect(denied.status).toBe(403);

    const { user: admin } = await makeUser({ role: 'admin', siteIds: [site._id] });
    const ok = await request(app)
      .post(`/api/sites/${site._id}/find-replace/apply`)
      .set(bearer(admin))
      .send({ find: 'line two', replace: `<script>alert(1)</script>Hello $& ` });
    expect(ok.status).toBe(200);
    const stored = await Block.findById(block._id).lean();
    expect(JSON.stringify(stored.content)).not.toMatch(/<script/i);
    expect(JSON.stringify(stored.content)).toContain('Hello $&');
  });

  it('POST /blocks needs blocks:update, a matching site and department access', async () => {
    const body = { siteId: String(site._id), pageId: String(pageA._id), templateKey: 'page-banner' };
    expect((await request(app).post('/api/blocks').set(bearer(viewer)).send(body)).status).toBe(403);
    expect((await request(app).post('/api/blocks').set(bearer(otherDeptEditor)).send(body)).status).toBe(403);
    expect((await request(app).post('/api/blocks').send(body)).status).toBe(401);
    const ok = await request(app).post('/api/blocks').set(bearer(editor)).send(body);
    expect(ok.status).toBe(201);
    const bad = await request(app)
      .post('/api/blocks')
      .set(bearer(editor))
      .send({ ...body, siteId: String(new mongoose.Types.ObjectId()) });
    expect([403, 404]).toContain(bad.status);
  });

  it('new page title cannot inject markup into the starter block (F6)', async () => {
    const { user: admin } = await makeUser({ role: 'admin', siteIds: [site._id] });
    const title = '</h1><script>window.x=1</script><h1>$& $\'';
    const res = await request(app)
      .post(`/api/sites/${site._id}/pages`)
      .set(bearer(admin))
      .send({ title, path: '/t1', includeSiteShell: false });
    expect(res.status).toBe(201);
    const page = await Page.findById(res.body.page._id).lean();
    const blocks = await Block.find({ _id: { $in: page.blockIds } }).lean();
    expect(JSON.stringify(blocks.map((b) => [b.template, b.content]))).not.toMatch(/<script/i);
  });

  it('PUT /pages/:id/blocks blocks a department user from attaching another department\'s section', async () => {
    const foreign = pageB.__block._id;
    const res = await request(app)
      .put(`/api/pages/${pageA._id}/blocks`)
      .set(bearer(editor))
      .send({ blockIds: [String(block._id), String(foreign)] });
    expect(res.status).toBe(403);
  });

  it('form add-to-page escapes field names and labels (F8)', async () => {
    const { user: admin } = await makeUser({ role: 'admin', siteIds: [site._id] });
    const form = await FormDef.create({
      siteId: site._id,
      name: 'Contact <script>1</script>',
      fields: [{ name: 'x" autofocus onfocus="alert(1)', label: '<img src=x onerror=alert(1)>', type: 'text"><script>', required: false }]
    });
    const res = await request(app).post(`/api/forms/${form._id}/add-to-page`).set(bearer(admin)).send({ pageId: String(pageA._id) });
    expect(res.status).toBe(201);
    const { template, content } = res.body.block;
    expect(JSON.stringify(content)).not.toMatch(/<[a-z]/i);
    expect(template).not.toMatch(/<script|\sonfocus=|\sonerror=/i);
  });

  it('form definitions reject bad redirect targets and addresses (L1)', async () => {
    const { user: admin } = await makeUser({ role: 'admin', siteIds: [site._id] });
    const form = await FormDef.create({ siteId: site._id, name: 'F', fields: [] });
    const r = await request(app).patch(`/api/forms/${form._id}`).set(bearer(admin)).send({ redirectUrl: 'https://evil.example/x' });
    expect(r.status).toBe(400);
    const ok = await request(app).patch(`/api/forms/${form._id}`).set(bearer(admin)).send({ redirectUrl: '/thanks' });
    expect(ok.status).toBe(200);
  });

  it('collection items sanitize data and respect collection_items:publish (A2)', async () => {
    const { user: admin } = await makeUser({ role: 'admin', siteIds: [site._id] });
    const col = await Collection.create({ siteId: site._id, departmentId: deptA._id, name: 'News', slug: 'news', fields: [] });
    const res = await request(app)
      .post(`/api/collections/${col._id}/items`)
      .set(bearer(editor))
      .send({ data: { title: `T${XSS}`, url: 'javascript:alert(1)' }, status: 'published' });
    expect(res.status).toBe(403); // editor may not publish
    const draft = await request(app).post(`/api/collections/${col._id}/items`).set(bearer(editor)).send({ data: { title: `T${XSS}`, url: 'javascript:alert(1)' } });
    expect(draft.status).toBe(201);
    expect(draft.body.item.status).toBe('draft');
    expect(JSON.stringify(draft.body.item.data)).not.toMatch(/<[a-z]|javascript:/i);
    const pub = await request(app).patch(`/api/collections/${col._id}/items/${draft.body.item._id}`).set(bearer(editor)).send({ status: 'published' });
    expect(pub.status).toBe(403);

    const col2 = await Collection.create({ siteId: site._id, name: 'Global', slug: 'global', fields: [] });
    const byAdmin = await request(app).post(`/api/collections/${col2._id}/items`).set(bearer(admin)).send({ data: { title: 'ok' } });
    expect(byAdmin.body.item.status).toBe('published');
    expect(await CollectionItem.countDocuments({ collectionId: col._id, status: 'published' })).toBe(0);
  });

  it('menus store only safe URLs and plain labels', async () => {
    const { user: admin } = await makeUser({ role: 'admin', siteIds: [site._id] });
    const res = await request(app)
      .post(`/api/sites/${site._id}/menus`)
      .set(bearer(admin))
      .send({ name: 'main', items: [{ id: 'a1', label: '<b>Home</b>', url: 'java\tscript:alert(1)', children: [{ id: 'b', label: 'x', url: 'vbscript:x' }] }] });
    expect(res.status).toBe(201);
    const m = await Menu.findOne({ siteId: site._id, name: 'main' }).lean();
    expect(m.items[0].url).toBe('#');
    expect(m.items[0].label).not.toContain('<');
    expect(m.items[0].children[0].url).toBe('#');
  });

  it('version restore sanitizes restored block content', async () => {
    const { user: admin } = await makeUser({ role: 'admin', siteIds: [site._id] });
    const snap = { ...block.toObject(), content: { evil: `<img src=x onerror=alert(1)>` } };
    const v = await Version.create({ siteId: site._id, entityType: 'block', entityId: block._id, snapshot: snap });
    const res = await request(app).post(`/api/versions/${v._id}/restore`).set(bearer(admin)).send({});
    expect(res.status).toBe(200);
    const stored = await Block.findById(block._id).lean();
    expect(JSON.stringify(stored.content)).not.toMatch(/onerror/i);
  });
});
