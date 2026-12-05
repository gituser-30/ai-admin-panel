import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { createApp } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Department } from '../src/models/Department.js';
import { Site } from '../src/models/Site.js';
import { Page } from '../src/models/Page.js';
import { Block } from '../src/models/Block.js';
import { seedDepartments } from '../src/utils/seedDepartments.js';

const TEST_MONGO_URI = 'mongodb://127.0.0.1:27017/aicms_phase2c_test';

async function signIn(app, email, password = 'TestPass123!') {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  expect(res.status).toBe(200);
  return res.body.accessToken;
}

describe('Phase 2C: Approval Workflow & Legacy Regression', () => {
  const app = createApp();

  let editorToken;
  let deptEditorCsToken;
  let hodCsToken;
  let reviewerToken;
  let viewerCsToken;

  let siteA;
  let deptCs;
  let deptIt;
  let pageCs;
  let pageIt;
  let pageLegacy;

  beforeAll(async () => {
    await mongoose.connect(TEST_MONGO_URI);
    await mongoose.connection.dropDatabase();

    await seedDepartments();
    deptCs = await Department.findOne({ code: 'CS' }).lean();
    deptIt = await Department.findOne({ code: 'IT' }).lean();

    const passwordHash = await bcrypt.hash('TestPass123!', 10);

    const owner = await User.create({
      name: 'Super',
      email: 'super2c@test.local',
      passwordHash,
      role: 'superadmin',
      active: true
    });

    siteA = await Site.create({
      name: 'NKTT 2C',
      domain: 'nktt-2c.local',
      ownerId: owner._id,
      previewToken: 'prev-2c'
    });

    await User.create([
      {
        name: 'Legacy Editor',
        email: 'editor2c@test.local',
        passwordHash,
        role: 'editor',
        siteIds: [siteA._id],
        active: true
      },
      {
        name: 'CS Dept Editor',
        email: 'cseditor2c@test.local',
        passwordHash,
        role: 'department_editor',
        siteIds: [siteA._id],
        departmentIds: [deptCs._id],
        primaryDepartmentId: deptCs._id,
        active: true
      },
      {
        name: 'CS HOD',
        email: 'cshod2c@test.local',
        passwordHash,
        role: 'hod',
        siteIds: [siteA._id],
        departmentIds: [deptCs._id],
        primaryDepartmentId: deptCs._id,
        active: true
      },
      {
        name: 'Global Reviewer',
        email: 'reviewer2c@test.local',
        passwordHash,
        role: 'reviewer',
        siteIds: [siteA._id],
        active: true
      },
      {
        name: 'CS Viewer',
        email: 'viewer2c@test.local',
        passwordHash,
        role: 'viewer',
        siteIds: [siteA._id],
        departmentIds: [deptCs._id],
        primaryDepartmentId: deptCs._id,
        active: true
      }
    ]);

    const blockCs = await Block.create({
      siteId: siteA._id,
      type: 'hero',
      name: 'CS Block',
      template: '<section><h1>{{heading}}</h1></section>',
      content: { heading: 'CS Department' }
    });

    pageCs = await Page.create({
      siteId: siteA._id,
      departmentId: deptCs._id,
      title: 'CS Page',
      slug: 'cs',
      path: '/cs',
      status: 'draft',
      blockIds: [blockCs._id]
    });

    pageIt = await Page.create({
      siteId: siteA._id,
      departmentId: deptIt._id,
      title: 'IT Page',
      slug: 'it',
      path: '/it',
      status: 'draft'
    });

    pageLegacy = await Page.create({
      siteId: siteA._id,
      departmentId: null,
      title: 'Legacy Home',
      slug: 'home',
      path: '/',
      status: 'draft',
      blockIds: [blockCs._id]
    });

    editorToken = await signIn(app, 'editor2c@test.local');
    deptEditorCsToken = await signIn(app, 'cseditor2c@test.local');
    hodCsToken = await signIn(app, 'cshod2c@test.local');
    reviewerToken = await signIn(app, 'reviewer2c@test.local');
    viewerCsToken = await signIn(app, 'viewer2c@test.local');
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  it('supports submit-review, department-scoped approval queue, approve+publish, and reject', async () => {
    // Viewer cannot submit or approve
    expect(
      (
        await request(app)
          .post(`/api/pages/${pageCs._id}/submit-review`)
          .set('Authorization', `Bearer ${viewerCsToken}`)
          .send({ note: 'Please check' })
      ).status
    ).toBe(403);

    // Department editor submits CS page for review
    const submitRes = await request(app)
      .post(`/api/pages/${pageCs._id}/submit-review`)
      .set('Authorization', `Bearer ${deptEditorCsToken}`)
      .send({ note: 'Ready for HOD review' });
    expect(submitRes.status).toBe(201);
    expect(submitRes.body.page.approvalStatus).toBe('pending_review');
    expect(submitRes.body.approval.status).toBe('pending');

    // Department editor cannot approve or reject
    expect(
      (
        await request(app)
          .post(`/api/pages/${pageCs._id}/approve`)
          .set('Authorization', `Bearer ${deptEditorCsToken}`)
          .send({ publish: true })
      ).status
    ).toBe(403);

    // HOD sees CS approval in queue, cannot approve IT page
    const hodQueue = await request(app)
      .get(`/api/sites/${siteA._id}/approvals?status=pending`)
      .set('Authorization', `Bearer ${hodCsToken}`);
    expect(hodQueue.status).toBe(200);
    expect(hodQueue.body.approvals.length).toBe(1);
    expect(hodQueue.body.approvals[0].entityId._id).toBe(pageCs._id.toString());

    expect(
      (
        await request(app)
          .post(`/api/pages/${pageIt._id}/approve`)
          .set('Authorization', `Bearer ${hodCsToken}`)
          .send({ publish: true })
      ).status
    ).toBe(403);

    // Draft/pending_review page is not publicly visible before approval+publish
    expect((await request(app).get(`/sites/${siteA.domain}/cs`)).status).toBe(404);

    // HOD approves and publishes CS page
    const approveRes = await request(app)
      .post(`/api/pages/${pageCs._id}/approve`)
      .set('Authorization', `Bearer ${hodCsToken}`)
      .send({ note: 'Looks good', publish: true });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.page.approvalStatus).toBe('approved');
    expect(approveRes.body.page.status).toBe('published');
    expect(approveRes.body.approval.status).toBe('approved');
    expect(approveRes.body.approval.publishedOnApprove).toBe(true);
    expect(approveRes.body.version).toBeTruthy();

    // Now publicly visible
    const pubCs = await request(app).get(`/sites/${siteA.domain}/cs`);
    expect(pubCs.status).toBe(200);
    expect(pubCs.text).toContain('CS Department');

    // Global reviewer can reject IT page
    const rejectRes = await request(app)
      .post(`/api/pages/${pageIt._id}/reject`)
      .set('Authorization', `Bearer ${reviewerToken}`)
      .send({ note: 'Needs updated syllabus' });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.page.approvalStatus).toBe('rejected');
    expect(rejectRes.body.page.reviewNote).toBe('Needs updated syllabus');
  });

  it('Regression: legacy editor still publishes directly without approval and public rendering works', async () => {
    const pubRes = await request(app)
      .post(`/api/pages/${pageLegacy._id}/publish`)
      .set('Authorization', `Bearer ${editorToken}`)
      .send({ note: 'Direct legacy publish' });
    expect(pubRes.status).toBe(200);
    expect(pubRes.body.page.status).toBe('published');

    const liveRes = await request(app).get(`/sites/${siteA.domain}/`);
    expect(liveRes.status).toBe(200);
    expect(liveRes.text).toContain('CS Department');
  });
});
