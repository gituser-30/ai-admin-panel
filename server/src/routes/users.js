import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { User } from '../models/User.js';
import { asyncHandler, AppError } from '../middleware/error.js';
import { validate } from '../middleware/validate.js';
import { authenticate } from '../middleware/auth.js';
import { getUserDepartmentScope, requirePermission } from '../middleware/permissions.js';
import {
  ALL_PERMISSION_KEYS,
  hasPermission,
  NKTT_ROLES,
  PERMISSIONS
} from '../config/permissions.js';
import { logAudit } from '../utils/audit.js';
import crypto from 'crypto';

const ASSIGNABLE_ROLES = ['admin', 'editor', ...NKTT_ROLES];

const permissionOverridesSchema = z.object({
  grant: z.array(z.enum(ALL_PERMISSION_KEYS)).optional(),
  revoke: z.array(z.enum(ALL_PERMISSION_KEYS)).optional()
});

function assertAllowedSiteIds(actor, requestedSiteIds = [], existingSiteIds = []) {
  if (actor.role === 'superadmin') return;
  const actorSites = new Set((actor.siteIds || []).map((id) => id.toString()));
  const existingSet = new Set((existingSiteIds || []).map((id) => id.toString()));
  for (const id of requestedSiteIds) {
    const str = id.toString();
    if (!actorSites.has(str) && !existingSet.has(str)) {
      throw new AppError('You cannot assign access to a website you do not manage', 403, 'FORBIDDEN');
    }
  }
}

/** Nobody may create, change or reset an account that is more powerful than their own. */
function assertCanManage(actor, { role, permissionOverrides } = {}) {
  if (actor.role === 'superadmin') return;
  const extraGrant = (permissionOverrides?.grant || []).some((p) => !hasPermission(actor, p));
  if (role === 'superadmin' || (role === 'admin' && actor.role !== 'admin') || extraGrant) {
    throw new AppError('This account has more access than yours, so you cannot manage it', 403, 'FORBIDDEN');
  }
}

const router = Router();
router.use(authenticate);

router.get(
  '/',
  requirePermission(PERMISSIONS.USERS_READ),
  asyncHandler(async (req, res) => {
    const filter = {};
    const deptScope = getUserDepartmentScope(req.user);
    if (deptScope !== null) {
      filter.$or = [
        { departmentIds: { $in: deptScope } },
        { primaryDepartmentId: { $in: deptScope } }
      ];
    }

    const users = await User.find(filter)
      .select('-passwordHash -resetTokenHash -tokenVersion')
      .sort({ createdAt: -1 })
      .lean();
    res.json({ users });
  })
);

router.post(
  '/',
  requirePermission(PERMISSIONS.USERS_CREATE),
  validate({
    body: z.object({
      name: z.string().min(1),
      email: z.string().email(),
      password: z.string().min(8).max(72),
      role: z.enum(ASSIGNABLE_ROLES).default('editor'),
      siteIds: z.array(z.string()).optional(),
      departmentIds: z.array(z.string()).optional(),
      primaryDepartmentId: z.string().nullable().optional(),
      permissionOverrides: permissionOverridesSchema.optional()
    })
  }),
  asyncHandler(async (req, res) => {
    assertCanManage(req.user, { role: req.body.role });
    const existing = await User.findOne({ email: req.body.email.toLowerCase() });
    if (existing) throw new AppError('A team member with this email already exists', 409, 'EMAIL_EXISTS');

    const hasOverrides =
      Boolean(req.body.permissionOverrides?.grant?.length) ||
      Boolean(req.body.permissionOverrides?.revoke?.length);
    if (hasOverrides && !hasPermission(req.user, PERMISSIONS.USERS_ASSIGN_PERMISSIONS)) {
      throw new AppError('Only superadmins can assign custom permission overrides', 403, 'FORBIDDEN');
    }

    if (req.body.siteIds?.length) {
      assertAllowedSiteIds(req.user, req.body.siteIds);
    }

    const passwordHash = await bcrypt.hash(req.body.password, 12);
    const user = await User.create({
      name: req.body.name,
      email: req.body.email.toLowerCase(),
      passwordHash,
      role: req.body.role,
      siteIds: req.body.siteIds || [],
      departmentIds: req.body.departmentIds || [],
      primaryDepartmentId: req.body.primaryDepartmentId || null,
      ...(req.body.permissionOverrides ? { permissionOverrides: req.body.permissionOverrides } : {})
    });

    await logAudit({ userId: req.user._id, action: 'user.create', entityType: 'user', entityId: user._id, details: { email: user.email, role: user.role }, ip: req.ip });

    res.status(201).json({
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        active: user.active,
        departmentIds: user.departmentIds,
        primaryDepartmentId: user.primaryDepartmentId
      }
    });
  })
);

