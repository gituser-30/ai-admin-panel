import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import fs from 'fs/promises';
import path from 'path';
import { createApp } from '../src/app.js';
import { STORAGE_ROOT } from '../src/config/env.js';
import { PERMISSIONS } from '../src/config/permissions.js';
import { User } from '../src/models/User.js';
import { Department } from '../src/models/Department.js';
import { Site } from '../src/models/Site.js';
import { Page } from '../src/models/Page.js';
import { Block } from '../src/models/Block.js';
import { Collection } from '../src/models/Collection.js';
import { CollectionItem } from '../src/models/CollectionItem.js';
import { Media } from '../src/models/Media.js';
import { Menu } from '../src/models/Menu.js';
import { FormDef } from '../src/models/FormDef.js';
import { FormSubmission } from '../src/models/FormSubmission.js';
import { Redirect } from '../src/models/Redirect.js';
import { Version } from '../src/models/Version.js';
import { CloneJob } from '../src/models/CloneJob.js';
import { seedDepartments } from '../src/utils/seedDepartments.js';
import * as cloneWorker from '../src/workers/cloneWorker.js';

const TEST_MONGO_URI = 'mongodb://127.0.0.1:27017/aicms_phase2b_test';

async function signIn(app, email, password = 'TestPass123!') {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  expect(res.status).toBe(200);
  return res.body.accessToken;
}

