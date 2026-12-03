import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/error.js';
import { validate } from '../middleware/validate.js';
import { authenticate } from '../middleware/auth.js';
import { requireRole } from '../middleware/role.js';
import * as cloneController from '../controllers/cloneController.js';

const router = Router();

router.use(authenticate);

router.post(
  '/',
  requireRole('superadmin', 'admin'),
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

router.get('/:jobId', asyncHandler(cloneController.getCloneJob));
router.get('/:jobId/report', asyncHandler(cloneController.getCloneReport));
router.post('/:jobId/cancel', requireRole('superadmin', 'admin'), asyncHandler(cloneController.cancelCloneJob));
router.post('/:siteId/resync', requireRole('superadmin', 'admin'), asyncHandler(cloneController.resyncSite));

export default router;
