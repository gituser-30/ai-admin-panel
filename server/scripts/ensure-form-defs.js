// Registers a FormDef for every form on the site's pages (idempotent).
// Usage: node scripts/ensure-form-defs.js [--dry-run]
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { Site } from '../src/models/Site.js';
import { ensureFormDefs } from '../src/services/forms/ensureFormDefs.js';

await mongoose.connect(env.MONGO_URI);
const sites = await Site.find(env.SITE_DOMAIN ? { domain: env.SITE_DOMAIN } : {}).select('_id domain').lean();
for (const s of sites) {
  console.log(s.domain, await ensureFormDefs(s._id, { dryRun: process.argv.includes('--dry-run') }));
}
await mongoose.disconnect();
