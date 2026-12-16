import { Router } from 'express';
import { z } from 'zod';
import { Department } from '../models/Department.js';
import { asyncHandler, AppError } from '../middleware/error.js';
import { validate } from '../middleware/validate.js';
import { authenticate } from '../middleware/auth.js';
import {
  assertSiteAccess,
  getUserDepartmentScope,
  requireDepartmentAccess,
  requirePermission
} from '../middleware/permissions.js';
import { PERMISSIONS } from '../config/permissions.js';
import { logAudit } from '../utils/audit.js';
import { escapeRegex } from '../utils/security.js';

const router = Router();
router.use(authenticate);

function toSlug(value) {
  return String(value || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

router.get(
  '/',
  requirePermission(PERMISSIONS.DEPARTMENTS_READ),
  asyncHandler(async (req, res) => {
    const filter = {};
    if (req.query.siteId) {
      assertSiteAccess(req.user, req.query.siteId);
      filter.siteId = req.query.siteId;
    }
    if (req.query.active === 'true') filter.active = true;
    if (req.query.active === 'false') filter.active = false;
    if (req.query.q && String(req.query.q).trim()) {
      const regex = new RegExp(
        escapeRegex(String(req.query.q).trim()),
        'i'
      );
      filter.$or = [{ name: regex }, { code: regex }, { slug: regex }];
    }

    const allowedDepartmentIds = getUserDepartmentScope(req.user);
    if (allowedDepartmentIds !== null) {
      filter._id = { $in: allowedDepartmentIds };
    }

    const departments = await Department.find(filter)
      .sort({ order: 1, name: 1 })
      .lean();
    res.json({ departments });
  })
);

router.get(
  '/:id',
  requirePermission(PERMISSIONS.DEPARTMENTS_READ),
  requireDepartmentAccess('id'),
  asyncHandler(async (req, res) => {
    const department = await Department.findById(req.params.id).lean();
    if (!department) {
      throw new AppError('Department not found', 404, 'DEPARTMENT_NOT_FOUND');
    }
    res.json({ department });
  })
);

router.post(
  '/',
  requirePermission(PERMISSIONS.DEPARTMENTS_CREATE),
  validate({
    body: z.object({
      siteId: z.string().nullable().optional(),
      name: z.string().min(1).max(120),
      code: z.string().min(1).max(30),
      slug: z.string().min(1).max(120).optional(),
      description: z.string().max(500).optional(),
      headUserId: z.string().nullable().optional(),
      parentDepartmentId: z.string().nullable().optional(),
      order: z.number().int().optional(),
      active: z.boolean().optional(),
      metadata: z.record(z.any()).optional()
    })
  }),
  asyncHandler(async (req, res) => {
    const code = req.body.code.toUpperCase().trim();
    const slug = toSlug(req.body.slug || req.body.name || code);
    if (!slug) {
      throw new AppError('Department slug could not be derived', 400, 'VALIDATION_ERROR');
    }
    const siteId = req.body.siteId || null;
    if (siteId) assertSiteAccess(req.user, siteId);

    const existing = await Department.findOne({
      siteId,
      $or: [{ code }, { slug }]
    }).lean();
    if (existing) {
      throw new AppError(
        'A department with this code or slug already exists',
        409,
        'DEPARTMENT_EXISTS'
      );
    }

    const department = await Department.create({
      siteId,
      name: req.body.name.trim(),
      code,
      slug,
      description: req.body.description ?? '',
      headUserId: req.body.headUserId || null,
      parentDepartmentId: req.body.parentDepartmentId || null,
      order: req.body.order ?? 0,
      active: req.body.active ?? true,
      metadata: req.body.metadata ?? {}
    });

    await logAudit({
      userId: req.user._id,
      siteId,
      action: 'department.create',
      entityType: 'department',
      entityId: department._id,
      details: { code: department.code, name: department.name },
      ip: req.ip
    });

    res.status(201).json({ department });
  })
);

router.patch(
  '/:id',
  requirePermission(PERMISSIONS.DEPARTMENTS_UPDATE),
  requireDepartmentAccess('id'),
  validate({
    body: z.object({
      siteId: z.string().nullable().optional(),
      name: z.string().min(1).max(120).optional(),
      code: z.string().min(1).max(30).optional(),
      slug: z.string().min(1).max(120).optional(),
      description: z.string().max(500).optional(),
      headUserId: z.string().nullable().optional(),
      parentDepartmentId: z.string().nullable().optional(),
      order: z.number().int().optional(),
      active: z.boolean().optional(),
      metadata: z.record(z.any()).optional()
    })
  }),
  asyncHandler(async (req, res) => {
    const department = await Department.findById(req.params.id);
    if (!department) {
      throw new AppError('Department not found', 404, 'DEPARTMENT_NOT_FOUND');
    }

    assertSiteAccess(req.user, department.siteId);
    if (req.body.siteId) assertSiteAccess(req.user, req.body.siteId);
    const nextSiteId = req.body.siteId !== undefined ? req.body.siteId || null : department.siteId;
    const nextCode = req.body.code !== undefined ? req.body.code.toUpperCase().trim() : department.code;
    const nextSlug = req.body.slug !== undefined ? toSlug(req.body.slug) : department.slug;

    if (req.body.code !== undefined || req.body.slug !== undefined || req.body.siteId !== undefined) {
      const conflict = await Department.findOne({
        _id: { $ne: department._id },
        siteId: nextSiteId,
        $or: [{ code: nextCode }, { slug: nextSlug }]
      }).lean();
      if (conflict) {
        throw new AppError(
          'A department with this code or slug already exists',
          409,
          'DEPARTMENT_EXISTS'
        );
      }
    }

    if (req.body.siteId !== undefined) department.siteId = nextSiteId;
    if (req.body.name !== undefined) department.name = req.body.name.trim();
    if (req.body.code !== undefined) department.code = nextCode;
    if (req.body.slug !== undefined) department.slug = nextSlug;
    if (req.body.description !== undefined) department.description = req.body.description;
    if (req.body.headUserId !== undefined) department.headUserId = req.body.headUserId || null;
    if (req.body.parentDepartmentId !== undefined) {
      department.parentDepartmentId = req.body.parentDepartmentId || null;
    }
    if (req.body.order !== undefined) department.order = req.body.order;
    if (req.body.active !== undefined) department.active = req.body.active;
    if (req.body.metadata !== undefined) department.metadata = req.body.metadata;

    await department.save();

    await logAudit({
      userId: req.user._id,
      siteId: department.siteId,
      action: 'department.update',
      entityType: 'department',
      entityId: department._id,
      ip: req.ip
    });

    res.json({ department });
  })
);

router.delete(
  '/:id',
  requirePermission(PERMISSIONS.DEPARTMENTS_DELETE),
  requireDepartmentAccess('id'),
  asyncHandler(async (req, res) => {
    const department = await Department.findByIdAndDelete(req.params.id);
    if (!department) {
      throw new AppError('Department not found', 404, 'DEPARTMENT_NOT_FOUND');
    }

    await logAudit({
      userId: req.user._id,
      siteId: department.siteId,
      action: 'department.delete',
      entityType: 'department',
      entityId: department._id,
      details: { code: department.code, name: department.name },
      ip: req.ip
    });

    res.json({ message: 'Department deleted' });
  })
);

export default router;
