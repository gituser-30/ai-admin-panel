import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import mongoSanitize from 'express-mongo-sanitize';
import pinoHttp from 'pino-http';
import mongoose from 'mongoose';
import path from 'path';
import { compress } from './middleware/compress.js';
import { env, STORAGE_ROOT } from './config/env.js';
import { isRedisAvailable } from './config/redis.js';
import { logger } from './utils/logger.js';
import { apiLimiter } from './middleware/rateLimit.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';
import authRoutes from './routes/auth.js';
import sitesRoutes from './routes/sites.js';
import pagesRoutes from './routes/pages.js';
import blocksRoutes from './routes/blocks.js';
import collectionsRoutes from './routes/collections.js';
import mediaRoutes from './routes/media.js';
import menusRoutes from './routes/menus.js';
import formsRoutes from './routes/forms.js';
import seoRoutes from './routes/seo.js';
import themeRoutes from './routes/theme.js';
import versionsRoutes from './routes/versions.js';
import aiRoutes from './routes/ai.js';
import usersRoutes from './routes/users.js';
import editorToolsRoutes from './routes/editorTools.js';
import departmentsRoutes from './routes/departments.js';
import approvalsRoutes from './routes/approvals.js';
import auditRoutes from './routes/audit.js';
import programsRoutes from './routes/programs.js';
import { publicApiRouter, publicSiteRouter, publicRootRouter } from './routes/public.js';
import { Site } from './models/Site.js';
import { requireTrustedOrigin } from './middleware/originCheck.js';
import { getBundleById, getSiteCss } from './services/renderer/css.js';
import { CLIENT_JS_NAME, clientJsBuffer } from './services/renderer/clientAssets.js';
import { generateRobotsTxt } from './services/renderer/sitemap.js';

export function getAllowedOrigins() {
  const extra = env.CORS_ORIGINS
    ? env.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean)
    : [];
  const devOrigins =
    env.NODE_ENV === 'production' ? [] : ['http://localhost:5173', 'http://127.0.0.1:5173'];
  return [...new Set([env.ADMIN_BASE_URL, env.PUBLIC_BASE_URL, ...extra, ...devOrigins].filter(Boolean))];
}

const CONTENT_HASH_URL = /(^|\/)(derived\/.+-[0-9a-f]{8}-\d+\.[a-z0-9]+|_css\/site\.[0-9a-f]{12}\.css)$/i;
const ACTIVE_CONTENT = /\.(svg|html?|xml)$/i;

/** Express static options for /assets: only content-hashed names are immutable. */
function assetHeaders(res, filePath, req) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (ACTIVE_CONTENT.test(filePath)) {
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
  }
  const rel = filePath.replace(/\\/g, '/');
  if (CONTENT_HASH_URL.test(rel) || /^[0-9a-z]{4,}$/i.test(String(req?.query?.v || ''))) {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  } else {
    // Originals can be replaced in place by editors: revalidate (ETag) often.
    res.setHeader('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400');
  }
}

