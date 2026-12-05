import { AppError } from './error.js';

export function requireRole(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError('Please sign in to continue', 401, 'UNAUTHORIZED'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new AppError('You do not have permission to perform this action', 403, 'FORBIDDEN')
      );
    }
    next();
  };
}

export function requireSiteAccess(siteIdParam = 'id') {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError('Please sign in to continue', 401, 'UNAUTHORIZED'));
    }
    if (req.user.role === 'superadmin') return next();
    const siteId = req.params[siteIdParam] || req.body?.siteId || req.query?.siteId;
    if (!siteId) return next();

    const hasAccess = (req.user.siteIds || []).some((id) => id.toString() === siteId.toString());
    if (!hasAccess) {
      return next(new AppError('You do not have access to this website', 403, 'FORBIDDEN'));
    }
    next();
  };
}
