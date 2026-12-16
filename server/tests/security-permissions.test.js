import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { Page } from '../src/models/Page.js';
import { Block } from '../src/models/Block.js';
import { Site } from '../src/models/Site.js';
import { Program } from '../src/models/Program.js';
import { Redirect } from '../src/models/Redirect.js';
import { Version } from '../src/models/Version.js';
import { FormDef } from '../src/models/FormDef.js';
import { FormSubmission } from '../src/models/FormSubmission.js';
import { ApprovalRequest } from '../src/models/ApprovalRequest.js';
import { makeApp, connectTestDb, disconnectTestDb, makeUser, bearer, makeSiteAndDept } from './helpers/security-app.js';

const app = makeApp();
let site, deptA, deptB, owner;

beforeAll(async () => {
  await connectTestDb('nktt_security_perms_test');
  ({ site, deptA, deptB, owner } = await makeSiteAndDept());
}, 30000);
afterAll(disconnectTestDb);

const mkPage = (over = {}) =>
  Page.create({ siteId: site._id, departmentId: deptA._id, title: 'P', slug: `p${Math.random()}`, path: `/p${Math.random().toString(36).slice(2)}`, ...over });

describe('F4 bulk page actions', () => {
  it('map to publish / unpublish / delete permissions', async () => {
    const { user: dept } = await makeUser({ role: 'department_editor', siteIds: [site._id], departmentIds: [deptA._id] });
    const page = await mkPage();
    for (const action of ['publish', 'trash']) {
      const res = await request(app).post(`/api/sites/${site._id}/pages/bulk`).set(bearer(dept)).send({ pageIds: [String(page._id)], action });
      expect(res.status).toBe(403);
    }
    const fresh = await Page.findById(page._id).lean();
    expect(fresh.status).toBe('draft');
    expect(fresh.deletedAt).toBeNull();

    const { user: dadmin } = await makeUser({ role: 'department_admin', siteIds: [site._id], departmentIds: [deptA._id] });
    const ok = await request(app).post(`/api/sites/${site._id}/pages/bulk`).set(bearer(dadmin)).send({ pageIds: [String(page._id)], action: 'publish' });
    expect(ok.status).toBe(200);
    const denyTrash = await request(app).post(`/api/sites/${site._id}/pages/bulk`).set(bearer(dadmin)).send({ pageIds: [String(page._id)], action: 'trash' });
    expect(denyTrash.status).toBe(403); // department_admin has no pages:delete
  });
});

describe('CLONE_ENABLED', () => {
  const original = env.CLONE_ENABLED;
  afterEach(() => { env.CLONE_ENABLED = original; });

  it('site creation, deletion and cloning are refused when disabled', async () => {
    env.CLONE_ENABLED = false;
    const { user: root } = await makeUser({ role: 'superadmin' });
    const create = await request(app).post('/api/sites').set(bearer(root)).send({ name: 'X', domain: 'x.example.org' });
    expect(create.status).toBe(404);
    const del = await request(app).delete(`/api/sites/${site._id}`).set(bearer(root));
    expect(del.status).toBe(404);
    expect(await Site.exists({ _id: site._id })).toBeTruthy();
    const clone = await request(app).post('/api/clone').set(bearer(root)).send({ url: 'https://example.com', consent: true });
    expect(clone.status).toBe(404);
    const resync = await request(app).post(`/api/clone/${site._id}/resync`).set(bearer(root)).send({});
    expect(resync.status).toBe(404);
  });

  it('site creation works when enabled and validates the domain', async () => {
    env.CLONE_ENABLED = true;
    const { user: root } = await makeUser({ role: 'superadmin' });
    const bad = await request(app).post('/api/sites').set(bearer(root)).send({ name: 'X', domain: 'a</script>b' });
    expect(bad.status).toBe(400);
    const ok = await request(app).post('/api/sites').set(bearer(root)).send({ name: 'X', domain: 'ok-site.example.org' });
    expect(ok.status).toBe(201);
  });
});

