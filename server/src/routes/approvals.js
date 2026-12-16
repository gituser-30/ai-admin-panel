import { Router } from 'express';
import { z } from 'zod';
import { Page } from '../models/Page.js';
import { Block } from '../models/Block.js';
import { Version } from '../models/Version.js';
import { ApprovalRequest } from '../models/ApprovalRequest.js';
import { asyncHandler, AppError } from '../middleware/error.js';
import { validate } from '../middleware/validate.js';
import { authenticate } from '../middleware/auth.js';
import { requireSiteAccess } from '../middleware/role.js';
import {
  assertDepartmentAccess,
  assertSiteAccess,
  getUserDepartmentScope,
  requirePermission
} from '../middleware/permissions.js';
import { hasPermission, PERMISSIONS } from '../config/permissions.js';
import { invalidateSiteCache } from '../services/renderer/renderPage.js';
import { logAudit } from '../utils/audit.js';

/** Nobody approves or rejects their own submission (F11.8). Superadmin is exempt. */
function assertReviewable(user, page) {
  if (
    page.approvalStatus === 'pending_review' &&
    page.submittedForReviewBy &&
    String(page.submittedForReviewBy) === String(user._id) &&
    user.role !== 'superadmin'
  ) {
    throw new AppError('You cannot review a page you submitted yourself', 403, 'FORBIDDEN');
  }
}

const router = Router();
router.use(authenticate);

router.get(
  '/sites/:id/approvals',
  requirePermission(PERMISSIONS.PAGES_READ),
  requireSiteAccess('id'),
  asyncHandler(async (req, res) => {
    const filter = { siteId: req.params.id };
    if (req.query.status) filter.status = req.query.status;
    if (req.query.entityType) filter.entityType = req.query.entityType;

    const deptScope = getUserDepartmentScope(req.user);
    if (deptScope !== null) {
      filter.departmentId = { $in: deptScope };
    }

    const approvals = await ApprovalRequest.find(filter)
      .populate('requestedBy', 'name email role')
      .populate('reviewedBy', 'name email role')
      .populate('entityId', 'title path status approvalStatus')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    res.json({ approvals });
  })
);

router.post(
  '/pages/:id/submit-review',
  requirePermission(PERMISSIONS.PAGES_SUBMIT_REVIEW),
  validate({
    body: z.object({
      note: z.string().max(500).optional()
    }).optional()
  }),
  asyncHandler(async (req, res) => {
    const page = await Page.findById(req.params.id);
    if (!page) throw new AppError('Page not found', 404, 'PAGE_NOT_FOUND');

    assertSiteAccess(req.user, page.siteId);
    assertDepartmentAccess(req.user, page.departmentId);

    const note = req.body?.note || '';

    // Cancel any older pending request for this page
    await ApprovalRequest.updateMany(
      { entityType: 'page', entityId: page._id, status: 'pending' },
      { status: 'cancelled' }
    );

    const approval = await ApprovalRequest.create({
      siteId: page.siteId,
      departmentId: page.departmentId || null,
      entityType: 'page',
      entityId: page._id,
      status: 'pending',
      requestedBy: req.user._id,
      requestNote: note
    });

    page.approvalStatus = 'pending_review';
    page.submittedForReviewBy = req.user._id;
    page.submittedForReviewAt = new Date();
    page.reviewNote = '';
    page.updatedBy = req.user._id;
    await page.save();

    await logAudit({
      userId: req.user._id,
      siteId: page.siteId,
      action: 'page.submit_review',
      entityType: 'page',
      entityId: page._id,
      details: { approvalId: approval._id, note },
      ip: req.ip
    });

    res.status(201).json({ page, approval });
  })
);

router.post(
  '/pages/:id/approve',
  requirePermission(PERMISSIONS.PAGES_APPROVE),
  validate({
    body: z.object({
      note: z.string().max(500).optional(),
      publish: z.boolean().optional()
    }).optional()
  }),
  asyncHandler(async (req, res) => {
    const page = await Page.findById(req.params.id);
    if (!page) throw new AppError('Page not found', 404, 'PAGE_NOT_FOUND');

    assertSiteAccess(req.user, page.siteId);
    assertDepartmentAccess(req.user, page.departmentId);
    assertReviewable(req.user, page);

    const note = req.body?.note || '';
    const shouldPublish = Boolean(req.body?.publish);

    if (shouldPublish && !hasPermission(req.user, PERMISSIONS.PAGES_PUBLISH)) {
      throw new AppError('You do not have permission to publish this page', 403, 'FORBIDDEN');
    }

    const now = new Date();
    page.approvalStatus = 'approved';
    page.reviewedBy = req.user._id;
    page.reviewedAt = now;
    page.reviewNote = note;
    page.updatedBy = req.user._id;

    let version = null;
    if (shouldPublish) {
      const blocks = await Block.find({ _id: { $in: page.blockIds } }).lean();
      version = await Version.create({
        siteId: page.siteId,
        entityType: 'page',
        entityId: page._id,
        snapshot: { page: page.toObject(), blocks },
        note: note || 'Approved and published',
        createdBy: req.user._id
      });
      page.status = 'published';
      page.publishedVersionId = version._id;
      page.liveVersionId = null;
    }

    await page.save();

    const approval = await ApprovalRequest.findOneAndUpdate(
      { entityType: 'page', entityId: page._id, status: 'pending' },
      {
        status: 'approved',
        reviewedBy: req.user._id,
        reviewedAt: now,
        reviewNote: note,
        publishedOnApprove: shouldPublish
      },
      { new: true }
    );

    if (shouldPublish) {
      invalidateSiteCache(page.siteId);
    }

    await logAudit({
      userId: req.user._id,
      siteId: page.siteId,
      action: 'page.approve',
      entityType: 'page',
      entityId: page._id,
      details: { published: shouldPublish, note },
      ip: req.ip
    });

    res.json({ page, approval, ...(version ? { version } : {}) });
  })
);

router.post(
  '/pages/:id/reject',
  requirePermission(PERMISSIONS.PAGES_APPROVE),
  validate({
    body: z.object({
      note: z.string().max(500).optional()
    }).optional()
  }),
  asyncHandler(async (req, res) => {
    const page = await Page.findById(req.params.id);
    if (!page) throw new AppError('Page not found', 404, 'PAGE_NOT_FOUND');

    assertSiteAccess(req.user, page.siteId);
    assertDepartmentAccess(req.user, page.departmentId);
    assertReviewable(req.user, page);

    const note = req.body?.note || '';
    const now = new Date();

    page.approvalStatus = 'rejected';
    page.reviewedBy = req.user._id;
    page.reviewedAt = now;
    page.reviewNote = note;
    page.updatedBy = req.user._id;
    await page.save();

    const approval = await ApprovalRequest.findOneAndUpdate(
      { entityType: 'page', entityId: page._id, status: 'pending' },
      {
        status: 'rejected',
        reviewedBy: req.user._id,
        reviewedAt: now,
        reviewNote: note
      },
      { new: true }
    );

    await logAudit({
      userId: req.user._id,
      siteId: page.siteId,
      action: 'page.reject',
      entityType: 'page',
      entityId: page._id,
      details: { note },
      ip: req.ip
    });

    res.json({ page, approval });
  })
);

export default router;
