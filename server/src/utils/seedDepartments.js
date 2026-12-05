import path from 'path';
import { fileURLToPath } from 'url';
import { connectDB } from '../config/db.js';
import { Department } from '../models/Department.js';
import { logger } from './logger.js';

export const DEFAULT_NKTT_DEPARTMENTS = [
  { code: 'ADMIN', name: 'Administration', slug: 'administration', order: 1 },
  { code: 'IQAC', name: 'IQAC', slug: 'iqac', order: 2 },
  { code: 'CS', name: 'Computer Science', slug: 'computer-science', order: 3 },
  { code: 'IT', name: 'Information Technology', slug: 'information-technology', order: 4 },
  { code: 'COM', name: 'Commerce', slug: 'commerce', order: 5 },
  { code: 'MGMT', name: 'Management Studies', slug: 'management-studies', order: 6 },
  { code: 'ARTS', name: 'Arts & Humanities', slug: 'arts-humanities', order: 7 },
  { code: 'SCI', name: 'Science', slug: 'science', order: 8 },
  { code: 'LIB', name: 'Library', slug: 'library', order: 9 },
  { code: 'EXAM', name: 'Examinations', slug: 'examinations', order: 10 },
  { code: 'SPORTS', name: 'Sports & Cultural', slug: 'sports-cultural', order: 11 },
  { code: 'PLACEMENT', name: 'Training & Placement', slug: 'training-placement', order: 12 }
];

/**
 * Idempotently seeds default NKTT departments without overwriting existing records.
 */
export async function seedDepartments({ siteId = null, departments = DEFAULT_NKTT_DEPARTMENTS } = {}) {
  let created = 0;
  let existing = 0;

  for (const dept of departments) {
    const code = dept.code.toUpperCase().trim();
    const slug = dept.slug.toLowerCase().trim();
    const res = await Department.updateOne(
      { siteId, code },
      {
        $setOnInsert: {
          siteId,
          name: dept.name.trim(),
          code,
          slug,
          description: dept.description || '',
          order: dept.order ?? 0,
          active: dept.active ?? true
        }
      },
      { upsert: true }
    );

    if (res.upsertedCount > 0) {
      created += 1;
    } else {
      existing += 1;
    }
  }

  return { created, existing, total: departments.length };
}

const isMainModule =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainModule) {
  connectDB()
    .then(async () => {
      const result = await seedDepartments();
      logger.info(result, 'Seeded NKTT departments');
      process.exit(0);
    })
    .catch((err) => {
      logger.error({ err }, 'Department seed failed');
      process.exit(1);
    });
}
