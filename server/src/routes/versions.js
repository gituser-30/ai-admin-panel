import { Router } from 'express';
import { Version } from '../models/Version.js';
import { Page } from '../models/Page.js';
import { Block } from '../models/Block.js';
import { Site } from '../models/Site.js';
import { asyncHandler, AppError } from '../middleware/error.js';
import { authenticate } from '../middleware/auth.js';
import {
  assertDepartmentAccess,
  assertSiteAccess,
  getUserDepartmentScope,
  requirePermission
} from '../middleware/permissions.js';
import { PERMISSIONS } from '../config/permissions.js';
import { sanitizeContent } from '../services/security/sanitizeContent.js';
import { invalidateSiteCache } from '../services/renderer/renderPage.js';

const router = Router();
router.use(authenticate);

router.get(
  '/versions',
  requirePermission(PERMISSIONS.VERSIONS_READ),
  asyncHandler(async (req, res) => {
    const { siteId, entityType, entityId } = req.query;
    const filter = {};
    if (siteId) {
      assertSiteAccess(req.user, siteId);
      filter.siteId = siteId;
    } else if (req.user.role !== 'superadmin') {
      filter.siteId = { $in: req.user.siteIds || [] };
    }

    if (entityType) filter.entityType = entityType;
    if (entityId) filter.entityId = entityId;

    // Department-scoped users only see history of their own pages and sections
    const deptScope = getUserDepartmentScope(req.user);
    if (deptScope !== null) {
      const pages = await Page.find({ ...(filter.siteId ? { siteId: filter.siteId } : {}), departmentId: { $in: deptScope } })
        .select('_id blockIds')
        .lean();
      const ids = pages.flatMap((p) => [p._id, ...p.blockIds]);
      filter.entityId = filter.entityId ? { $in: ids.filter((i) => String(i) === String(filter.entityId)) } : { $in: ids };
      filter.entityType =
        entityType && ['page', 'block'].includes(entityType) ? entityType : entityType ? '__none__' : { $in: ['page', 'block'] };
    }

    const versions = await Version.find(filter)
      .select('-snapshot')
      .populate('createdBy', 'name email')
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    res.json({ versions });
  })
);

router.post(
  '/versions/:id/restore',
  requirePermission(PERMISSIONS.VERSIONS_RESTORE),
  asyncHandler(async (req, res) => {
    const ver = await Version.findById(req.params.id).lean();
    if (!ver) throw new AppError('Version not found', 404, 'VERSION_NOT_FOUND');

    assertSiteAccess(req.user, ver.siteId);

    if (ver.entityType === 'page' && ver.snapshot?.page) {
      assertDepartmentAccess(req.user, ver.snapshot.page.departmentId);
      const { _id, ...rest } = ver.snapshot.page;
      await Page.findByIdAndUpdate(ver.entityId, rest);
      if (Array.isArray(ver.snapshot.blocks)) {
        for (const b of ver.snapshot.blocks) {
          await Block.findByIdAndUpdate(b._id, { content: sanitizeContent(b.schema, b.content), hidden: b.hidden });
        }
      }
    } else if (ver.entityType === 'block') {
      if (getUserDepartmentScope(req.user) !== null) {
        const hasDeptPage = await Page.exists({
          siteId: ver.siteId,
          blockIds: ver.entityId,
          departmentId: { $in: getUserDepartmentScope(req.user) }
        });
        if (!hasDeptPage) {
          throw new AppError('You do not have access to this department section', 403, 'FORBIDDEN');
        }
      }
      const { _id, ...rest } = ver.snapshot;
      if (rest.content !== undefined) rest.content = sanitizeContent(rest.schema, rest.content);
      await Block.findByIdAndUpdate(ver.entityId, rest);
    } else if (ver.entityType === 'site-snapshot' && ver.snapshot?.theme) {
      if (getUserDepartmentScope(req.user) !== null) {
        throw new AppError('Department-scoped users cannot restore site-wide snapshots', 403, 'FORBIDDEN');
      }
      await Site.findByIdAndUpdate(ver.siteId, { theme: ver.snapshot.theme });
    }

    invalidateSiteCache(ver.siteId);
    res.json({ message: 'Restored successfully' });
  })
);

export default router;
