import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/error.js';
import { validate } from '../middleware/validate.js';
import { authenticate } from '../middleware/auth.js';
import { requireRole, requireSiteAccess } from '../middleware/role.js';
import * as sitesController from '../controllers/sitesController.js';

const router = Router();

router.use(authenticate);

router.get('/', asyncHandler(sitesController.listSites));

router.post(
  '/',
  requireRole('superadmin', 'admin'),
  validate({
    body: z.object({
      name: z.string().min(1).max(120),
      domain: z.string().min(1).max(120),
      sourceUrl: z.string().optional()
    })
  }),
  asyncHandler(sitesController.createSite)
);

router.get('/:id', requireSiteAccess('id'), asyncHandler(sitesController.getSite));

router.patch(
  '/:id',
  requireRole('superadmin', 'admin'),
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
  requireRole('superadmin'),
  asyncHandler(sitesController.deleteSite)
);

export default router;
