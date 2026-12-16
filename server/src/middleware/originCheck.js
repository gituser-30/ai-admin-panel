import { AppError } from './error.js';

const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * CSRF guard for cookie auth: a state-changing request that carries an Origin header
 * must come from an allowed origin or from the same host. Requests without an Origin
 * (curl, server-to-server, supertest) cannot be driven by a victim's browser.
 *
 * app.js: app.use('/api', requireTrustedOrigin(getAllowedOrigins));
 * mount it after cookieParser and after the /api/public routers, before the other /api routers.
 */
export function requireTrustedOrigin(getAllowed) {
  return (req, _res, next) => {
    if (!UNSAFE.has(req.method)) return next();
    const origin = req.headers.origin;
    if (!origin) return next();
    const allowed = typeof getAllowed === 'function' ? getAllowed() : getAllowed || [];
    if (allowed.includes(origin)) return next();
    try {
      if (new URL(origin).host === req.headers.host) return next();
    } catch {
      /* fall through */
    }
    return next(new AppError('Request blocked: untrusted origin', 403, 'BAD_ORIGIN'));
  };
}