router.patch(
  '/:id',
  requirePermission(PERMISSIONS.USERS_UPDATE),
  validate({
    body: z.object({
      name: z.string().min(1).optional(),
      role: z.enum(ASSIGNABLE_ROLES).optional(),
      active: z.boolean().optional(),
      siteIds: z.array(z.string()).optional(),
      departmentIds: z.array(z.string()).optional(),
      primaryDepartmentId: z.string().nullable().optional(),
      permissionOverrides: permissionOverridesSchema.optional()
    })
  }),
  asyncHandler(async (req, res) => {
    const target = await User.findById(req.params.id);
    if (!target) throw new AppError('Team member not found', 404, 'USER_NOT_FOUND');
    assertCanManage(req.user, target);

    if (target.role === 'superadmin' && req.user.role !== 'superadmin') {
      throw new AppError('Only superadmins can modify superadmin accounts', 403, 'FORBIDDEN');
    }

    if (req.body.permissionOverrides !== undefined && !hasPermission(req.user, PERMISSIONS.USERS_ASSIGN_PERMISSIONS)) {
      throw new AppError('Only superadmins can modify permission overrides', 403, 'FORBIDDEN');
    }

    if (req.body.role !== undefined) assertCanManage(req.user, { role: req.body.role });

    if (req.body.siteIds !== undefined) {
      assertAllowedSiteIds(req.user, req.body.siteIds, target.siteIds);
    }

    const { name, role, active, siteIds, departmentIds, primaryDepartmentId, permissionOverrides } = req.body;
    const update = {};
    if (name !== undefined) update.name = name;
    if (role !== undefined && ASSIGNABLE_ROLES.includes(role)) update.role = role;
    if (active !== undefined) update.active = Boolean(active);
    if (siteIds !== undefined) update.siteIds = siteIds;
    if (departmentIds !== undefined) update.departmentIds = departmentIds;
    if (primaryDepartmentId !== undefined) update.primaryDepartmentId = primaryDepartmentId;
    if (permissionOverrides !== undefined) {
      update.permissionOverrides = {
        grant: permissionOverrides.grant || [],
        revoke: permissionOverrides.revoke || []
      };
    }

    if (req.params.id === req.user._id.toString() && (role !== undefined || active !== undefined || permissionOverrides !== undefined)) {
      throw new AppError('You cannot change your own role, status or permissions', 403, 'FORBIDDEN');
    }

    // Role, scope or status changes take effect immediately: older tokens stop working
    const revoke = role !== undefined || active === false || siteIds !== undefined || departmentIds !== undefined || permissionOverrides !== undefined;
    const user = await User.findByIdAndUpdate(
      req.params.id,
      revoke ? { ...update, $inc: { tokenVersion: 1 } } : update,
      { new: true }
    ).select('-passwordHash -resetTokenHash -tokenVersion');
    await logAudit({ userId: req.user._id, action: 'user.update', entityType: 'user', entityId: user._id, details: { fields: Object.keys(update) }, ip: req.ip });
    res.json({ user });
  })
);

// Admin-set temporary password for staff who cannot use the email reset (no SMTP, lost mailbox)
router.post(
  '/:id/temporary-password',
  requirePermission(PERMISSIONS.USERS_UPDATE),
  asyncHandler(async (req, res) => {
    if (req.params.id === req.user._id.toString()) {
      throw new AppError('Use "Change password" for your own account', 400, 'CANNOT_RESET_SELF');
    }
    const target = await User.findById(req.params.id);
    if (!target) throw new AppError('Team member not found', 404, 'USER_NOT_FOUND');
    assertCanManage(req.user, target);
    if (target.role === 'superadmin' && req.user.role !== 'superadmin') {
      throw new AppError('Only superadmins can reset superadmin accounts', 403, 'FORBIDDEN');
    }
    const scope = getUserDepartmentScope(req.user);
    if (scope !== null) {
      const ids = [...(target.departmentIds || []), target.primaryDepartmentId].filter(Boolean).map(String);
      if (!ids.some((d) => scope.includes(d))) {
        throw new AppError('You cannot reset this account', 403, 'FORBIDDEN');
      }
    }

    const temporaryPassword = crypto.randomBytes(9).toString('base64url');
    target.passwordHash = await bcrypt.hash(temporaryPassword, 12);
    target.mustChangePassword = true;
    target.failedLoginAttempts = 0;
    target.lockUntil = null;
    target.resetTokenHash = null;
    target.resetTokenExpiresAt = null;
    target.tokenVersion = (target.tokenVersion ?? 0) + 1;
    await target.save();

    await logAudit({ userId: req.user._id, action: 'user.temporary_password', entityType: 'user', entityId: target._id, details: { email: target.email }, ip: req.ip });
    res.setHeader('Cache-Control', 'no-store');
    res.json({ temporaryPassword, mustChangePassword: true });
  })
);

router.delete(
  '/:id',
  requirePermission(PERMISSIONS.USERS_UPDATE),
  asyncHandler(async (req, res) => {
    if (req.params.id === req.user._id.toString()) {
      throw new AppError('You cannot delete your own account', 400, 'CANNOT_DELETE_SELF');
    }

    const target = await User.findById(req.params.id);
    if (!target) throw new AppError('Team member not found', 404, 'USER_NOT_FOUND');
    assertCanManage(req.user, target);

    if (target.role === 'superadmin' && req.user.role !== 'superadmin') {
      throw new AppError('Only superadmins can delete superadmin accounts', 403, 'FORBIDDEN');
    }

    await User.findByIdAndDelete(req.params.id);
    await logAudit({ userId: req.user._id, action: 'user.delete', entityType: 'user', entityId: target._id, details: { email: target.email, role: target.role }, ip: req.ip });
    res.json({ message: 'Team member deleted' });
  })
);

export default router;
