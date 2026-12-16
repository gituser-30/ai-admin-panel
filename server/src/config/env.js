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
    // No defaults: only NODE_ENV=test gets throwaway secrets (see below).
    JWT_SECRET: z.string().optional().default(''),
    JWT_REFRESH_SECRET: z.string().optional().default(''),
    // Number of reverse proxies in front of the server (client IP = Nth address from the right).
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(1),
    COOKIE_SECURE: z
      .enum(['true', 'false', 'auto'])
      .optional()
      .default('auto'),
    CORS_ORIGINS: z.string().optional().default(''),
    GROQ_API_KEY: z.string().optional().default(''),
    GROQ_MODEL: z.string().optional().default('openai/gpt-oss-20b'),
    STORAGE_DRIVER: z.enum(['local']).default('local'),
    PUBLIC_BASE_URL: z.string().default('http://localhost:5000'),
    // Domain of the Site served at "/". Blank = only the old /sites/<domain> URLs.
    SITE_DOMAIN: z.string().optional().default(''),
    // Public origin used for canonicals, sitemap, robots. Blank = PUBLIC_BASE_URL.
    SITE_URL: z.string().optional().default(''),
    CLONE_ENABLED: z.enum(['true', 'false']).optional(),
    PAGE_CACHE_MAX_MB: z.coerce.number().positive().default(64),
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
    if (val.NODE_ENV === 'test') return;
    const bad = (path, message) => ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message });
    for (const key of ['JWT_SECRET', 'JWT_REFRESH_SECRET']) {
      const v = val[key];
      if (v.length < 32) bad(key, `${key} must be set to a random string of at least 32 characters`);
      else if (v === DEV_JWT_SECRET || v === DEV_JWT_REFRESH_SECRET || /^change-?me/i.test(v)) bad(key, `${key} must not be a placeholder value`);
    }
    if (val.JWT_SECRET && val.JWT_SECRET === val.JWT_REFRESH_SECRET) bad('JWT_REFRESH_SECRET', 'JWT_REFRESH_SECRET must differ from JWT_SECRET');
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const data = parsed.data;
const isTest = data.NODE_ENV === 'test';
export const env = {
  ...data,
  JWT_SECRET: data.JWT_SECRET || (isTest ? DEV_JWT_SECRET : ''),
  JWT_REFRESH_SECRET: data.JWT_REFRESH_SECRET || (isTest ? DEV_JWT_REFRESH_SECRET : ''),
  SITE_DOMAIN: data.SITE_DOMAIN.trim().toLowerCase(),
  SITE_URL_SET: Boolean(data.SITE_URL.trim()),
  SITE_URL: (data.SITE_URL.trim() || data.PUBLIC_BASE_URL).replace(/\/+$/, ''),
  CLONE_ENABLED: data.CLONE_ENABLED ? data.CLONE_ENABLED === 'true' : data.NODE_ENV !== 'production'
};
export const STORAGE_ROOT = path.resolve(__dirname, '../../storage');
export const PLAYWRIGHT_ROOT = path.resolve(__dirname, '../../../.playwright-browsers');

if (!process.env.PLAYWRIGHT_BROWSERS_PATH) {
  process.env.PLAYWRIGHT_BROWSERS_PATH = PLAYWRIGHT_ROOT;
}
