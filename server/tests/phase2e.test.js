import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { createApp } from '../src/app.js';
import { PERMISSIONS } from '../src/config/permissions.js';
import { User } from '../src/models/User.js';
import { Department } from '../src/models/Department.js';
import { Site } from '../src/models/Site.js';
import { Page } from '../src/models/Page.js';
import { Block } from '../src/models/Block.js';
import { seedDepartments } from '../src/utils/seedDepartments.js';

const TEST_MONGO_URI = 'mongodb://127.0.0.1:27017/aicms_phase2e_test';

async function signInWithUser(app, email, password = 'TestPass123!') {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  expect(res.status).toBe(200);
  return res.body;
}

describe('Phase 2E: Role-by-Role UI Permission & Direct API Verification', () => {
  const app = createApp();

  let superAuth;
  let adminAuth;
  let editorAuth;
  let principalAuth;
  let reviewerAuth;
  let hodCsAuth;
  let deptAdminCsAuth;
  let deptEditorCsAuth;
  let facultyCsAuth;
  let viewerCsAuth;

  let site;
  let deptCs;
  let deptIt;
  let pageCs;
  let pageIt;
  let pageGlobal;
  let blockCs;
  let blockIt;

  beforeAll(async () => {
    await mongoose.connect(TEST_MONGO_URI);
    await mongoose.connection.dropDatabase();

    await seedDepartments();
    deptCs = await Department.findOne({ code: 'CS' }).lean();
    deptIt = await Department.findOne({ code: 'IT' }).lean();

    const passwordHash = await bcrypt.hash('TestPass123!', 10);

    const owner = await User.create({
      name: 'Superadmin',
      email: 'super2e@test.local',
      passwordHash,
      role: 'superadmin',
      active: true
    });

    site = await Site.create({
      name: 'NKTT 2E',
      domain: 'nktt-2e.local',
      ownerId: owner._id,
      previewToken: 'prev-2e'
    });

    await User.create([
      {
        name: 'Admin',
        email: 'admin2e@test.local',
        passwordHash,
        role: 'admin',
        siteIds: [site._id],
        active: true
      },
      {
        name: 'Editor',
        email: 'editor2e@test.local',
        passwordHash,
        role: 'editor',
        siteIds: [site._id],
        active: true
      },
      {
        name: 'Principal',
        email: 'principal2e@test.local',
        passwordHash,
        role: 'principal',
        siteIds: [site._id],
        active: true
      },
      {
        name: 'Reviewer',
        email: 'reviewer2e@test.local',
        passwordHash,
        role: 'reviewer',
        siteIds: [site._id],
        active: true
      },
      {
        name: 'CS HOD',
        email: 'hod2e@test.local',
        passwordHash,
        role: 'hod',
        siteIds: [site._id],
        departmentIds: [deptCs._id],
        primaryDepartmentId: deptCs._id,
        active: true
      },
      {
        name: 'CS Dept Admin',
        email: 'deptadmin2e@test.local',
        passwordHash,
        role: 'department_admin',
        siteIds: [site._id],
        departmentIds: [deptCs._id],
        primaryDepartmentId: deptCs._id,
        active: true
      },
      {
        name: 'CS Dept Editor',
        email: 'depteditor2e@test.local',
        passwordHash,
        role: 'department_editor',
        siteIds: [site._id],
        departmentIds: [deptCs._id],
        primaryDepartmentId: deptCs._id,
        active: true
      },
      {
        name: 'CS Faculty',
        email: 'faculty2e@test.local',
        passwordHash,
        role: 'faculty',
        siteIds: [site._id],
        departmentIds: [deptCs._id],
        primaryDepartmentId: deptCs._id,
        active: true
      },
      {
        name: 'CS Viewer',
        email: 'viewer2e@test.local',
        passwordHash,
        role: 'viewer',
        siteIds: [site._id],
        departmentIds: [deptCs._id],
        primaryDepartmentId: deptCs._id,
        active: true
      }
    ]);

    blockCs = await Block.create({
      siteId: site._id,
      type: 'hero',
      name: 'CS Block',
      template: '<section><h1>{{heading}}</h1></section>',
      content: { heading: 'CS' }
    });

    blockIt = await Block.create({
      siteId: site._id,
      type: 'hero',
      name: 'IT Block',
      template: '<section><h1>{{heading}}</h1></section>',
      content: { heading: 'IT' }
    });

    pageCs = await Page.create({
      siteId: site._id,
      departmentId: deptCs._id,
      title: 'CS Home',
      slug: 'cs',
      path: '/cs',
      status: 'draft',
      blockIds: [blockCs._id]
    });

    pageIt = await Page.create({
      siteId: site._id,
      departmentId: deptIt._id,
      title: 'IT Home',
      slug: 'it',
      path: '/it',
      status: 'draft',
      blockIds: [blockIt._id]
    });

    pageGlobal = await Page.create({
      siteId: site._id,
      departmentId: null,
      title: 'College Home',
      slug: 'home',
      path: '/',
      status: 'draft',
      blockIds: [blockCs._id]
    });

    superAuth = await signInWithUser(app, 'super2e@test.local');
    adminAuth = await signInWithUser(app, 'admin2e@test.local');
    editorAuth = await signInWithUser(app, 'editor2e@test.local');
    principalAuth = await signInWithUser(app, 'principal2e@test.local');
    reviewerAuth = await signInWithUser(app, 'reviewer2e@test.local');
    hodCsAuth = await signInWithUser(app, 'hod2e@test.local');
    deptAdminCsAuth = await signInWithUser(app, 'deptadmin2e@test.local');
    deptEditorCsAuth = await signInWithUser(app, 'depteditor2e@test.local');
    facultyCsAuth = await signInWithUser(app, 'faculty2e@test.local');
    viewerCsAuth = await signInWithUser(app, 'viewer2e@test.local');
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  it('Teachers (faculty) & department_editor: scoped edit + submit-review, blocked from publish/delete/other depts', async () => {
    for (const auth of [facultyCsAuth, deptEditorCsAuth]) {
      expect(auth.user.permissions).toContain(PERMISSIONS.PAGES_UPDATE);
      expect(auth.user.permissions).toContain(PERMISSIONS.PAGES_SUBMIT_REVIEW);
      expect(auth.user.permissions).not.toContain(PERMISSIONS.PAGES_PUBLISH);
      expect(auth.user.permissions).not.toContain(PERMISSIONS.PAGES_DELETE);
      expect(auth.user.roleScope).toBe('department');

      // Can edit CS block & submit CS page for review
      expect(
        (
          await request(app)
            .patch(`/api/blocks/${blockCs._id}`)
            .set('Authorization', `Bearer ${auth.accessToken}`)
            .send({ content: { heading: `Updated by ${auth.user.role}` } })
        ).status
      ).toBe(200);

      expect(
        (
          await request(app)
            .post(`/api/pages/${pageCs._id}/submit-review`)
            .set('Authorization', `Bearer ${auth.accessToken}`)
            .send({ note: 'Review please' })
        ).status
      ).toBe(201);

      // Direct API cannot bypass publish, delete, or other department / global pages
      expect(
        (
          await request(app)
            .post(`/api/pages/${pageCs._id}/publish`)
            .set('Authorization', `Bearer ${auth.accessToken}`)
        ).status
      ).toBe(403);
      expect(
        (
          await request(app)
            .delete(`/api/pages/${pageCs._id}`)
            .set('Authorization', `Bearer ${auth.accessToken}`)
        ).status
      ).toBe(403);
      expect(
        (
          await request(app)
            .patch(`/api/blocks/${blockIt._id}`)
            .set('Authorization', `Bearer ${auth.accessToken}`)
            .send({ content: { heading: 'Hack' } })
        ).status
      ).toBe(403);
      expect(
        (
          await request(app)
            .get(`/api/pages/${pageGlobal._id}`)
            .set('Authorization', `Bearer ${auth.accessToken}`)
        ).status
      ).toBe(403);
    }
  });

  it('HOD & department_admin: review/approve only their department submissions', async () => {
    for (const auth of [hodCsAuth, deptAdminCsAuth]) {
      expect(auth.user.permissions).toContain(PERMISSIONS.PAGES_APPROVE);
      expect(auth.user.permissions).toContain(PERMISSIONS.PAGES_PUBLISH);
      expect(auth.user.roleScope).toBe('department');

      const queue = await request(app)
        .get(`/api/sites/${site._id}/approvals`)
        .set('Authorization', `Bearer ${auth.accessToken}`);
      expect(queue.status).toBe(200);
      expect(queue.body.approvals.every((a) => a.departmentId === deptCs._id.toString())).toBe(true);

      // Can approve CS page, blocked on IT page
      expect(
        (
          await request(app)
            .post(`/api/pages/${pageCs._id}/approve`)
            .set('Authorization', `Bearer ${auth.accessToken}`)
            .send({ publish: false })
        ).status
      ).toBe(200);
      expect(
        (
          await request(app)
            .post(`/api/pages/${pageIt._id}/approve`)
            .set('Authorization', `Bearer ${auth.accessToken}`)
            .send({ publish: false })
        ).status
      ).toBe(403);
    }
  });

  it('Principal & reviewer: global approval permissions match matrix', async () => {
    expect(principalAuth.user.permissions).toContain(PERMISSIONS.PAGES_APPROVE);
    expect(principalAuth.user.permissions).toContain(PERMISSIONS.PAGES_DELETE);
    expect(reviewerAuth.user.permissions).toContain(PERMISSIONS.PAGES_APPROVE);
    expect(reviewerAuth.user.permissions).not.toContain(PERMISSIONS.PAGES_CREATE);

    expect(
      (
        await request(app)
          .post(`/api/pages/${pageIt._id}/approve`)
          .set('Authorization', `Bearer ${reviewerAuth.accessToken}`)
          .send({ publish: true })
      ).status
    ).toBe(200);

    expect(
      (
        await request(app)
          .post(`/api/sites/${site._id}/pages`)
          .set('Authorization', `Bearer ${reviewerAuth.accessToken}`)
          .send({ title: 'Blocked', path: '/blocked' })
      ).status
    ).toBe(403);

    expect(
      (
        await request(app)
          .get(`/api/sites/${site._id}/approvals`)
          .set('Authorization', `Bearer ${principalAuth.accessToken}`)
      ).status
    ).toBe(200);
  });

  it('Viewer remains strictly read-only', async () => {
    expect(viewerCsAuth.user.permissions).toContain(PERMISSIONS.PAGES_READ);
    expect(viewerCsAuth.user.permissions).not.toContain(PERMISSIONS.PAGES_UPDATE);
    expect(viewerCsAuth.user.permissions).not.toContain(PERMISSIONS.PAGES_SUBMIT_REVIEW);

    expect(
      (
        await request(app)
          .get(`/api/pages/${pageCs._id}`)
          .set('Authorization', `Bearer ${viewerCsAuth.accessToken}`)
      ).status
    ).toBe(200);
    expect(
      (
        await request(app)
          .patch(`/api/blocks/${blockCs._id}`)
          .set('Authorization', `Bearer ${viewerCsAuth.accessToken}`)
          .send({ content: { heading: 'No' } })
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .post(`/api/pages/${pageCs._id}/submit-review`)
          .set('Authorization', `Bearer ${viewerCsAuth.accessToken}`)
      ).status
    ).toBe(403);
  });

  it('Legacy superadmin, admin, and editor workflows remain unchanged', async () => {
    expect(superAuth.user.isLegacyRole).toBe(true);
    expect(adminAuth.user.isLegacyRole).toBe(true);
    expect(editorAuth.user.isLegacyRole).toBe(true);

    // Editor publishes global page directly & public site renders it
    const pub = await request(app)
      .post(`/api/pages/${pageGlobal._id}/publish`)
      .set('Authorization', `Bearer ${editorAuth.accessToken}`)
      .send({ note: 'Legacy direct publish' });
    expect(pub.status).toBe(200);

    const live = await request(app).get(`/sites/${site.domain}/`);
    expect(live.status).toBe(200);

    // Admin manages Team Members
    const users = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${adminAuth.accessToken}`);
    expect(users.status).toBe(200);
  });
});
