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
import { logAudit } from '../utils/audit.js';
import { templatizeBlock } from '../services/clone/06-templatizer.js';
import { applyDomAction } from '../services/editor/domOperations.js';
import { SECTION_TEMPLATES } from '../services/editor/sectionTemplates.js';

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
  '/section-templates',
  asyncHandler(async (_req, res) => {
    res.json({
      templates: SECTION_TEMPLATES.map(({ key, name, type, description }) => ({
        key,
        name,
        type,
        description
      }))
    });
  })
);

router.post(
  '/blocks',
  asyncHandler(async (req, res) => {
    const { siteId, pageId, templateKey, name, insertIndex } = req.body;
    if (!siteId || !templateKey) {
      throw new AppError('siteId and templateKey are required', 400, 'BAD_REQUEST');
    }

    const tpl = SECTION_TEMPLATES.find((t) => t.key === templateKey);
    if (!tpl) {
      throw new AppError('Section template not found', 404, 'TEMPLATE_NOT_FOUND');
    }

    const sectionName = name || tpl.name;
    const { template, schema, content } = templatizeBlock(tpl.html, sectionName);

    const block = await Block.create({
      siteId,
      type: tpl.type,
      name: sectionName,
      template,
      schema,
      content,
      isGlobal: false,
      locked: false,
      version: 1
    });

    if (pageId) {
      const page = await Page.findById(pageId);
      if (page) {
        const idx = typeof insertIndex === 'number' && insertIndex >= 0 && insertIndex <= page.blockIds.length
          ? insertIndex
          : page.blockIds.length;
        page.blockIds.splice(idx, 0, block._id);
        await page.save();
        invalidateSiteCache(page.siteId);
      }
    }

    res.status(201).json({ block });
  })
);

router.post(
  '/blocks/:id/dom-action',
  asyncHandler(async (req, res) => {
    const block = await Block.findById(req.params.id);
    if (!block) throw new AppError('Section not found', 404, 'BLOCK_NOT_FOUND');

    const { template, schema, content } = applyDomAction(block, req.body);
    block.template = template;
    block.schema = schema;
    block.content = content;
    block.version += 1;
    await block.save();

    await Version.create({
      siteId: block.siteId,
      entityType: 'block',
      entityId: block._id,
      snapshot: block.toObject(),
      note: `Visual edit (${req.body.action}) on "${block.name}"`,
      createdBy: req.user._id
    });

    invalidateSiteCache(block.siteId);
    await logAudit({ userId: req.user._id, siteId: block.siteId, action: 'block.update', entityType: 'block', entityId: block._id, details: { name: block.name }, ip: req.ip });
    res.json({ block });
  })
);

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
    await logAudit({ userId: req.user._id, siteId: block.siteId, action: 'block.update', entityType: 'block', entityId: block._id, details: { name: block.name }, ip: req.ip });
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

    await logAudit({ userId: req.user._id, siteId: copy.siteId, action: 'block.duplicate', entityType: 'block', entityId: copy._id, details: { sourceBlockId: orig._id }, ip: req.ip });
    res.status(201).json({ block: copy });
  })
);

router.get(
  '/section-templates',
  asyncHandler(async (_req, res) => {
    res.json({
      templates: SECTION_TEMPLATES.map(({ key, name, type, description }) => ({
        key,
        name,
        type,
        description
      }))
    });
  })
);

router.post(
  '/blocks',
  asyncHandler(async (req, res) => {
    const { siteId, pageId, templateKey, insertIndex } = req.body;
    const tpl = SECTION_TEMPLATES.find((t) => t.key === templateKey);
    if (!tpl) {
      throw new AppError('Section template not found', 404, 'TEMPLATE_NOT_FOUND');
    }

    const { template, schema, content } = templatizeBlock(tpl.html, tpl.name);
    const block = await Block.create({
      siteId,
      type: tpl.type,
      name: tpl.name,
      template,
      schema,
      content,
      isGlobal: false,
      locked: false,
      version: 1
    });

    if (pageId) {
      const page = await Page.findById(pageId);
      if (page) {
        const ids = [...page.blockIds];
        if (typeof insertIndex === 'number' && insertIndex >= 0 && insertIndex <= ids.length) {
          ids.splice(insertIndex, 0, block._id);
        } else {
          ids.push(block._id);
        }
        page.blockIds = ids;
        await page.save();
      }
    }

    await Version.create({
      siteId: block.siteId,
      entityType: 'block',
      entityId: block._id,
      snapshot: block.toObject(),
      note: `Added new section "${block.name}"`,
      createdBy: req.user._id
    });

    invalidateSiteCache(block.siteId);
    res.status(201).json({ block });
  })
);

router.post(
  '/blocks/:id/dom-action',
  asyncHandler(async (req, res) => {
    const block = await Block.findById(req.params.id);
    if (!block) throw new AppError('Section not found', 404, 'BLOCK_NOT_FOUND');

    const { template, schema, content } = applyDomAction(block, req.body);
    block.template = template;
    block.schema = schema;
    block.content = content;
    block.version += 1;
    await block.save();

    await Version.create({
      siteId: block.siteId,
      entityType: 'block',
      entityId: block._id,
      snapshot: block.toObject(),
      note: `Visual edit on "${block.name}" (${req.body.action})`,
      createdBy: req.user._id
    });

    invalidateSiteCache(block.siteId);
    await logAudit({ userId: req.user._id, siteId: block.siteId, action: 'block.update', entityType: 'block', entityId: block._id, details: { name: block.name }, ip: req.ip });
    res.json({ block });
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
