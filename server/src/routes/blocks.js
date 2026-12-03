import { Router } from 'express';
import { Block } from '../models/Block.js';
import { Version } from '../models/Version.js';
import { asyncHandler, AppError } from '../middleware/error.js';
import { authenticate } from '../middleware/auth.js';
import { sanitizeRichText } from '../services/security/sanitizeHtml.js';
import { invalidateSiteCache } from '../services/renderer/renderPage.js';

const router = Router();
router.use(authenticate);

router.get(
  '/blocks/:id',
  asyncHandler(async (req, res) => {
    const block = await Block.findById(req.params.id).lean();
    if (!block) throw new AppError('Section not found', 404, 'BLOCK_NOT_FOUND');
    res.json({ block });
  })
);

router.patch(
  '/blocks/:id',
  asyncHandler(async (req, res) => {
    const block = await Block.findById(req.params.id);
    if (!block) throw new AppError('Section not found', 404, 'BLOCK_NOT_FOUND');

    const { content, hidden, name, template, css, locked } = req.body;

    // Only superadmin can edit raw template/css/locked
    if ((template !== undefined || css !== undefined || locked !== undefined) && req.user.role !== 'superadmin') {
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
  asyncHandler(async (req, res) => {
    const orig = await Block.findById(req.params.id).lean();
    if (!orig) throw new AppError('Section not found', 404, 'BLOCK_NOT_FOUND');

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
  asyncHandler(async (req, res) => {
    const blocks = await Block.find({ siteId: req.params.id })
      .select('name type thumbnailUrl isGlobal')
      .sort({ type: 1 })
      .lean();
    res.json({ blocks });
  })
);

export default router;
