import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { Site } from '../src/models/Site.js';
import { Page } from '../src/models/Page.js';
import { FormDef } from '../src/models/FormDef.js';
import { FormSubmission } from '../src/models/FormSubmission.js';
import { ensureFormDefs } from '../src/services/forms/ensureFormDefs.js';
import { Block } from '../src/models/Block.js';

const app = createApp();
let site, page, form;

beforeAll(async () => {
  await mongoose.connect('mongodb://127.0.0.1:27017/aicms_public_api_test');
  await mongoose.connection.dropDatabase();
  site = await Site.create({ name: 'API College', domain: 'api.test', ownerId: new mongoose.Types.ObjectId() });
  page = await Page.create({ siteId: site._id, title: 'Contact', slug: 'contact', path: '/contact', status: 'published' });
  form = await FormDef.create({ siteId: site._id, name: 'Contact Us', fields: [{ name: 'name', label: 'Name' }, { name: 'email', label: 'Email' }] });
});
afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

const submit = (body) => request(app).post(`/api/public/sites/${site._id}/forms/submit`).send(body);

describe('public form endpoint', () => {
  it('stores only fields of the existing FormDef and creates nothing', async () => {
    const res = await submit({ formId: String(form._id), data: { name: 'Asha', email: 'a@b.c', 'x" onfocus="alert(1)': 'boom', extra: 'no' } });
    expect(res.status).toBe(200);
    const saved = await FormSubmission.findOne({ formId: form._id }).lean();
    expect(Object.keys(saved.data).sort()).toEqual(['_pagePath', 'email', 'name']);
    expect(await FormDef.countDocuments({ siteId: site._id })).toBe(1);
    expect((await FormDef.findById(form._id)).fields).toHaveLength(2);
  });

  it('rejects unknown forms, bad ids, empty data and oversized bodies', async () => {
    expect((await submit({ formName: 'Invented', data: { a: 'b' } })).status).toBe(404);
    expect((await request(app).post('/api/public/sites/not-an-id/forms/submit').send({ data: { a: 1 } })).status).toBe(404);
    expect((await submit({ formId: String(form._id), data: { zzz: 'q' } })).status).toBe(400);
    const big = await submit({ formId: String(form._id), data: { name: 'x'.repeat(200_000) } });
    expect(big.status).toBe(413);
  });

  it('finds forms by name, as the page script sends them', async () => {
    expect((await submit({ formName: 'Contact Us', data: { name: 'B' } })).status).toBe(200);
  });
});

describe('likes', () => {
  it('counts atomically, caps keys, and ignores unpublished pages', async () => {
    const url = `/api/public/pages/${page._id}/like`;
    expect((await request(app).post(url).send({ itemId: 'a', initialCount: 10 })).body.likes).toBe(11);
    expect((await request(app).post(url).send({ itemId: 'a', initialCount: 999 })).body.likes).toBe(12);
    expect((await request(app).post(url).send({ itemId: 'a', action: 'unlike' })).body.likes).toBe(11);
    for (let i = 0; i < 49; i += 1) await request(app).post(url).send({ itemId: `k${i}` });
    expect((await request(app).post(url).send({ itemId: 'one-too-many' })).status).toBe(400);
    const draft = await Page.create({ siteId: site._id, title: 'D', slug: 'd', path: '/d', status: 'draft' });
    expect((await request(app).post(`/api/public/pages/${draft._id}/like`).send({})).status).toBe(404);
    expect((await request(app).get('/api/public/pages/zzz/likes')).status).toBe(404);
  });
});

describe('ensureFormDefs script logic', () => {
  it('registers forms found in block templates', async () => {
    const b = await Block.create({ siteId: site._id, name: 'Contact Form', type: 'form', template: '<form><h2>Inquiry</h2><input name="fullname"><textarea name="message"></textarea><input type="hidden" name="_token"></form>' });
    await Page.updateOne({ _id: page._id }, { blockIds: [b._id] });
    expect(await ensureFormDefs(site._id)).toMatchObject({ created: 1 });
    const def = await FormDef.findOne({ siteId: site._id, name: 'Inquiry' });
    expect(def.fields.map((f) => f.name)).toEqual(['fullname', 'message']);
    expect(await ensureFormDefs(site._id)).toMatchObject({ created: 0, extended: 0 });
  });
});

describe('clone switch', () => {
  it('answers 404 for /api/clone when cloning is off and exposes /api/config', async () => {
    const was = env.CLONE_ENABLED;
    env.CLONE_ENABLED = false;
    try {
      expect((await request(app).get('/api/clone/jobs')).status).toBe(404);
      expect((await request(app).get('/api/config')).body.cloneEnabled).toBe(false);
    } finally {
      env.CLONE_ENABLED = was;
    }
  });
});