describe('F12 theme and settings validation', () => {
  it('rejects CSS and design values that could break out of a style tag', async () => {
    const { user: admin } = await makeUser({ role: 'admin', siteIds: [site._id] });
    const css = await request(app).patch(`/api/sites/${site._id}/theme`).set(bearer(admin)).send({ cssVariables: { '--brand': 'red}</style><script>1</script>' } });
    expect(css.status).toBe(400);
    const key = await request(app).patch(`/api/sites/${site._id}/theme`).set(bearer(admin)).send({ cssVariables: { 'x}</style>': 'red' } });
    expect(key.status).toBe(400);
    const design = await request(app).patch(`/api/sites/${site._id}/theme`).set(bearer(admin)).send({ design: { accentColor: 'red;}</style>' } });
    expect(design.status).toBe(400);
    const ok = await request(app).patch(`/api/sites/${site._id}/theme`).set(bearer(admin)).send({ cssVariables: { '--brand': '#991b1b' }, design: { accentColor: '#991b1b', fontFamily: 'Poppins', buttonRadius: '8px' } });
    expect(ok.status).toBe(200);
  });

  it('analytics id, third-party scripts and head code are gated and validated', async () => {
    const { user: admin } = await makeUser({ role: 'admin', siteIds: [site._id] });
    const bad = await request(app).patch(`/api/sites/${site._id}`).set(bearer(admin)).send({ settings: { analyticsId: '"></script><script>1</script>' } });
    expect(bad.status).toBe(400);
    const scripts = await request(app).patch(`/api/sites/${site._id}`).set(bearer(admin)).send({ settings: { thirdPartyScripts: [{ id: 'a', src: 'https://evil.example/x.js' }] } });
    expect(scripts.status).toBe(403);
    const ok = await request(app).patch(`/api/sites/${site._id}`).set(bearer(admin)).send({ settings: { analyticsId: 'G-ABCD1234' } });
    expect(ok.status).toBe(200);
  });

  it('college details are saved, cleaned and validated', async () => {
    const { user: admin } = await makeUser({ role: 'admin', siteIds: [site._id] });
    const save = (settings) => request(app).patch(`/api/sites/${site._id}`).set(bearer(admin)).send({ settings });
    const organization = { legalName: 'A & B College<script>', telephone: '+91 22 1', email: 'a@example.org', sameAs: ['https://example.org/x'], address: { streetAddress: 'Road 1', junk: 'x' }, evil: 1 };
    expect((await save({ gtmId: 'GTM-TEST123', googleSiteVerification: 'abc_DEF-1', organization })).status).toBe(200);
    const s = (await Site.findById(site._id).lean()).settings;
    expect(s.gtmId).toBe('GTM-TEST123');
    expect(s.googleSiteVerification).toBe('abc_DEF-1');
    expect(s.organization).toEqual({ legalName: 'A & B Collegescript', telephone: '+91 22 1', email: 'a@example.org', sameAs: ['https://example.org/x'], address: { streetAddress: 'Road 1' } });
    expect((await save({ gtmId: 'x"><script>' })).status).toBe(400);
    expect((await save({ organization: { sameAs: ['javascript:alert(1)'] } })).status).toBe(400);
    expect((await save({ organization: { logo: '//evil.example/x.png' } })).status).toBe(400);
    const stats = await request(app).get(`/api/sites/${site._id}/dashboard-stats`).set(bearer(admin));
    expect(stats.body.unreadMessages).toBe(0);
  });

  it('preview token is only shown to users who can edit pages', async () => {
    await Site.updateOne({ _id: site._id }, { previewToken: 'tok123' });
    const { user: viewer } = await makeUser({ role: 'viewer', siteIds: [site._id], departmentIds: [deptA._id] });
    const { user: admin } = await makeUser({ role: 'admin', siteIds: [site._id] });
    const v = await request(app).get(`/api/sites/${site._id}`).set(bearer(viewer));
    expect(v.body.site.previewToken).toBeUndefined();
    const a = await request(app).get(`/api/sites/${site._id}`).set(bearer(admin));
    expect(a.body.site.previewToken).toBe('tok123');
  });
});

