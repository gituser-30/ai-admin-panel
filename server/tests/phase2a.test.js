import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { createApp } from '../src/app.js';
import {
  ALL_ROLES,
  LEGACY_ROLES,
  NKTT_ROLES,
  PERMISSIONS,
  ROLE_PERMISSIONS,
  getRoleScope,
  getUserAuthContext,
  hasAllPermissions,
  hasAnyPermission,
  hasPermission,
  resolveUserPermissions
} from '../src/config/permissions.js';
import {
  getUserDepartmentScope,
  requireAnyPermission,
  requireDepartmentAccess,
  requirePermission
} from '../src/middleware/permissions.js';
import { User } from '../src/models/User.js';
import { Department } from '../src/models/Department.js';
import { Site } from '../src/models/Site.js';
import { Page } from '../src/models/Page.js';
import { Block } from '../src/models/Block.js';
import { seedDepartments, DEFAULT_NKTT_DEPARTMENTS } from '../src/utils/seedDepartments.js';
import * as cloneWorker from '../src/workers/cloneWorker.js';

const TEST_MONGO_URI = 'mongodb://127.0.0.1:27017/aicms_phase2a_test';

function runMiddleware(mw, req) {
  return new Promise((resolve) => {
    mw(req, {}, (err) => resolve(err || null));
  });
}

