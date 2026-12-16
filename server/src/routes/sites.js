import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/error.js';
import { validate } from '../middleware/validate.js';
import { authenticate } from '../middleware/auth.js';
import { requireSiteAccess } from '../middleware/role.js';
import { requirePermission } from '../middleware/permissions.js';
import { PERMISSIONS } from '../config/permissions.js';
import { requireCloneEnabled } from '../middleware/cloneEnabled.js';
import * as sitesController from '../controllers/sitesController.js';

const router = Router();

router.use(authenticate);

router.get('/', requirePermission(PERMISSIONS.SITES_READ), asyncHandler(sitesController.listSites));

router.post(
  '/',
  requireCloneEnabled,
  requirePermission(PERMISSIONS.SITES_CREATE),
  validate({
    body: z.object({
      name: z.string().min(1).max(120),
      domain: z.string().min(1).max(120),
      sourceUrl: z.string().optional()
    })
  }),
  asyncHandler(sitesController.createSite)
);

router.get(
  '/:id/dashboard-stats',
  requirePermission(PERMISSIONS.SITES_READ),
  requireSiteAccess('id'),
  asyncHandler(sitesController.getDashboardStats)
);

router.get(
  '/:id',
  requirePermission(PERMISSIONS.SITES_READ),
  requireSiteAccess('id'),
  asyncHandler(sitesController.getSite)
);

router.patch(
  '/:id',
  requirePermission(PERMISSIONS.SITES_UPDATE),
  requireSiteAccess('id'),
  validate({
    body: z.object({
      name: z.string().min(1).max(120).optional(),
      domain: z.string().min(1).max(120).optional(),
      settings: z.record(z.any()).optional()
    })
  }),
  asyncHandler(sitesController.updateSite)
);

router.delete(
  '/:id',
  requireCloneEnabled,
  requirePermission(PERMISSIONS.SITES_DELETE),
  asyncHandler(sitesController.deleteSite)
);

export default router;
