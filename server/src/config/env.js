import dotenv from 'dotenv';
import { z } from 'zod';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const DEV_JWT_SECRET = 'dev-jwt-secret-change-in-production-32ch';
const DEV_JWT_REFRESH_SECRET = 'dev-refresh-secret-change-in-production-32';

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    PORT: z.coerce.number().int().positive().default(5000),
    MONGO_URI: z.string().min(1).default('mongodb://localhost:27017/aicms'),
    REDIS_URL: z.string().optional().default(''),
    JWT_SECRET: z.string().min(16).default(DEV_JWT_SECRET),
    JWT_REFRESH_SECRET: z.string().min(16).default(DEV_JWT_REFRESH_SECRET),
    COOKIE_SECURE: z
      .enum(['true', 'false', 'auto'])
      .optional()
      .default('auto'),
    CORS_ORIGINS: z.string().optional().default(''),
    GROQ_API_KEY: z.string().optional().default(''),
    GROQ_MODEL: z.string().optional().default('openai/gpt-oss-20b'),
    STORAGE_DRIVER: z.enum(['local']).default('local'),
    PUBLIC_BASE_URL: z.string().default('http://localhost:5000'),
    ADMIN_BASE_URL: z.string().default('http://localhost:5173'),
    SMTP_HOST: z.string().optional().default(''),
    SMTP_PORT: z.coerce.number().int().default(587),
    SMTP_USER: z.string().optional().default(''),
    SMTP_PASS: z.string().optional().default(''),
    SMTP_FROM: z.string().optional().default('noreply@example.com'),
    MAX_PAGES_DEFAULT: z.coerce.number().int().positive().default(200),
    DIFF_PASS_THRESHOLD: z.coerce.number().min(0).max(1).default(0.985),
    SEED_ADMIN_EMAIL: z.string().email().default('admin@aicms.local'),
    SEED_ADMIN_PASSWORD: z.string().min(8).default('ChangeMe123!'),
    SEED_ADMIN_NAME: z.string().default('Site Owner')
  })
  .superRefine((val, ctx) => {
    if (val.NODE_ENV === 'production') {
      if (val.JWT_SECRET === DEV_JWT_SECRET || val.JWT_SECRET.startsWith('change-me')) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['JWT_SECRET'],
          message: 'JWT_SECRET must be set to a strong, non-default secret in production'
        });
      }
      if (val.JWT_REFRESH_SECRET === DEV_JWT_REFRESH_SECRET || val.JWT_REFRESH_SECRET.startsWith('change-me')) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['JWT_REFRESH_SECRET'],
          message: 'JWT_REFRESH_SECRET must be set to a strong, non-default secret in production'
        });
      }
    }
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
export const STORAGE_ROOT = path.resolve(__dirname, '../../storage');
export const PLAYWRIGHT_ROOT = path.resolve(__dirname, '../../../.playwright-browsers');

if (!process.env.PLAYWRIGHT_BROWSERS_PATH) {
  process.env.PLAYWRIGHT_BROWSERS_PATH = PLAYWRIGHT_ROOT;
}
