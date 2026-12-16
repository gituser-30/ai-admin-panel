import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../../src/config/env.js';
import { createApp } from '../../src/app.js';
import { User } from '../../src/models/User.js';
import { Site } from '../../src/models/Site.js';
import { Department } from '../../src/models/Department.js';

/** The real application, so these tests also cover its middleware. */
export const makeApp = () => createApp();

export async function connectTestDb(name) {
  await mongoose.connect(`mongodb://127.0.0.1:27017/${name}`);
  await mongoose.connection.dropDatabase();
}

export async function disconnectTestDb() {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
}

let counter = 0;
export async function makeUser({ role = 'editor', siteIds = [], departmentIds = [], password = 'Passw0rd!x', extra = {} } = {}) {
  counter += 1;
  const user = await User.create({
    name: `U${counter}`,
    email: `u${counter}-${Date.now()}@test.local`,
    passwordHash: await bcrypt.hash(password, 4),
    role,
    siteIds,
    departmentIds,
    primaryDepartmentId: departmentIds[0] || null,
    ...extra
  });
  return { user, password };
}

export function tokenFor(user) {
  return jwt.sign({ sub: user._id.toString(), role: user.role, tv: user.tokenVersion ?? 0 }, env.JWT_SECRET, { expiresIn: '1h' });
}

export const bearer = (user) => ({ Authorization: `Bearer ${tokenFor(user)}` });

export async function makeSiteAndDept() {
  const owner = await User.create({ name: 'o', email: `o${Date.now()}@t.local`, passwordHash: 'x', role: 'superadmin' });
  const site = await Site.create({ name: 'S', domain: `s${Date.now()}.test`, ownerId: owner._id });
  const deptA = await Department.create({ siteId: site._id, name: 'A', code: 'A', slug: 'a' });
  const deptB = await Department.create({ siteId: site._id, name: 'B', code: 'B', slug: 'b' });
  return { site, deptA, deptB, owner };
}
