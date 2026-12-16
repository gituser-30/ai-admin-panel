import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/error.js';
import { validate } from '../middleware/validate.js';
import { authenticate } from '../middleware/auth.js';
import { requireSiteAccess } from '../middleware/role.js';
import { requirePermission } from '../middleware/permissions.js';
import { PERMISSIONS } from '../config/permissions.js';
import { requireCloneEnabled } from '../middleware/cloneEnabled.js';
import * as cloneController from '../controllers/cloneController.js';

const router = Router();

router.use(requireCloneEnabled);
router.use(authenticate);

router.post(
  '/',
  requirePermission(PERMISSIONS.CLONE_START),
  validate({
    body: z.object({
      url: z.string().url(),
      siteName: z.string().max(120).optional(),
      consent: z.literal(true, {
        errorMap: () => ({ message: 'You must confirm you own this site or have permission to clone it.' })
      }),
      options: z
        .object({
          maxPages: z.number().int().min(1).max(500).optional(),
          depth: z.number().int().min(1).max(10).optional(),
          includeSubdomains: z.boolean().optional(),
          respectRobots: z.boolean().optional()
        })
        .optional()
    })
  }),
  asyncHandler(cloneController.startClone)
);

router.get('/:jobId', requirePermission(PERMISSIONS.CLONE_READ), asyncHandler(cloneController.getCloneJob));
router.get('/:jobId/report', requirePermission(PERMISSIONS.CLONE_READ), asyncHandler(cloneController.getCloneReport));
router.post('/:jobId/cancel', requirePermission(PERMISSIONS.CLONE_CANCEL), asyncHandler(cloneController.cancelCloneJob));
router.post('/:siteId/resync', requirePermission(PERMISSIONS.CLONE_RESYNC), requireSiteAccess('siteId'), asyncHandler(cloneController.resyncSite));
router.post('/:siteId/sync-remaining', requirePermission(PERMISSIONS.CLONE_RESYNC), requireSiteAccess('siteId'), asyncHandler(cloneController.syncRemainingPages));

export default router;