describe('Phase 2A: Permissions Catalog & Authorization Middleware (Unit)', () => {
  it('defines legacy and NKTT roles without remapping legacy roles', () => {
    expect(LEGACY_ROLES).toEqual(['superadmin', 'admin', 'editor']);
    expect(NKTT_ROLES).toContain('principal');
    expect(NKTT_ROLES).toContain('hod');
    expect(NKTT_ROLES).toContain('department_editor');
    expect(ALL_ROLES).toEqual([...LEGACY_ROLES, ...NKTT_ROLES]);

    expect(getRoleScope('superadmin')).toBe('global');
    expect(getRoleScope('admin')).toBe('global');
    expect(getRoleScope('editor')).toBe('global');
    expect(getRoleScope('principal')).toBe('global');
    expect(getRoleScope('hod')).toBe('department');
    expect(getRoleScope('department_editor')).toBe('department');
  });

  it('preserves legacy role permission sets and applies grant/revoke overrides', () => {
    const superadminPerms = resolveUserPermissions({ role: 'superadmin' });
    expect(superadminPerms).toContain(PERMISSIONS.SITES_DELETE);
    expect(superadminPerms).toContain(PERMISSIONS.BLOCKS_EDIT_CODE);
    expect(superadminPerms).toContain(PERMISSIONS.DEPARTMENTS_CREATE);

    const adminPerms = resolveUserPermissions({ role: 'admin' });
    expect(adminPerms).toContain(PERMISSIONS.USERS_CREATE);
    expect(adminPerms).toContain(PERMISSIONS.PAGES_PUBLISH);
    expect(adminPerms).not.toContain(PERMISSIONS.SITES_DELETE);

    const editorPerms = resolveUserPermissions({ role: 'editor' });
    expect(editorPerms).toContain(PERMISSIONS.PAGES_UPDATE);
    expect(editorPerms).toContain(PERMISSIONS.PAGES_PUBLISH);
    expect(editorPerms).not.toContain(PERMISSIONS.PAGES_DELETE);
    expect(editorPerms).not.toContain(PERMISSIONS.USERS_CREATE);

    const deptEditorWithOverrides = {
      role: 'department_editor',
      permissionOverrides: {
        grant: [PERMISSIONS.PAGES_PUBLISH, 'invalid:perm'],
        revoke: [PERMISSIONS.PAGES_DUPLICATE]
      }
    };
    const resolved = resolveUserPermissions(deptEditorWithOverrides);
    expect(resolved).toContain(PERMISSIONS.PAGES_PUBLISH);
    expect(resolved).not.toContain(PERMISSIONS.PAGES_DUPLICATE);
    expect(resolved).not.toContain('invalid:perm');

    expect(hasPermission(deptEditorWithOverrides, PERMISSIONS.PAGES_PUBLISH)).toBe(true);
    expect(
      hasAnyPermission(deptEditorWithOverrides, [PERMISSIONS.SITES_DELETE, PERMISSIONS.PAGES_UPDATE])
    ).toBe(true);
    expect(
      hasAllPermissions(deptEditorWithOverrides, [PERMISSIONS.PAGES_UPDATE, PERMISSIONS.PAGES_PUBLISH])
    ).toBe(true);
    expect(
      hasAllPermissions(deptEditorWithOverrides, [PERMISSIONS.PAGES_UPDATE, PERMISSIONS.SITES_DELETE])
    ).toBe(false);
  });

  it('enforces requirePermission and requireAnyPermission middleware', async () => {
    const unauthErr = await runMiddleware(requirePermission(PERMISSIONS.PAGES_READ), {});
    expect(unauthErr?.statusCode).toBe(401);

    const deniedErr = await runMiddleware(requirePermission(PERMISSIONS.DEPARTMENTS_DELETE), {
      user: { role: 'department_editor' }
    });
    expect(deniedErr?.statusCode).toBe(403);

    const allowedErr = await runMiddleware(requirePermission(PERMISSIONS.PAGES_PUBLISH), {
      user: {
        role: 'department_editor',
        permissionOverrides: { grant: [PERMISSIONS.PAGES_PUBLISH], revoke: [] }
      }
    });
    expect(allowedErr).toBeNull();

    const anyErr = await runMiddleware(
      requireAnyPermission(PERMISSIONS.SITES_DELETE, PERMISSIONS.PAGES_READ),
      { user: { role: 'viewer' } }
    );
    expect(anyErr).toBeNull();
  });

  it('enforces requireDepartmentAccess for department-scoped roles while preserving global roles', async () => {
    const deptA = new mongoose.Types.ObjectId().toString();
    const deptB = new mongoose.Types.ObjectId().toString();

    expect(getUserDepartmentScope({ role: 'editor', departmentIds: [] })).toBeNull();
    expect(getUserDepartmentScope({ role: 'hod', departmentIds: [deptA] })).toEqual([deptA]);

    const legacyErr = await runMiddleware(requireDepartmentAccess('id'), {
      user: { role: 'editor', departmentIds: [] },
      params: { id: deptB }
    });
    expect(legacyErr).toBeNull();

    const ownDeptErr = await runMiddleware(requireDepartmentAccess('id'), {
      user: { role: 'department_editor', departmentIds: [deptA], primaryDepartmentId: null },
      params: { id: deptA }
    });
    expect(ownDeptErr).toBeNull();

    const otherDeptErr = await runMiddleware(requireDepartmentAccess('id'), {
      user: { role: 'department_editor', departmentIds: [deptA], primaryDepartmentId: null },
      params: { id: deptB }
    });
    expect(otherDeptErr?.statusCode).toBe(403);
  });

  it('builds auth context metadata accurately', () => {
    const ctx = getUserAuthContext({
      role: 'hod',
      permissionOverrides: { grant: [PERMISSIONS.AUDIT_READ], revoke: [] }
    });
    expect(ctx.role).toBe('hod');
    expect(ctx.isLegacyRole).toBe(false);
    expect(ctx.scope).toBe('department');
    expect(ctx.permissions).toEqual(
      expect.arrayContaining([...ROLE_PERMISSIONS.hod, PERMISSIONS.AUDIT_READ])
    );
  });
});

