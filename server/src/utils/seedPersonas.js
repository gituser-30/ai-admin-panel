import bcrypt from 'bcryptjs';
import { connectDB } from '../config/db.js';
import { User } from '../models/User.js';
import { Site } from '../models/Site.js';
import { Department } from '../models/Department.js';
import { Page } from '../models/Page.js';
import { Block } from '../models/Block.js';
import { Collection } from '../models/Collection.js';
import { CollectionItem } from '../models/CollectionItem.js';
import { FormDef } from '../models/FormDef.js';
import { logger } from './logger.js';
import { env } from '../config/env.js';
import { assertSeedAllowed } from './seedGuard.js';

export async function seedEditorPersonas() {
  assertSeedAllowed(env, { password: 'EditorTest123!' });
  await connectDB();

  const site = await Site.findOneAndUpdate(
    { domain: 'benchmark.aicms.local' },
    {
      name: 'Benchmark College Site',
      domain: 'benchmark.aicms.local',
      sourceUrl: 'https://benchmark.aicms.local',
      status: 'ready'
    },
    { upsert: true, new: true }
  );

  const [deptCommerce, deptScience] = await Promise.all([
    Department.findOneAndUpdate(
      { siteId: site._id, slug: 'commerce' },
      { $set: { siteId: site._id, name: 'Commerce', code: 'commerce', slug: 'commerce' } },
      { upsert: true, new: true }
    ),
    Department.findOneAndUpdate(
      { siteId: site._id, slug: 'science' },
      { $set: { siteId: site._id, name: 'Science', code: 'science', slug: 'science' } },
      { upsert: true, new: true }
    )
  ]);

  const passwordHash = await bcrypt.hash('EditorTest123!', 10);

  const personas = [
    {
      name: 'E1 Office Clerk',
      email: 'e1.clerk@aicms.local',
      role: 'editor',
      siteIds: [site._id]
    },
    {
      name: 'E2 Dept Coordinator',
      email: 'e2.coordinator@aicms.local',
      role: 'department_editor',
      siteIds: [site._id],
      departmentIds: [deptCommerce._id],
      primaryDepartmentId: deptCommerce._id
    },
    {
      name: 'E3 Content Marketing',
      email: 'e3.marketing@aicms.local',
      role: 'admin',
      siteIds: [site._id]
    },
    {
      name: 'E4 Student Volunteer',
      email: 'e4.volunteer@aicms.local',
      role: 'faculty',
      siteIds: [site._id],
      departmentIds: [deptCommerce._id],
      primaryDepartmentId: deptCommerce._id
    },
    {
      name: 'E5 Senior Admin',
      email: 'e5.senior@aicms.local',
      role: 'superadmin',
      siteIds: [site._id]
    }
  ];

  const users = {};
  for (const p of personas) {
    users[p.email] = await User.findOneAndUpdate(
      { email: p.email },
      { ...p, passwordHash, active: true },
      { upsert: true, new: true }
    );
  }

  const block = await Block.create({
    siteId: site._id,
    type: 'section',
    name: 'Academic Year Notice',
    template: '<section><h2>{{text_1}}</h2><p>{{text_2}}</p></section>',
    schema: [
      { key: 'text_1', label: 'Heading', type: 'text' },
      { key: 'text_2', label: 'Body', type: 'textarea' }
    ],
    content: {
      text_1: 'Admissions 2025-26',
      text_2: 'Welcome to Commerce Department for 2025-26.'
    }
  });

  await Promise.all([
    Page.findOneAndUpdate(
      { siteId: site._id, path: '/commerce' },
      {
        siteId: site._id,
        departmentId: deptCommerce._id,
        title: 'Commerce Department',
        slug: 'commerce',
        path: '/commerce',
        status: 'published',
        blockIds: [block._id]
      },
      { upsert: true, new: true }
    ),
    Page.findOneAndUpdate(
      { siteId: site._id, path: '/science' },
      {
        siteId: site._id,
        departmentId: deptScience._id,
        title: 'Science Department',
        slug: 'science',
        path: '/science',
        status: 'published',
        blockIds: []
      },
      { upsert: true, new: true }
    )
  ]);

  const col = await Collection.findOneAndUpdate(
    { siteId: site._id, slug: 'notices' },
    { siteId: site._id, name: 'Notices', slug: 'notices', departmentId: deptCommerce._id },
    { upsert: true, new: true }
  );

  await CollectionItem.findOneAndUpdate(
    { collectionId: col._id, slug: 'welcome-notice' },
    {
      collectionId: col._id,
      siteId: site._id,
      departmentId: deptCommerce._id,
      slug: 'welcome-notice',
      data: { title: 'Exam Timetable 2025-26', description: 'Check schedule' },
      status: 'published'
    },
    { upsert: true, new: true }
  );

  await FormDef.findOneAndUpdate(
    { siteId: site._id, name: 'Enquiry Form' },
    {
      siteId: site._id,
      name: 'Enquiry Form',
      emailTo: ['office@aicms.local'],
      fields: [
        { name: 'name', label: 'Name', type: 'text', required: true },
        { name: 'message', label: 'Message', type: 'textarea', required: true }
      ]
    },
    { upsert: true, new: true }
  );

  logger.info('Seeded E1-E5 editor personas and benchmark site');
  return { site, users, deptCommerce, deptScience };
}

if (process.argv[1]?.endsWith('seedPersonas.js')) {
  seedEditorPersonas()
    .then(() => process.exit(0))
    .catch((err) => {
      logger.error({ err }, 'Persona seed failed');
      process.exit(1);
    });
}
