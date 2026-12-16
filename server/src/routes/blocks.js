import { Router } from 'express';
import mongoose from 'mongoose';
import { Block } from '../models/Block.js';
import { Page } from '../models/Page.js';
import { Version } from '../models/Version.js';
import { asyncHandler, AppError } from '../middleware/error.js';
import { authenticate } from '../middleware/auth.js';
import { requireSiteAccess } from '../middleware/role.js';
import {
  assertDepartmentAccess,
  assertSiteAccess,
  getUserDepartmentScope,
  requirePermission
} from '../middleware/permissions.js';
import { hasPermission, PERMISSIONS } from '../config/permissions.js';
import { Site } from '../models/Site.js';
import { sanitizeContent } from '../services/security/sanitizeContent.js';
import { invalidateSiteCache } from '../services/renderer/renderPage.js';
import { holdLiveVersion } from '../services/editor/liveVersion.js';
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

async function propagateSharedSiteBlock(block, user) {
  if (!['footer', 'navbar', 'header'].includes(block.type)) return 0;
  if (!block.isGlobal || getUserDepartmentScope(user) !== null) return 0;
  const res = await Block.updateMany(
    {
      siteId: block.siteId,
      _id: { $ne: block._id },
      type: block.type,
      name: block.name
    },
    {
      $set: {
        template: block.template,
        schema: block.schema,
        content: block.content,
        css: block.css,
        hidden: block.hidden
      },
      $inc: { version: 1 }
    }
  );
  return res.modifiedCount || 0;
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
  requirePermission(PERMISSIONS.BLOCKS_UPDATE),
  requireSiteAccess('id'),
  asyncHandler(async (req, res) => {
    const { siteId, pageId, templateKey, name, insertIndex } = req.body;
    if (!siteId || !templateKey || !mongoose.isValidObjectId(siteId)) {
      throw new AppError('siteId and templateKey are required', 400, 'BAD_REQUEST');
    }
    assertSiteAccess(req.user, siteId);
    if (!(await Site.exists({ _id: siteId }))) {
      throw new AppError('Website not found', 404, 'SITE_NOT_FOUND');
    }

    const tpl = SECTION_TEMPLATES.find((t) => t.key === templateKey);
    if (!tpl) {
      throw new AppError('Section template not found', 404, 'TEMPLATE_NOT_FOUND');
    }

    let page = null;
    if (pageId) {
      if (!mongoose.isValidObjectId(pageId)) throw new AppError('Page not found', 404, 'PAGE_NOT_FOUND');
      page = await Page.findById(pageId);
      if (!page || String(page.siteId) !== String(siteId)) {
        throw new AppError('Page not found', 404, 'PAGE_NOT_FOUND');
      }
      assertDepartmentAccess(req.user, page.departmentId);
    } else if (getUserDepartmentScope(req.user) !== null) {
      throw new AppError('Choose a page to add the section to', 400, 'BAD_REQUEST');
    }

    if (page) await holdLiveVersion(req.user, { pageId: page._id });

    const sectionName = typeof name === 'string' && name.trim() ? name.trim().replace(/[<>]/g, '').slice(0, 120) : tpl.name;
    const { template, schema, content } = templatizeBlock(tpl.html, sectionName);

    const block = await Block.create({
      siteId,
      type: tpl.type,
      name: sectionName,
      template,
      schema,
      content: sanitizeContent(schema, content),
      isGlobal: false,
      locked: false,
      version: 1
    });

    if (page) {
      const idx = typeof insertIndex === 'number' && insertIndex >= 0 && insertIndex <= page.blockIds.length
        ? insertIndex
        : page.blockIds.length;
      page.blockIds.splice(idx, 0, block._id);
      await page.save();
      invalidateSiteCache(page.siteId);
    }

    await Version.create({
      siteId: block.siteId,
      entityType: 'block',
      entityId: block._id,
      snapshot: block.toObject(),
      note: `Added new section "${block.name}"`,
      createdBy: req.user._id
    });
    await logAudit({ userId: req.user._id, siteId: block.siteId, action: 'block.create', entityType: 'block', entityId: block._id, details: { name: block.name }, ip: req.ip });

    res.status(201).json({ block });
  })
);

router.post(
  '/blocks/:id/dom-action',
  requirePermission(PERMISSIONS.BLOCKS_UPDATE),
  asyncHandler(async (req, res) => {
    const block = await Block.findById(req.params.id);
    if (!block) throw new AppError('Section not found', 404, 'BLOCK_NOT_FOUND');

    assertSiteAccess(req.user, block.siteId);
    await assertBlockDepartmentScope(req.user, block);

    const { template, schema, content } = applyDomAction(block, req.body);
    await holdLiveVersion(req.user, { blockId: block._id });
    block.template = template;
    block.schema = schema;
    block.content = sanitizeContent(schema, content);
    block.version += 1;
    await block.save();
    await propagateSharedSiteBlock(block, req.user);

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

    await holdLiveVersion(req.user, { blockId: block._id });

    if (content !== undefined) {
      block.content = sanitizeContent(block.schema, content);
    }

    if (hidden !== undefined) block.hidden = Boolean(hidden);
    if (name !== undefined) block.name = String(name).replace(/[<>]/g, '').slice(0, 120);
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