describe('F11 workflow and scope', () => {
  it('the submitter cannot approve or reject their own submission', async () => {
    const { user: dadmin } = await makeUser({ role: 'department_admin', siteIds: [site._id], departmentIds: [deptA._id] });
    const { user: other } = await makeUser({ role: 'department_admin', siteIds: [site._id], departmentIds: [deptA._id] });
    const page = await mkPage();
    const submit = await request(app).post(`/api/pages/${page._id}/submit-review`).set(bearer(dadmin)).send({});
    expect(submit.status).toBe(201);
    const self = await request(app).post(`/api/pages/${page._id}/approve`).set(bearer(dadmin)).send({});
    expect(self.status).toBe(403);
    const selfReject = await request(app).post(`/api/pages/${page._id}/reject`).set(bearer(dadmin)).send({});
    expect(selfReject.status).toBe(403);
    const ok = await request(app).post(`/api/pages/${page._id}/approve`).set(bearer(other)).send({});
    expect(ok.status).toBe(200);
    expect(await ApprovalRequest.countDocuments({ entityId: page._id, status: 'approved' })).toBe(1);
  });

  it('version history is limited to the department and does not return snapshots', async () => {
    const { user: dept } = await makeUser({ role: 'department_editor', siteIds: [site._id], departmentIds: [deptA._id] });
    const pageA = await mkPage();
    const pageB = await mkPage({ departmentId: deptB._id });
    await Version.create({ siteId: site._id, entityType: 'page', entityId: pageA._id, snapshot: { secret: 1 } });
    await Version.create({ siteId: site._id, entityType: 'page', entityId: pageB._id, snapshot: { secret: 2 } });
    await Version.create({ siteId: site._id, entityType: 'theme', entityId: site._id, snapshot: { secret: 3 } });
    const res = await request(app).get(`/api/versions?siteId=${site._id}`).set(bearer(dept));
    expect(res.status).toBe(200);
    expect(res.body.versions.map((v) => String(v.entityId))).toEqual([String(pageA._id)]);
    expect(res.body.versions[0].snapshot).toBeUndefined();
  });

  it('admin search does not hand form messages to users without forms access, and hides ip and user agent', async () => {
    const form = await FormDef.create({ siteId: site._id, departmentId: deptB._id, name: 'F' });
    await FormSubmission.create({ siteId: site._id, formId: form._id, data: { note: 'needle' }, ip: '9.9.9.9', userAgent: 'UA' });
    const { user: dept } = await makeUser({ role: 'department_editor', siteIds: [site._id], departmentIds: [deptA._id] });
    const none = await request(app).get(`/api/sites/${site._id}/admin-search?q=needle`).set(bearer(dept));
    expect(none.body.messages).toEqual([]);
    const { user: admin } = await makeUser({ role: 'admin', siteIds: [site._id] });
    const some = await request(app).get(`/api/sites/${site._id}/admin-search?q=needle`).set(bearer(admin));
    expect(some.body.messages).toHaveLength(1);
    expect(some.body.messages[0].ip).toBeUndefined();
    expect(some.body.messages[0].userAgent).toBeUndefined();
  });

  it('media usage and departments listing check site access', async () => {
    const otherSite = await Site.create({ name: 'Other', domain: `o${Date.now()}.test`, ownerId: owner._id });
    const { user: admin } = await makeUser({ role: 'admin', siteIds: [site._id] });
    const res = await request(app).get(`/api/departments?siteId=${otherSite._id}`).set(bearer(admin));
    expect(res.status).toBe(403);
  });

  it('redirects: no home page, no self or looping redirects, department users only for own pages', async () => {
    const { user: admin } = await makeUser({ role: 'admin', siteIds: [site._id] });
    const post = (u, body) => request(app).post(`/api/sites/${site._id}/redirects`).set(bearer(u)).send(body);
    expect((await post(admin, { fromPath: '/', toPath: '/a' })).status).toBe(400);
    expect((await post(admin, { fromPath: '/a', toPath: '/a' })).status).toBe(400);
    expect((await post(admin, { fromPath: '//evil.example', toPath: '/a' })).status).toBe(400);
    expect((await post(admin, { fromPath: '/old-a', toPath: '/old-b' })).status).toBe(201);
    expect((await post(admin, { fromPath: '/old-b', toPath: '/old-a' })).status).toBe(400);
    const { user: dadmin } = await makeUser({ role: 'department_admin', siteIds: [site._id], departmentIds: [deptA._id] });
    await Page.create({ siteId: site._id, departmentId: deptB._id, title: 'B', slug: 'bb', path: '/dept-b-page' });
    expect((await post(dadmin, { fromPath: '/dept-b-page', toPath: '/x' })).status).toBe(403);
    await Page.create({ siteId: site._id, departmentId: deptA._id, title: 'A', slug: 'aa', path: '/dept-a-page' });
    expect((await post(dadmin, { fromPath: '/dept-a-page', toPath: '/x' })).status).toBe(201);
    expect(await Redirect.countDocuments({ fromPath: '/' })).toBe(0);
  });

  it('page SEO edits need seo:write', async () => {
    const { user: dept } = await makeUser({ role: 'department_editor', siteIds: [site._id], departmentIds: [deptA._id] });
    const page = await mkPage();
    const res = await request(app).patch(`/api/pages/${page._id}`).set(bearer(dept)).send({ seo: { metaTitle: 'x' } });
    expect(res.status).toBe(403);
    const title = await request(app).patch(`/api/pages/${page._id}`).set(bearer(dept)).send({ title: 'New <b>t</b>' });
    expect(title.status).toBe(200);
    expect(title.body.page.title).not.toContain('<');
  });
});

