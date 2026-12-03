import { Router } from 'express';
import { Version } from '../models/Version.js';
import { Page } from '../models/Page.js';
import { Block } from '../models/Block.js';
import { Site } from '../models/Site.js';
import { asyncHandler, AppError } from '../middleware/error.js';
import { authenticate } from '../middleware/auth.js';
import { invalidateSiteCache } from '../services/renderer/renderPage.js';

const router = Router();
router.use(authenticate);

router.get(
  '/versions',
  asyncHandler(async (req, res) => {
    const { siteId, entityType, entityId } = req.query;
    const filter = {};
    if (siteId) filter.siteId = siteId;
    if (entityType) filter.entityType = entityType;
    if (entityId) filter.entityId = entityId;

    const versions = await Version.find(filter)
      .populate('createdBy', 'name email')
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    res.json({ versions });
  })
);

router.post(
  '/versions/:id/restore',
  asyncHandler(async (req, res) => {
    const ver = await Version.findById(req.params.id).lean();
    if (!ver) throw new AppError('Version not found', 404, 'VERSION_NOT_FOUND');

    if (ver.entityType === 'block') {
      const { _id, ...rest } = ver.snapshot;
      await Block.findByIdAndUpdate(ver.entityId, rest);
    } else if (ver.entityType === 'page' && ver.snapshot?.page) {
      const { _id, ...rest } = ver.snapshot.page;
      await Page.findByIdAndUpdate(ver.entityId, rest);
      if (Array.isArray(ver.snapshot.blocks)) {
        for (const b of ver.snapshot.blocks) {
          await Block.findByIdAndUpdate(b._id, { content: b.content, hidden: b.hidden });
        }
      }
    } else if (ver.entityType === 'site-snapshot' && ver.snapshot?.theme) {
      await Site.findByIdAndUpdate(ver.siteId, { theme: ver.snapshot.theme });
    }

    invalidateSiteCache(ver.siteId);
    res.json({ message: 'Restored successfully' });
  })
);

export default router;