describe('Phase 2B: Route-by-Route Authorization & Security Fixes', () => {
  const app = createApp();

  let superadminUser;
  let adminAUser;
  let editorAUser;
  let deptEditorCsUser;
  let hodCsUser;
  let viewerCsUser;

  let superToken;
  let adminAToken;
  let editorAToken;
  let deptEditorCsToken;
  let hodCsToken;
  let viewerCsToken;

  let deptCs;
  let deptIt;
  let siteA;
  let siteB;

  let pageAGlobal;
  let pageACs;
  let pageAIt;
  let pageB;

  let blockAGlobal;
  let blockACs;
  let blockAIt;
  let blockB;

  let colA;
  let colB;
  let itemA;
  let itemB;

  let mediaACs;
  let mediaB;
  let menuB;
  let formA;
  let formB;
  let redirectB;
  let versionA;
  let versionB;
  let jobB;

  beforeAll(async () => {
    await mongoose.connect(TEST_MONGO_URI);
    await mongoose.connection.dropDatabase();

    await seedDepartments();
    deptCs = await Department.findOne({ code: 'CS' }).lean();
    deptIt = await Department.findOne({ code: 'IT' }).lean();

    const passwordHash = await bcrypt.hash('TestPass123!', 10);

    superadminUser = await User.create({
      name: 'Super',
      email: 'super2b@test.local',
      passwordHash,
      role: 'superadmin',
      active: true
    });

    siteA = await Site.create({
      name: 'Site A',
      domain: 'site-a-2b.local',
      ownerId: superadminUser._id,
      previewToken: 'prev-a'
    });

    siteB = await Site.create({
      name: 'Site B',
      domain: 'site-b-2b.local',
      ownerId: superadminUser._id,
      previewToken: 'prev-b'
    });

    adminAUser = await User.create({
      name: 'Admin A',
      email: 'admina@test.local',
      passwordHash,
      role: 'admin',
      siteIds: [siteA._id],
      active: true
    });

    editorAUser = await User.create({
      name: 'Editor A',
      email: 'editora@test.local',
      passwordHash,
      role: 'editor',
      siteIds: [siteA._id],
      active: true
    });

    deptEditorCsUser = await User.create({
      name: 'CS Editor',
      email: 'cseditor2b@test.local',
      passwordHash,
      role: 'department_editor',
      siteIds: [siteA._id],
      departmentIds: [deptCs._id],
      primaryDepartmentId: deptCs._id,
      active: true
    });

    hodCsUser = await User.create({
      name: 'CS HOD',
      email: 'cshod2b@test.local',
      passwordHash,
      role: 'hod',
      siteIds: [siteA._id],
      departmentIds: [deptCs._id],
      primaryDepartmentId: deptCs._id,
      active: true
    });

    viewerCsUser = await User.create({
      name: 'CS Viewer',
      email: 'csviewer2b@test.local',
      passwordHash,
      role: 'viewer',
      siteIds: [siteA._id],
      departmentIds: [deptCs._id],
      primaryDepartmentId: deptCs._id,
      active: true
    });

    blockAGlobal = await Block.create({
      siteId: siteA._id,
      type: 'header',
      name: 'Global Header',
      template: '<header>{{title}}</header>',
      content: { title: 'NKTT' },
      isGlobal: true
    });

    blockACs = await Block.create({
      siteId: siteA._id,
      type: 'hero',
      name: 'CS Hero',
      template: '<section><h1>{{heading}}</h1></section>',
      schema: [{ key: 'heading', label: 'Heading', type: 'text' }],
      content: { heading: 'Computer Science' }
    });

    blockAIt = await Block.create({
      siteId: siteA._id,
      type: 'hero',
      name: 'IT Hero',
      template: '<section><h1>{{heading}}</h1></section>',
      content: { heading: 'Information Tech' }
    });

    blockB = await Block.create({
      siteId: siteB._id,
      type: 'hero',
      name: 'Site B Hero',
      template: '<section><h1>{{heading}}</h1></section>',
      content: { heading: 'Site B' }
    });

    pageAGlobal = await Page.create({
      siteId: siteA._id,
      departmentId: null,
      title: 'Home',
      slug: 'home',
      path: '/',
      status: 'published',
      blockIds: [blockAGlobal._id]
    });

    pageACs = await Page.create({
      siteId: siteA._id,
      departmentId: deptCs._id,
      title: 'CS Dept',
      slug: 'cs',
      path: '/cs',
      status: 'draft',
      blockIds: [blockACs._id]
    });

    pageAIt = await Page.create({
      siteId: siteA._id,
      departmentId: deptIt._id,
      title: 'IT Dept',
      slug: 'it',
      path: '/it',
      status: 'draft',
      blockIds: [blockAIt._id]
    });

    pageB = await Page.create({
      siteId: siteB._id,
      departmentId: null,
      title: 'Site B Home',
      slug: 'home',
      path: '/',
      status: 'published',
      blockIds: [blockB._id]
    });

    colA = await Collection.create({
      siteId: siteA._id,
      departmentId: deptCs._id,
      name: 'CS Notices',
      slug: 'cs-notices'
    });

    colB = await Collection.create({
      siteId: siteB._id,
      name: 'Site B Notices',
      slug: 'site-b-notices'
    });

    itemA = await CollectionItem.create({
      collectionId: colA._id,
      siteId: siteA._id,
      departmentId: deptCs._id,
      slug: 'cs-notice-1',
      data: { title: 'CS Exam' }
    });

    itemB = await CollectionItem.create({
      collectionId: colB._id,
      siteId: siteB._id,
      slug: 'b-notice-1',
      data: { title: 'Site B Exam' }
    });

    mediaACs = await Media.create({
      siteId: siteA._id,
      departmentId: deptCs._id,
      filename: 'cs-logo.png',
      originalFilename: 'cs-logo.png',
      url: `/assets/${siteA._id}/assets/cs-logo.png`,
      mimeType: 'image/png',
      size: 10
    });

    mediaB = await Media.create({
      siteId: siteB._id,
      filename: 'b-logo.png',
      originalFilename: 'b-logo.png',
      url: `/assets/${siteB._id}/assets/b-logo.png`,
      mimeType: 'image/png',
      size: 10
    });

    menuB = await Menu.create({
      siteId: siteB._id,
      name: 'main',
      items: [{ label: 'Home', url: '/' }]
    });

    formA = await FormDef.create({
      siteId: siteA._id,
      departmentId: deptCs._id,
      name: 'CS Inquiry',
      fields: [{ name: 'name', label: 'Name', type: 'text' }]
    });

    await FormSubmission.create({
      formId: formA._id,
      siteId: siteA._id,
      data: { name: '=CMD|calc!A0', note: '+1234' }
    });

    formB = await FormDef.create({
      siteId: siteB._id,
      name: 'Site B Form',
      fields: []
    });

    redirectB = await Redirect.create({
      siteId: siteB._id,
      fromPath: '/old',
      toPath: '/new'
    });

    versionA = await Version.create({
      siteId: siteA._id,
      entityType: 'page',
      entityId: pageACs._id,
      snapshot: { page: pageACs.toObject(), blocks: [blockACs.toObject()] },
      createdBy: superadminUser._id
    });

    versionB = await Version.create({
      siteId: siteB._id,
      entityType: 'page',
      entityId: pageB._id,
      snapshot: { page: pageB.toObject(), blocks: [blockB.toObject()] },
      createdBy: superadminUser._id
    });

    jobB = await CloneJob.create({
      siteId: siteB._id,
      sourceUrl: 'https://example.com',
      status: 'queued'
    });

    superToken = await signIn(app, 'super2b@test.local');
    adminAToken = await signIn(app, 'admina@test.local');
    editorAToken = await signIn(app, 'editora@test.local');
    deptEditorCsToken = await signIn(app, 'cseditor2b@test.local');
    hodCsToken = await signIn(app, 'cshod2b@test.local');
    viewerCsToken = await signIn(app, 'csviewer2b@test.local');
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await fs.rm(path.join(STORAGE_ROOT, 'sites', siteA._id.toString()), { recursive: true, force: true });
    await fs.rm(path.join(STORAGE_ROOT, 'sites', siteB._id.toString()), { recursive: true, force: true });
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  it('blocks cross-site IDOR across pages, blocks, collections, media, menus, forms, seo, theme, versions, and clone', async () => {
    // Pages & blocks cross-site
    expect((await request(app).get(`/api/sites/${siteB._id}/pages`).set('Authorization', `Bearer ${adminAToken}`)).status).toBe(403);
    expect((await request(app).get(`/api/pages/${pageB._id}`).set('Authorization', `Bearer ${adminAToken}`)).status).toBe(403);
    expect((await request(app).patch(`/api/pages/${pageB._id}`).set('Authorization', `Bearer ${adminAToken}`).send({ title: 'Hijack' })).status).toBe(403);
    expect((await request(app).post(`/api/pages/${pageB._id}/publish`).set('Authorization', `Bearer ${adminAToken}`)).status).toBe(403);
    expect((await request(app).delete(`/api/pages/${pageB._id}`).set('Authorization', `Bearer ${adminAToken}`)).status).toBe(403);

    // Cross-site page copy & block injection
    expect(
      (
        await request(app)
          .post(`/api/sites/${siteA._id}/pages`)
          .set('Authorization', `Bearer ${adminAToken}`)
          .send({ title: 'Stolen', path: '/stolen', copyFromPageId: pageB._id.toString() })
      ).status
    ).toBe(403);

    expect(
      (
        await request(app)
          .put(`/api/pages/${pageAGlobal._id}/blocks`)
          .set('Authorization', `Bearer ${adminAToken}`)
          .send({ blockIds: [blockB._id.toString()] })
      ).status
    ).toBe(403);

    expect((await request(app).get(`/api/blocks/${blockB._id}`).set('Authorization', `Bearer ${adminAToken}`)).status).toBe(403);
    expect((await request(app).patch(`/api/blocks/${blockB._id}`).set('Authorization', `Bearer ${adminAToken}`).send({ name: 'X' })).status).toBe(403);

    // Collections & cross-collection item IDOR
    expect((await request(app).get(`/api/sites/${siteB._id}/collections`).set('Authorization', `Bearer ${adminAToken}`)).status).toBe(403);
    expect((await request(app).delete(`/api/collections/${colB._id}`).set('Authorization', `Bearer ${adminAToken}`)).status).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/collections/${colA._id}/items/${itemB._id}`)
          .set('Authorization', `Bearer ${adminAToken}`)
          .send({ data: { title: 'Tamper' } })
      ).status
    ).toBe(404);

    // Media, menus, forms, seo, theme
    expect((await request(app).patch(`/api/media/${mediaB._id}`).set('Authorization', `Bearer ${adminAToken}`).send({ alt: 'x' })).status).toBe(403);
    expect((await request(app).delete(`/api/menus/${menuB._id}`).set('Authorization', `Bearer ${adminAToken}`)).status).toBe(403);
    expect((await request(app).get(`/api/forms/${formB._id}/submissions`).set('Authorization', `Bearer ${adminAToken}`)).status).toBe(403);
    expect((await request(app).delete(`/api/redirects/${redirectB._id}`).set('Authorization', `Bearer ${adminAToken}`)).status).toBe(403);
    expect((await request(app).patch(`/api/sites/${siteB._id}/theme`).set('Authorization', `Bearer ${adminAToken}`).send({ design: {} })).status).toBe(403);

    // Versions scoped to allowed sites
    expect((await request(app).get(`/api/versions?siteId=${siteB._id}`).set('Authorization', `Bearer ${adminAToken}`)).status).toBe(403);
    const versList = await request(app).get('/api/versions').set('Authorization', `Bearer ${adminAToken}`);
    expect(versList.status).toBe(200);
    expect(versList.body.versions.every((v) => v.siteId === siteA._id.toString())).toBe(true);
    expect((await request(app).post(`/api/versions/${versionB._id}/restore`).set('Authorization', `Bearer ${adminAToken}`)).status).toBe(403);

    // Clone jobs scoped to allowed sites
    expect((await request(app).get(`/api/clone/${jobB._id}`).set('Authorization', `Bearer ${adminAToken}`)).status).toBe(403);
    expect((await request(app).get(`/api/clone/${jobB._id}/report`).set('Authorization', `Bearer ${adminAToken}`)).status).toBe(403);
    expect((await request(app).post(`/api/clone/${jobB._id}/cancel`).set('Authorization', `Bearer ${adminAToken}`)).status).toBe(403);
    expect((await request(app).post(`/api/clone/${siteB._id}/resync`).set('Authorization', `Bearer ${adminAToken}`)).status).toBe(403);

    // Superadmin still accesses Site B
    expect((await request(app).get(`/api/pages/${pageB._id}`).set('Authorization', `Bearer ${superToken}`)).status).toBe(200);
    expect((await request(app).get(`/api/clone/${jobB._id}`).set('Authorization', `Bearer ${superToken}`)).status).toBe(200);
  });

  it('enforces NKTT role permissions and department scoping without blocking legacy roles', async () => {
    // Department editor sees only CS pages, cannot access IT or unassigned global pages
    const csPages = await request(app)
      .get(`/api/sites/${siteA._id}/pages`)
      .set('Authorization', `Bearer ${deptEditorCsToken}`);
    expect(csPages.status).toBe(200);
    expect(csPages.body.pages.map((p) => p._id)).toEqual([pageACs._id.toString()]);

    expect((await request(app).get(`/api/pages/${pageAIt._id}`).set('Authorization', `Bearer ${deptEditorCsToken}`)).status).toBe(403);
    expect((await request(app).get(`/api/pages/${pageAGlobal._id}`).set('Authorization', `Bearer ${deptEditorCsToken}`)).status).toBe(403);

    // Department editor can edit CS block, cannot edit global block or IT block
    expect(
      (
        await request(app)
          .patch(`/api/blocks/${blockACs._id}`)
          .set('Authorization', `Bearer ${deptEditorCsToken}`)
          .send({ content: { heading: 'CS Updated' } })
      ).status
    ).toBe(200);
    expect(
      (
        await request(app)
          .patch(`/api/blocks/${blockAGlobal._id}`)
          .set('Authorization', `Bearer ${deptEditorCsToken}`)
          .send({ content: { title: 'Hijack' } })
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/blocks/${blockAIt._id}`)
          .set('Authorization', `Bearer ${deptEditorCsToken}`)
          .send({ content: { heading: 'Hijack' } })
      ).status
    ).toBe(403);

    // Department editor cannot publish or delete; HOD can publish CS page (but not IT page)
    expect((await request(app).post(`/api/pages/${pageACs._id}/publish`).set('Authorization', `Bearer ${deptEditorCsToken}`)).status).toBe(403);
    expect((await request(app).post(`/api/pages/${pageACs._id}/publish`).set('Authorization', `Bearer ${hodCsToken}`)).status).toBe(200);
    expect((await request(app).post(`/api/pages/${pageAIt._id}/publish`).set('Authorization', `Bearer ${hodCsToken}`)).status).toBe(403);

    // Viewer is strictly read-only & blocked from AI
    expect((await request(app).get(`/api/pages/${pageACs._id}`).set('Authorization', `Bearer ${viewerCsToken}`)).status).toBe(200);
    expect(
      (
        await request(app)
          .patch(`/api/blocks/${blockACs._id}`)
          .set('Authorization', `Bearer ${viewerCsToken}`)
          .send({ content: { heading: 'No' } })
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .post('/api/ai/improve-text')
          .set('Authorization', `Bearer ${viewerCsToken}`)
          .send({ text: 'Hello' })
      ).status
    ).toBe(403);

    // HOD sees only CS users in Team Members list and cannot invite users
    const hodUsers = await request(app).get('/api/users').set('Authorization', `Bearer ${hodCsToken}`);
    expect(hodUsers.status).toBe(200);
    expect(hodUsers.body.users.every((u) => u.primaryDepartmentId === deptCs._id.toString())).toBe(true);
    expect(
      (
        await request(app)
          .post('/api/users')
          .set('Authorization', `Bearer ${hodCsToken}`)
          .send({ name: 'X', email: 'x@test.local', password: 'Password123!' })
      ).status
    ).toBe(403);
  });

  it('enforces privilege escalation, upload, CSV injection, and mass-assignment protections', async () => {
    // Admin cannot deactivate/modify superadmin or assign permissionOverrides or unowned siteIds
    expect(
      (
        await request(app)
          .patch(`/api/users/${superadminUser._id}`)
          .set('Authorization', `Bearer ${adminAToken}`)
          .send({ active: false })
      ).status
    ).toBe(403);

    expect(
      (
        await request(app)
          .patch(`/api/users/${editorAUser._id}`)
          .set('Authorization', `Bearer ${adminAToken}`)
          .send({ permissionOverrides: { grant: [PERMISSIONS.SITES_DELETE] } })
      ).status
    ).toBe(403);

    expect(
      (
        await request(app)
          .patch(`/api/users/${editorAUser._id}`)
          .set('Authorization', `Bearer ${adminAToken}`)
          .send({ siteIds: [siteB._id.toString()] })
      ).status
    ).toBe(403);

    // Superadmin CAN assign permissionOverrides
    const superGrant = await request(app)
      .patch(`/api/users/${deptEditorCsUser._id}`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({ permissionOverrides: { grant: [PERMISSIONS.PAGES_PUBLISH], revoke: [] } });
    expect(superGrant.status).toBe(200);

    // Theme globalCss blocked for admin, allowed for superadmin
    expect(
      (
        await request(app)
          .patch(`/api/sites/${siteA._id}/theme`)
          .set('Authorization', `Bearer ${adminAToken}`)
          .send({ globalCss: 'body{color:red}' })
      ).status
    ).toBe(403);

    // Site settings whitelisting & customHeadHtml guard
    expect(
      (
        await request(app)
          .patch(`/api/sites/${siteA._id}`)
          .set('Authorization', `Bearer ${adminAToken}`)
          .send({ settings: { customHeadHtml: '<script>evil()</script>' } })
      ).status
    ).toBe(403);

    // Form PATCH cannot overwrite siteId
    const formPatch = await request(app)
      .patch(`/api/forms/${formA._id}`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ name: 'CS Updated', siteId: siteB._id.toString() });
    expect(formPatch.status).toBe(200);
    expect(formPatch.body.form.siteId).toBe(siteA._id.toString());

    // CSV export neutralizes formula injection
    const csvRes = await request(app)
      .get(`/api/forms/${formA._id}/export.csv`)
      .set('Authorization', `Bearer ${adminAToken}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.text).toContain('"\'=CMD|calc!A0"');
    expect(csvRes.text).toContain('"\'+1234"');

    // Media replace rejects disallowed MIME types and search regex escapes metacharacters
    const badReplace = await request(app)
      .post(`/api/media/${mediaACs._id}/replace`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .attach('file', Buffer.from('<script>alert(1)</script>'), {
        filename: 'evil.html',
        contentType: 'text/html'
      });
    expect(badReplace.status).toBe(400);

    const mediaSearch = await request(app)
      .get(`/api/sites/${siteA._id}/media?q=${encodeURIComponent('.*([unclosed')}`)
      .set('Authorization', `Bearer ${adminAToken}`);
    expect(mediaSearch.status).toBe(200);
  });

  it('Regression: legacy admin & editor workflows remain intact', async () => {
    vi.spyOn(cloneWorker, 'enqueueCloneJob').mockResolvedValue(undefined);

    // Legacy editor still sees ALL pages on Site A (global + CS + IT)
    const allSiteAPages = await request(app)
      .get(`/api/sites/${siteA._id}/pages`)
      .set('Authorization', `Bearer ${editorAToken}`);
    expect(allSiteAPages.status).toBe(200);
    expect(allSiteAPages.body.pages.length).toBeGreaterThanOrEqual(3);

    // Legacy editor can still edit global block content & publish/unpublish pages
    expect(
      (
        await request(app)
          .patch(`/api/blocks/${blockAGlobal._id}`)
          .set('Authorization', `Bearer ${editorAToken}`)
          .send({ content: { title: 'NKTT College' } })
      ).status
    ).toBe(200);

    expect(
      (
        await request(app)
          .post(`/api/pages/${pageAGlobal._id}/publish`)
          .set('Authorization', `Bearer ${editorAToken}`)
          .send({ note: 'Legacy publish' })
      ).status
    ).toBe(200);

    // Public rendering still works
    const pub = await request(app).get(`/sites/${siteA.domain}/`);
    expect(pub.status).toBe(200);
    expect(pub.text).toContain('NKTT College');

    // Legacy editor still cannot delete pages or access Team Members
    expect((await request(app).delete(`/api/pages/${pageACs._id}`).set('Authorization', `Bearer ${editorAToken}`)).status).toBe(403);
    expect((await request(app).get('/api/users').set('Authorization', `Bearer ${editorAToken}`)).status).toBe(403);

    // Legacy admin still manages Team Members, Theme (colors/design), Version restore, and Cloning on owned site
    const teamList = await request(app).get('/api/users').set('Authorization', `Bearer ${adminAToken}`);
    expect(teamList.status).toBe(200);

    const themeSave = await request(app)
      .patch(`/api/sites/${siteA._id}/theme`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ design: { accentColor: '#2563eb' } });
    expect(themeSave.status).toBe(200);

    const verRestore = await request(app)
      .post(`/api/versions/${versionA._id}/restore`)
      .set('Authorization', `Bearer ${editorAToken}`);
    expect(verRestore.status).toBe(200);

    const cloneStart = await request(app)
      .post('/api/clone')
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ url: 'http://127.0.0.1:59998', siteName: 'Legacy Clone', consent: true });
    expect(cloneStart.status).toBe(202);
  });
});