describe('F17 programs', () => {
  it('listing programs never writes or deletes anything', async () => {
    const { user: viewer } = await makeUser({ role: 'viewer', siteIds: [site._id], departmentIds: [deptA._id] });
    const prog = await Program.create({ siteId: site._id, name: 'External Admissions', slug: 'ext', targetUrl: 'https://admissions.example.org/apply', level: 'Undergraduate (UG)' });
    await Program.create({ siteId: site._id, name: 'Stale', slug: 'stale', targetUrl: '/', level: 'Undergraduate (UG)' });
    await Page.create({ siteId: site._id, title: 'BSc', slug: 'bsc', path: '/academics/programme/bsc-it', status: 'published' });
    const res = await request(app).get(`/api/sites/${site._id}/programs`).set(bearer(viewer));
    expect(res.status).toBe(200);
    expect(await Program.exists({ _id: prog._id })).toBeTruthy();
    expect(await Program.countDocuments({ siteId: site._id })).toBe(2);
  });

  it('manual sync keeps hand-made programs and program URLs are validated', async () => {
    const { user: admin } = await makeUser({ role: 'admin', siteIds: [site._id] });
    const prog = await Program.findOne({ siteId: site._id, slug: 'ext' });
    const sync = await request(app).post(`/api/sites/${site._id}/programs/sync-from-pages`).set(bearer(admin)).send({});
    expect(sync.status).toBe(200);
    expect(await Program.exists({ _id: prog._id })).toBeTruthy();
    const bad = await request(app).post(`/api/sites/${site._id}/programs`).set(bearer(admin)).send({ name: 'Evil <b>x</b>', syllabusUrl: 'javascript:alert(1)', targetUrl: 'java\tscript:1' });
    expect(bad.status).toBe(201);
    expect(bad.body.program.syllabusUrl).toBe('#');
    expect(bad.body.program.targetUrl).toBe('#');
    expect(bad.body.program.name).not.toContain('<');
  });
});

describe('POST /blocks cross-site', () => {
  it('cannot splice a block into a page of another site', async () => {
    const otherSite = await Site.create({ name: 'Other2', domain: `o2${Date.now()}.test`, ownerId: owner._id });
    const { user: admin } = await makeUser({ role: 'admin', siteIds: [site._id, otherSite._id] });
    const page = await mkPage();
    const res = await request(app).post('/api/blocks').set(bearer(admin)).send({ siteId: String(otherSite._id), pageId: String(page._id), templateKey: 'page-banner' });
    expect(res.status).toBe(404);
    expect((await Page.findById(page._id).lean()).blockIds).toHaveLength(0);
    expect(await Block.countDocuments({ siteId: otherSite._id })).toBe(0);
  });
});