/** Mounts a router that is imported on first use, and only when enabled. */
function lazyRouter(enabled, load) {
  let router = null;
  return async (req, res, next) => {
    if (!enabled()) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Not found' } });
    try {
      router ||= (await load()).default;
      return router(req, res, next);
    } catch (err) {
      return next(err);
    }
  };
}

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY_HOPS);

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        // Only the directives that cannot break the cloned pages' own scripts and styles.
        directives: {
          defaultSrc: helmet.contentSecurityPolicy.dangerouslyDisableDefaultSrc, objectSrc: ["'none'"], baseUri: ["'self'"], frameAncestors: ["'self'"] }
      },
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
      frameguard: { action: 'sameorigin' },
      hsts: env.NODE_ENV === 'production' ? { maxAge: 31536000, includeSubDomains: false } : false,
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' }
    })
  );

  app.use(compress());

  app.use(cors({ origin: getAllowedOrigins(), credentials: true }));

  app.use(cookieParser());
  // Public endpoints take small bodies only; parsed here so the 10mb admin parser never sees them.
  app.use('/api/public', express.json({ limit: '100kb' }), express.urlencoded({ extended: true, limit: '100kb' }));
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));
  app.use(mongoSanitize());

  if (env.NODE_ENV !== 'test') {
    app.use(
      pinoHttp({
        logger,
        redact: { paths: ['req.headers.cookie', 'req.headers.authorization', 'res.headers["set-cookie"]'], censor: '[redacted]' },
        serializers: {
          // Query strings can hold preview tokens and search text.
          req: (req) => ({ id: req.id, method: req.method, url: String(req.url).split('?')[0], remoteAddress: req.remoteAddress }),
          res: (res) => ({ statusCode: res.statusCode })
        }
      })
    );
  }

  // Content-hashed bundles generated by the renderer
  app.get('/assets/_js/:file', (req, res, next) => {
    if (req.params.file !== CLIENT_JS_NAME) return next();
    res.set({ 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' });
    res.send(clientJsBuffer);
  });
  app.get('/assets/:siteId/_css/:file', async (req, res, next) => {
    const m = req.params.file.match(/^site\.([0-9a-f]{12})\.css$/);
    if (!m || !mongoose.isValidObjectId(req.params.siteId)) return next();
    let bundle = getBundleById(req.params.siteId, m[1]);
    if (!bundle) {
      // After a restart, or a page cached before a design change: send the current styles, briefly cacheable
      const site = await Site.findById(req.params.siteId).lean().catch(() => null);
      if (!site) return next();
      const current = await getSiteCss(site);
      bundle = getBundleById(req.params.siteId, m[1]);
      if (!bundle) return res.set({ 'Content-Type': 'text/css; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' }).send(current.css);
    }
    res.set({ 'Content-Type': 'text/css; charset=utf-8', 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' });
    res.send(bundle.css);
  });

  // Never expose clone leftovers
  app.use('/assets/:siteId/(raw|screenshots)', (_req, res) => res.status(404).end());
  app.use(
    '/assets',
    express.static(path.join(STORAGE_ROOT, 'sites'), {
      etag: true,
      dotfiles: 'ignore',
      index: false,
      setHeaders: (res, filePath) => assetHeaders(res, filePath, res.req)
    })
  );

  if (!env.SITE_DOMAIN) {
    app.get('/robots.txt', (_req, res) => {
      res.type('text/plain').send(generateRobotsTxt(env.SITE_URL));
    });
  }

  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/config', (_req, res) => {
    res.json({ cloneEnabled: env.CLONE_ENABLED, siteDomain: env.SITE_DOMAIN, siteUrl: env.SITE_URL });
  });

  app.get('/api/health', (_req, res) => {
    const dbConnected = mongoose.connection.readyState === 1;
    const ok = env.NODE_ENV === 'test' ? true : dbConnected;
    const redisStatus = isRedisAvailable() ? 'connected' : env.REDIS_URL ? 'fallback' : 'disabled';

    res.status(ok ? 200 : 503).json({
      ok,
      service: 'nktt-website',
      db: dbConnected ? 'connected' : 'disconnected',
      redis: redisStatus,
      uptime: Math.round(process.uptime()),
      timestamp: new Date().toISOString()
    });
  });

  app.use('/api/public', publicApiRouter);
  app.use('/api', apiLimiter);
  app.use('/api', requireTrustedOrigin(getAllowedOrigins));
  app.use('/api/auth', authRoutes);
  app.use('/api/sites', sitesRoutes);
  app.use('/api/clone', lazyRouter(() => env.CLONE_ENABLED, () => import('./routes/clone.js')));
  app.use('/api', pagesRoutes);
  app.use('/api', blocksRoutes);
  app.use('/api', collectionsRoutes);
  app.use('/api', mediaRoutes);
  app.use('/api', menusRoutes);
  app.use('/api', formsRoutes);
  app.use('/api', seoRoutes);
  app.use('/api', themeRoutes);
  app.use('/api', versionsRoutes);
  app.use('/api/ai', aiRoutes);
  app.use('/api/users', usersRoutes);
  app.use('/api', editorToolsRoutes);
  app.use('/api/departments', departmentsRoutes);
  app.use('/api', approvalsRoutes);
  app.use('/api', programsRoutes);
  app.use('/api/audit-logs', auditRoutes);

  // Old URLs: /sites/<domain>/* (admin preview, other sites)
  app.use('/sites', publicSiteRouter);
  // The site named by SITE_DOMAIN at "/"
  app.use(publicRootRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
