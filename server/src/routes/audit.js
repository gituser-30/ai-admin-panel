import { Router } from 'express';
import { AuditLog } from '../models/AuditLog.js';
import { asyncHandler } from '../middleware/error.js';
import { authenticate } from '../middleware/auth.js';
import { requireRole } from '../middleware/role.js';
import { escapeRegex } from '../utils/security.js';

const router = Router();
router.use(authenticate);
router.use(requireRole('superadmin'));

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const filter = {};
    if (req.query.siteId) filter.siteId = req.query.siteId;
    if (req.query.action) filter.action = req.query.action;
    if (req.query.q && String(req.query.q).trim()) {
      const regex = new RegExp(escapeRegex(String(req.query.q).trim()), 'i');
      filter.$or = [{ action: regex }, { entityType: regex }, { entityId: regex }];
    }

    const limit = Math.min(Math.max(parseInt(req.query.limit || '100', 10) || 100, 1), 500);

    const logs = await AuditLog.find(filter)
      .populate('userId', 'name email role')
      .populate('siteId', 'name domain')
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();

    res.json({ logs });
  })
);

export default router;