describe('Phase 2A: Integration & Regression Suite', () => {
  const app = createApp();
  let superadminToken;
  let adminToken;
  let editorToken;
  let deptEditorToken;
  let deptCs;
  let deptIt;
  let createdSite;
  let createdPage;
  let createdBlock;

  beforeAll(async () => {
    await mongoose.connect(TEST_MONGO_URI);
    await mongoose.connection.dropDatabase();

    const passwordHash = await bcrypt.hash('TestPass123!', 10);

    const seedRes = await seedDepartments();
    expect(seedRes.created).toBe(DEFAULT_NKTT_DEPARTMENTS.length);
    deptCs = await Department.findOne({ code: 'CS' }).lean();
    deptIt = await Department.findOne({ code: 'IT' }).lean();

    await User.create([
      {
        name: 'Legacy Superadmin',
        email: 'super@test.local',
        passwordHash,
        role: 'superadmin',
        active: true
      },
      {
        name: 'Legacy Admin',
        email: 'admin@test.local',
        passwordHash,
        role: 'admin',
        active: true
      },
      {
        name: 'Legacy Editor',
        email: 'editor@test.local',
        passwordHash,
        role: 'editor',
        active: true
      },
      {
        name: 'CS Dept Editor',
        email: 'cs.editor@test.local',
        passwordHash,
        role: 'department_editor',
        departmentIds: [deptCs._id],
        primaryDepartmentId: deptCs._id,
        permissionOverrides: {
          grant: [PERMISSIONS.PAGES_PUBLISH],
          revoke: [PERMISSIONS.PAGES_DUPLICATE]
        },
        active: true
      }
    ]);
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  it('seedDepartments is idempotent when run repeatedly', async () => {
    const second = await seedDepartments();
    expect(second.created).toBe(0);
    expect(second.existing).toBe(DEFAULT_NKTT_DEPARTMENTS.length);
  });

  it('Regression: login and /me preserve legacy fields and include permissions', async () => {
    const superLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'super@test.local', password: 'TestPass123!' });
    expect(superLogin.status).toBe(200);
    expect(superLogin.body.accessToken).toBeTruthy();
    expect(superLogin.body.user.role).toBe('superadmin');
    expect(superLogin.body.user.isLegacyRole).toBe(true);
    expect(superLogin.body.user.roleScope).toBe('global');
    expect(superLogin.body.user.permissions).toContain(PERMISSIONS.SITES_DELETE);
    superadminToken = superLogin.body.accessToken;

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@test.local', password: 'TestPass123!' });
    expect(adminLogin.status).toBe(200);
    expect(adminLogin.body.user.role).toBe('admin');
    expect(adminLogin.body.user.isLegacyRole).toBe(true);
    expect(adminLogin.body.user.permissions).toContain(PERMISSIONS.USERS_CREATE);
    adminToken = adminLogin.body.accessToken;

    const editorLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'editor@test.local', password: 'TestPass123!' });
    expect(editorLogin.status).toBe(200);
    expect(editorLogin.body.user.role).toBe('editor');
    expect(editorLogin.body.user.isLegacyRole).toBe(true);
    expect(editorLogin.body.user.permissions).toContain(PERMISSIONS.PAGES_PUBLISH);
    expect(editorLogin.body.user.permissions).not.toContain(PERMISSIONS.PAGES_DELETE);
    editorToken = editorLogin.body.accessToken;

    const deptLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'cs.editor@test.local', password: 'TestPass123!' });
    expect(deptLogin.status).toBe(200);
    expect(deptLogin.body.user.role).toBe('department_editor');
    expect(deptLogin.body.user.isLegacyRole).toBe(false);
    expect(deptLogin.body.user.roleScope).toBe('department');
    expect(deptLogin.body.user.departmentIds).toEqual([deptCs._id.toString()]);
    expect(deptLogin.body.user.primaryDepartmentId).toBe(deptCs._id.toString());
    expect(deptLogin.body.user.permissions).toContain(PERMISSIONS.PAGES_PUBLISH);
    expect(deptLogin.body.user.permissions).not.toContain(PERMISSIONS.PAGES_DUPLICATE);
    deptEditorToken = deptLogin.body.accessToken;

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${deptEditorToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.email).toBe('cs.editor@test.local');
    expect(meRes.body.user.passwordHash).toBeUndefined();
    expect(meRes.body.user.permissions).toContain(PERMISSIONS.PAGES_PUBLISH);
    expect(meRes.body.user.roleScope).toBe('department');
  });

  it('Departments API: CRUD for admin/superadmin and scoping for NKTT roles', async () => {
    const unauth = await request(app).get('/api/departments');
    expect(unauth.status).toBe(401);

    const listAdmin = await request(app)
      .get('/api/departments')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(listAdmin.status).toBe(200);
    expect(listAdmin.body.departments.length).toBe(DEFAULT_NKTT_DEPARTMENTS.length);

    const createRes = await request(app)
      .post('/api/departments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Biotechnology', code: 'biotech', description: 'Dept of Biotech' });
    expect(createRes.status).toBe(201);
    expect(createRes.body.department.code).toBe('BIOTECH');
    expect(createRes.body.department.slug).toBe('biotechnology');

    const dupRes = await request(app)
      .post('/api/departments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Biotech Dup', code: 'BIOTECH' });
    expect(dupRes.status).toBe(409);

    const patchRes = await request(app)
      .patch(`/api/departments/${createRes.body.department._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ description: 'Updated Biotech' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.department.description).toBe('Updated Biotech');

    // Department-scoped user sees only assigned department & cannot access IT or create
    const listScoped = await request(app)
      .get('/api/departments')
      .set('Authorization', `Bearer ${deptEditorToken}`);
    expect(listScoped.status).toBe(200);
    expect(listScoped.body.departments.map((d) => d.code)).toEqual(['CS']);

    const ownDetail = await request(app)
      .get(`/api/departments/${deptCs._id}`)
      .set('Authorization', `Bearer ${deptEditorToken}`);
    expect(ownDetail.status).toBe(200);

    const otherDetail = await request(app)
      .get(`/api/departments/${deptIt._id}`)
      .set('Authorization', `Bearer ${deptEditorToken}`);
    expect(otherDetail.status).toBe(403);

    const scopedCreate = await request(app)
      .post('/api/departments')
      .set('Authorization', `Bearer ${deptEditorToken}`)
      .send({ name: 'Blocked', code: 'BLK' });
    expect(scopedCreate.status).toBe(403);

    const delRes = await request(app)
      .delete(`/api/departments/${createRes.body.department._id}`)
      .set('Authorization', `Bearer ${superadminToken}`);
    expect(delRes.status).toBe(200);
  });

  it('Regression: Team Members workflow works identically for legacy accounts', async () => {
    const editorDenied = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${editorToken}`);
    expect(editorDenied.status).toBe(403);

    const listRes = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.users.length).toBeGreaterThanOrEqual(4);

    const inviteRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'New Team Editor',
        email: 'neweditor@test.local',
        password: 'Password123!',
        role: 'editor'
      });
    expect(inviteRes.status).toBe(201);
    expect(inviteRes.body.user.role).toBe('editor');

    const patchUserRes = await request(app)
      .patch(`/api/users/${inviteRes.body.user._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Renamed Team Editor', role: 'admin' });
    expect(patchUserRes.status).toBe(200);
    expect(patchUserRes.body.user.role).toBe('admin');
    expect(patchUserRes.body.user.name).toBe('Renamed Team Editor');
  });

  it('Regression: site creation, page editing, block editing, publishing, and public rendering', async () => {
    const siteRes = await request(app)
      .post('/api/sites')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'NKTT Test Site', domain: 'nktt-test.local' });
    expect(siteRes.status).toBe(201);
    createdSite = siteRes.body.site;

    // Grant legacy editor access to the test site (standard workflow)
    await User.updateOne({ email: 'editor@test.local' }, { $push: { siteIds: createdSite._id } });

    const pageRes = await request(app)
      .post(`/api/sites/${createdSite._id}/pages`)
      .set('Authorization', `Bearer ${editorToken}`)
      .send({ title: 'Home', path: '/' });
    expect(pageRes.status).toBe(201);
    createdPage = pageRes.body.page;
    expect(createdPage.status).toBe('draft');

    createdBlock = await Block.create({
      siteId: createdSite._id,
      type: 'hero',
      name: 'Hero Section',
      template: '<section><h1>{{heading}}</h1></section>',
      schema: [{ key: 'heading', label: 'Heading', type: 'text' }],
      content: { heading: 'Initial Heading' }
    });

    const attachRes = await request(app)
      .put(`/api/pages/${createdPage._id}/blocks`)
      .set('Authorization', `Bearer ${editorToken}`)
      .send({ blockIds: [createdBlock._id.toString()] });
    expect(attachRes.status).toBe(200);

    const editBlockRes = await request(app)
      .patch(`/api/blocks/${createdBlock._id}`)
      .set('Authorization', `Bearer ${editorToken}`)
      .send({ content: { heading: 'Updated NKTT Heading' } });
    expect(editBlockRes.status).toBe(200);
    expect(editBlockRes.body.block.content.heading).toBe('Updated NKTT Heading');

    // Draft page should return 404 publicly, 200 with preview token
    const draftPublicRes = await request(app).get(`/sites/${createdSite.domain}/`);
    expect(draftPublicRes.status).toBe(404);

    const previewRes = await request(app).get(
      `/sites/${createdSite.domain}/?preview=${createdSite.previewToken}`
    );
    expect(previewRes.status).toBe(200);
    expect(previewRes.text).toContain('Updated NKTT Heading');

    // Publish page
    const publishRes = await request(app)
      .post(`/api/pages/${createdPage._id}/publish`)
      .set('Authorization', `Bearer ${editorToken}`)
      .send({ note: 'Publish home' });
    expect(publishRes.status).toBe(200);
    expect(publishRes.body.page.status).toBe('published');

    // Public site rendering
    const publicRes = await request(app).get(`/sites/${createdSite.domain}/`);
    expect(publicRes.status).toBe(200);
    expect(publicRes.text).toContain('Updated NKTT Heading');

    const sitemapRes = await request(app).get(`/sites/${createdSite.domain}/sitemap.xml`);
    expect(sitemapRes.status).toBe(200);
    expect(sitemapRes.text).toContain('<urlset');

    const robotsRes = await request(app).get(`/sites/${createdSite.domain}/robots.txt`);
    expect(robotsRes.status).toBe(200);
    expect(robotsRes.text).toContain('Sitemap:');

    // Editor cannot soft-delete pages, admin can
    const editorDeleteRes = await request(app)
      .delete(`/api/pages/${createdPage._id}`)
      .set('Authorization', `Bearer ${editorToken}`);
    expect(editorDeleteRes.status).toBe(403);

    // Unpublish still works
    const unpublishRes = await request(app)
      .post(`/api/pages/${createdPage._id}/unpublish`)
      .set('Authorization', `Bearer ${editorToken}`);
    expect(unpublishRes.status).toBe(200);
    expect(unpublishRes.body.page.status).toBe('draft');
  });

  it('Regression: cloning endpoints enforce role, consent, and SSRF checks', async () => {
    vi.spyOn(cloneWorker, 'enqueueCloneJob').mockResolvedValue(undefined);

    const editorClone = await request(app)
      .post('/api/clone')
      .set('Authorization', `Bearer ${editorToken}`)
      .send({ url: 'https://example.com', consent: true });
    expect(editorClone.status).toBe(403);

    const noConsent = await request(app)
      .post('/api/clone')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ url: 'https://example.com', consent: false });
    expect(noConsent.status).toBe(400);

    const ssrfBlocked = await request(app)
      .post('/api/clone')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ url: 'http://10.0.0.1/', consent: true });
    expect(ssrfBlocked.status).toBe(400);

    const startRes = await request(app)
      .post('/api/clone')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ url: 'http://127.0.0.1:59999', siteName: 'Cloned Example', consent: true });
    expect(startRes.status).toBe(202);
    expect(startRes.body.jobId).toBeTruthy();
    expect(startRes.body.siteId).toBeTruthy();

    const jobRes = await request(app)
      .get(`/api/clone/${startRes.body.jobId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(jobRes.status).toBe(200);
    expect(jobRes.body.job.status).toBe('queued');

    const cancelRes = await request(app)
      .post(`/api/clone/${startRes.body.jobId}/cancel`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.job.status).toBe('cancelled');
  });
});