describe('account hierarchy', () => {
  it('a principal cannot create, change, reset or delete an admin, but can manage staff', async () => {
    const { user: principal } = await makeUser({ role: 'principal', siteIds: [site._id] });
    const { user: admin } = await makeUser({ role: 'admin', siteIds: [site._id] });
    const { user: staff } = await makeUser({ role: 'department_editor', siteIds: [site._id], departmentIds: [deptA._id] });
    const as = bearer(principal);
    const create = await request(app).post('/api/users').set(as).send({ name: 'X', email: 'x-admin@example.org', password: 'long-enough-1', role: 'admin' });
    expect(create.status).toBe(403);
    expect((await request(app).patch(`/api/users/${admin._id}`).set(as).send({ active: false })).status).toBe(403);
    expect((await request(app).patch(`/api/users/${staff._id}`).set(as).send({ role: 'admin' })).status).toBe(403);
    expect((await request(app).post(`/api/users/${admin._id}/temporary-password`).set(as)).status).toBe(403);
    expect((await request(app).delete(`/api/users/${admin._id}`).set(as)).status).toBe(403);
    const ok = await request(app).post(`/api/users/${staff._id}/temporary-password`).set(as);
    expect(ok.status).toBe(200);
    expect(ok.body.temporaryPassword.length).toBeGreaterThanOrEqual(12);
  });
});

describe('review before publishing', () => {
  it('visitors keep the approved version until somebody with publish rights publishes the change', async () => {
    const block = await Block.create({ siteId: site._id, type: 'content', name: 'Intro', template: '<p>{{t}}</p>', schema: [{ key: 't', type: 'text', label: 'T' }], content: { t: 'approved words' } });
    const page = await mkPage({ title: 'Live page', status: 'published', path: '/live-review', blockIds: [block._id] });
    const { user: editor } = await makeUser({ role: 'department_editor', siteIds: [site._id], departmentIds: [deptA._id] });
    const { user: head } = await makeUser({ role: 'department_admin', siteIds: [site._id], departmentIds: [deptA._id] });
    const visit = async (q = '') => (await request(app).get(`/sites/${site.domain}/live-review${q}`)).text;
    await Site.updateOne({ _id: site._id }, { previewToken: 'tok123' });
    expect(await visit()).toContain('approved words');

    expect((await request(app).patch(`/api/blocks/${block._id}`).set(bearer(editor)).send({ content: { t: 'new words' } })).status).toBe(200);
    expect((await request(app).patch(`/api/pages/${page._id}`).set(bearer(editor)).send({ title: 'New title' })).status).toBe(200);
    expect((await request(app).put(`/api/pages/${page._id}/blocks`).set(bearer(editor)).send({ blockIds: [] })).status).toBe(200);
    expect((await request(app).patch(`/api/pages/${page._id}`).set(bearer(editor)).send({ path: '/moved' })).status).toBe(403);
    let html = await visit();
    expect(html).toContain('approved words');
    expect(html).not.toContain('new words');
    expect(html).not.toContain('New title');

    expect((await request(app).put(`/api/pages/${page._id}/blocks`).set(bearer(head)).send({ blockIds: [String(block._id)] })).status).toBe(200);
    expect(await visit('?preview=tok123')).toContain('new words');
    expect(await visit()).toContain('approved words');

    expect((await request(app).post(`/api/pages/${page._id}/publish`).set(bearer(head)).send({})).status).toBe(200);
    html = await visit();
    expect(html).toContain('new words');
    expect((await Page.findById(page._id).lean()).liveVersionId).toBeNull();

    expect((await request(app).patch(`/api/blocks/${block._id}`).set(bearer(head)).send({ content: { t: 'direct words' } })).status).toBe(200);
    expect(await visit()).toContain('direct words');
  });
});

describe('cross-site requests', () => {
  it('changes sent from another website are refused', async () => {
    const { user: admin } = await makeUser({ role: 'admin', siteIds: [site._id] });
    const send = (origin) => request(app).patch(`/api/sites/${site._id}`).set(bearer(admin)).set('Origin', origin).send({ settings: { maintenanceMode: false } });
    expect((await send('https://evil.example')).status).toBe(403);
    expect((await send(env.ADMIN_BASE_URL)).status).toBe(200);
  });
});
