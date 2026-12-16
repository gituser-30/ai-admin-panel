import bcrypt from 'bcryptjs';
import { connectDB } from '../config/db.js';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { logger } from './logger.js';
import { assertSeedAllowed } from './seedGuard.js';

async function seed() {
  assertSeedAllowed(env);
  await connectDB();

  const existing = await User.findOne({ email: env.SEED_ADMIN_EMAIL.toLowerCase() });
  if (existing) {
    logger.info({ email: existing.email }, 'Superadmin already exists');
    process.exit(0);
  }

  const passwordHash = await bcrypt.hash(env.SEED_ADMIN_PASSWORD, 12);
  const user = await User.create({
    name: env.SEED_ADMIN_NAME,
    email: env.SEED_ADMIN_EMAIL.toLowerCase(),
    passwordHash,
    role: 'superadmin',
    active: true
  });

  logger.info({ email: user.email, role: user.role }, 'Created initial superadmin user');
  process.exit(0);
}

seed().catch((err) => {
  logger.error({ err }, 'Seed failed');
  process.exit(1);
});
