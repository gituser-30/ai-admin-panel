import { Router } from 'express';
import { Block } from '../models/Block.js';
import { Page } from '../models/Page.js';
import { Version } from '../models/Version.js';
import { asyncHandler, AppError } from '../middleware/error.js';
import { authenticate } from '../middleware/auth.js';
import { requireSiteAccess } from '../middleware/role.js';
import {
  assertSiteAccess,
  getUserDepartmentScope,
  requirePermission
} from '../middleware/permissions.js';
import { hasPermission, PERMISSIONS } from '../config/permissions.js';
import { sanitizeRichText } from '../services/security/sanitizeHtml.js';
import { invalidateSiteCache } from '../services/renderer/renderPage.js';

const router = Router();
router.use(authenticate);

async function assertBlockDepartmentScope(user, block) {
  const deptScope = getUserDepartmentScope(user);
  if (deptScope === null) return;
  if (block.isGlobal) {
    throw new AppError('Department-scoped users cannot edit global sections', 403, 'FORBIDDEN');
  }
  const hasPage = await Page.exists({
    siteId: block.siteId,
    blockIds: block._id,
    departmentId: { $in: deptScope }
  });
  if (!hasPage) {
    throw new AppError('You do not have access to this department section', 403, 'FORBIDDEN');
  }
}

router.get(
  '/blocks/:id',
  requirePermission(PERMISSIONS.BLOCKS_READ),
  asyncHandler(async (req, res) => {
    const block = await Block.findById(req.params.id).lean();
    if (!block) throw new AppError('Section not found', 404, 'BLOCK_NOT_FOUND');

    assertSiteAccess(req.user, block.siteId);
    await assertBlockDepartmentScope(req.user, block);

    res.json({ block });
  })
);

router.patch(
  '/blocks/:id',
  requirePermission(PERMISSIONS.BLOCKS_UPDATE),
  asyncHandler(async (req, res) => {
    const block = await Block.findById(req.params.id);
    if (!block) throw new AppError('Section not found', 404, 'BLOCK_NOT_FOUND');

    assertSiteAccess(req.user, block.siteId);
    await assertBlockDepartmentScope(req.user, block);

    const { content, hidden, name, template, css, locked } = req.body;

    // Only superadmin (or users with BLOCKS_EDIT_CODE) can edit raw template/css/locked
    if (
      (template !== undefined || css !== undefined || locked !== undefined) &&
      !hasPermission(req.user, PERMISSIONS.BLOCKS_EDIT_CODE)
    ) {
      throw new AppError('Only superadmins can edit section code or lock settings', 403, 'FORBIDDEN');
    }

    if (content !== undefined) {
      // Sanitize richtext fields
      const sanitized = { ...content };
      for (const field of block.schema || []) {
        if (field.type === 'richtext' && typeof sanitized[field.key] === 'string') {
          sanitized[field.key] = sanitizeRichText(sanitized[field.key]);
        }
      }
      block.content = sanitized;
    }

    if (hidden !== undefined) block.hidden = Boolean(hidden);
    if (name !== undefined) block.name = name;
    if (template !== undefined) block.template = template;
    if (css !== undefined) block.css = css;
    if (locked !== undefined) block.locked = Boolean(locked);
    block.version += 1;

    await block.save();

    await Version.create({
      siteId: block.siteId,
      entityType: 'block',
      entityId: block._id,
      snapshot: block.toObject(),
      note: `Updated section "${block.name}"`,
      createdBy: req.user._id
    });

    invalidateSiteCache(block.siteId);
    res.json({ block });
  })
);

router.post(
  '/blocks/:id/duplicate',
  requirePermission(PERMISSIONS.BLOCKS_DUPLICATE),
  asyncHandler(async (req, res) => {
    const orig = await Block.findById(req.params.id).lean();
    if (!orig) throw new AppError('Section not found', 404, 'BLOCK_NOT_FOUND');

    assertSiteAccess(req.user, orig.siteId);
    await assertBlockDepartmentScope(req.user, orig);

    const { _id, createdAt, updatedAt, ...rest } = orig;
    const copy = await Block.create({
      ...rest,
      name: `${orig.name} (Copy)`,
      isGlobal: false,
      locked: false,
      version: 1
    });

    res.status(201).json({ block: copy });
  })
);

router.get(
  '/sites/:id/block-library',
  requirePermission(PERMISSIONS.BLOCKS_READ),
  requireSiteAccess('id'),
  asyncHandler(async (req, res) => {
    const blocks = await Block.find({ siteId: req.params.id })
      .select('name type thumbnailUrl isGlobal')
      .sort({ type: 1 })
      .lean();
    res.json({ blocks });
  })
);

export default router;
