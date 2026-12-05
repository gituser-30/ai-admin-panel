import { AppError } from './error.js';
import {
  getRoleScope,
  hasAllPermissions,
  hasAnyPermission
} from '../config/permissions.js';

/**
 * Ensures the authenticated user holds all required permissions.
 */
export function requirePermission(...requiredPermissions) {
  const flat = requiredPermissions.flat().filter(Boolean);
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError('Please sign in to continue', 401, 'UNAUTHORIZED'));
    }
    if (!hasAllPermissions(req.user, flat)) {
      return next(
        new AppError('You do not have permission to perform this action', 403, 'FORBIDDEN')
      );
    }
    next();
  };
}

/**
 * Ensures the authenticated user holds at least one of the listed permissions.
 */
export function requireAnyPermission(...candidatePermissions) {
  const flat = candidatePermissions.flat().filter(Boolean);
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError('Please sign in to continue', 401, 'UNAUTHORIZED'));
    }
    if (!hasAnyPermission(req.user, flat)) {
      return next(
        new AppError('You do not have permission to perform this action', 403, 'FORBIDDEN')
      );
    }
    next();
  };
}

/**
 * Returns the list of department IDs a user is restricted to, or null when globally scoped.
 */
export function getUserDepartmentScope(user) {
  if (!user) return [];
  if (getRoleScope(user.role) === 'global') return null;

  const ids = new Set(
    (Array.isArray(user.departmentIds) ? user.departmentIds : []).map((id) => id.toString())
  );
  if (user.primaryDepartmentId) {
    ids.add(user.primaryDepartmentId.toString());
  }
  return Array.from(ids);
}

/**
 * Enforces department scoping for department-scoped roles while preserving global access for legacy and global roles.
 */
export function requireDepartmentAccess(departmentIdParam = 'departmentId') {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError('Please sign in to continue', 401, 'UNAUTHORIZED'));
    }

    const allowedIds = getUserDepartmentScope(req.user);
    if (allowedIds === null) {
      return next();
    }

    const targetDeptId =
      req.params?.[departmentIdParam] ||
      req.body?.departmentId ||
      req.query?.departmentId;

    if (!targetDeptId) {
      return next();
    }

    if (!allowedIds.includes(targetDeptId.toString())) {
      return next(
        new AppError('You do not have access to this department', 403, 'FORBIDDEN')
      );
    }

    next();
  };
}

/**
 * Imperatively verifies site access for resource-level routes where siteId is loaded from the DB.
 */
export function assertSiteAccess(user, siteId) {
  if (!user) {
    throw new AppError('Please sign in to continue', 401, 'UNAUTHORIZED');
  }
  if (user.role === 'superadmin') return;
  if (!siteId) return;

  const hasAccess = (user.siteIds || []).some((id) => id.toString() === siteId.toString());
  if (!hasAccess) {
    throw new AppError('You do not have access to this website', 403, 'FORBIDDEN');
  }
}

/**
 * Imperatively verifies department access for department-scoped roles while keeping global roles unrestricted.
 */
export function assertDepartmentAccess(user, departmentId) {
  if (!user) {
    throw new AppError('Please sign in to continue', 401, 'UNAUTHORIZED');
  }
  const allowedIds = getUserDepartmentScope(user);
  if (allowedIds === null) return;

  if (!departmentId || !allowedIds.includes(departmentId.toString())) {
    throw new AppError('You do not have access to this department', 403, 'FORBIDDEN');
  }
}
