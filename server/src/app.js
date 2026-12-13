import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import mongoSanitize from 'express-mongo-sanitize';
import pinoHttp from 'pino-http';
import mongoose from 'mongoose';
import path from 'path';
import zlib from 'zlib';
import { env, STORAGE_ROOT } from './config/env.js';
import { isRedisAvailable } from './config/redis.js';
import { logger } from './utils/logger.js';
import { apiLimiter } from './middleware/rateLimit.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';
import authRoutes from './routes/auth.js';
import sitesRoutes from './routes/sites.js';
import cloneRoutes from './routes/clone.js';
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
import { publicApiRouter, publicSiteRouter } from './routes/public.js';

export function getAllowedOrigins() {
  const extra = env.CORS_ORIGINS
    ? env.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean)
    : [];
  const devOrigins =
    env.NODE_ENV === 'production' ? [] : ['http://localhost:5173', 'http://127.0.0.1:5173'];
  return [...new Set([env.ADMIN_BASE_URL, env.PUBLIC_BASE_URL, ...extra, ...devOrigins].filter(Boolean))];
}

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
      frameguard: { action: 'sameorigin' },
      hsts: env.NODE_ENV === 'production' ? { maxAge: 31536000, includeSubDomains: true } : false,
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' }
    })
  );

  // Lightweight gzip compression for HTML/JSON/text responses > 1KB
  app.use((req, res, next) => {
    const accept = req.headers['accept-encoding'] || '';
    if (!accept.includes('gzip')) return next();
    const origSend = res.send.bind(res);
    res.send = (body) => {
      if (
        res.headersSent ||
        res.getHeader('Content-Encoding') ||
        body === undefined ||
        body === null
      ) {
        return origSend(body);
      }
      const ct = String(res.getHeader('Content-Type') || '');
      const isText = typeof body === 'string' || /html|json|text|xml|javascript|css/i.test(ct);
      const buf = Buffer.isBuffer(body) ? body : typeof body === 'string' ? Buffer.from(body) : null;
      if (!isText || !buf || buf.length < 1024) {
        return origSend(body);
      }
      zlib.gzip(buf, (err, compressed) => {
        if (err) return origSend(body);
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        res.removeHeader('Content-Length');
        return origSend(compressed);
      });
      return res;
    };
    next();
  });

  app.use(
    cors({
      origin: getAllowedOrigins(),
      credentials: true
    })
  );

  app.use(cookieParser());
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));
  app.use(mongoSanitize());

  if (env.NODE_ENV !== 'test') {
    app.use(pinoHttp({ logger }));
  }

  // Static assets for cloned sites (1-year immutable cache for content-hashed files)
  app.use(
    '/assets',
    express.static(path.join(STORAGE_ROOT, 'sites'), {
      maxAge: '365d',
      immutable: true,
      etag: true
    })
  );

  app.get('/robots.txt', (_req, res) => {
    res.type('text/plain').send('User-agent: *\nAllow: /\n');
  });

  app.get('/api/health', (_req, res) => {
    const dbConnected = mongoose.connection.readyState === 1;
    const ok = env.NODE_ENV === 'test' ? true : dbConnected;
    const redisStatus = isRedisAvailable()
      ? 'connected'
      : env.REDIS_URL
        ? 'fallback'
        : 'disabled';

    res.status(ok ? 200 : 503).json({
      ok,
      service: 'ai-cms-cloner',
      db: dbConnected ? 'connected' : 'disconnected',
      redis: redisStatus,
      uptime: Math.round(process.uptime()),
      timestamp: new Date().toISOString()
    });
  });

  app.use('/api/public', publicApiRouter);
  app.use('/api', apiLimiter);
  app.use('/api/auth', authRoutes);
  app.use('/api/sites', sitesRoutes);
  app.use('/api/clone', cloneRoutes);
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

  // Public site renderer under /sites/:domain/*
  app.use('/sites', publicSiteRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
