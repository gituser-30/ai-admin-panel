import { Router } from 'express';
import { z } from 'zod';
import { Page } from '../models/Page.js';
import { Block } from '../models/Block.js';
import { Version } from '../models/Version.js';
import { Redirect } from '../models/Redirect.js';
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
import { PERMISSIONS } from '../config/permissions.js';
import { invalidateSiteCache } from '../services/renderer/renderPage.js';
import { logAudit } from '../utils/audit.js';
import { templatizeBlock } from '../services/clone/06-templatizer.js';
import { SECTION_TEMPLATES } from '../services/editor/sectionTemplates.js';

const router = Router();
router.use(authenticate);

// List pages for a site
router.get(
  '/sites/:id/pages',
  requirePermission(PERMISSIONS.PAGES_READ),
  requireSiteAccess('id'),
  asyncHandler(async (req, res) => {
    const filter = { siteId: req.params.id, deletedAt: null };
    const deptScope = getUserDepartmentScope(req.user);
    if (deptScope !== null) {
      filter.departmentId = { $in: deptScope };
    }
    const pages = await Page.find(filter)
      .sort({ order: 1, createdAt: 1 })
      .lean();
    res.json({ pages });
  })
);

// List trash pages for a site
router.get(
  '/sites/:id/trash',
  requirePermission(PERMISSIONS.PAGES_READ),
  requireSiteAccess('id'),
  asyncHandler(async (req, res) => {
    const filter = { siteId: req.params.id, deletedAt: { $ne: null } };
    const deptScope = getUserDepartmentScope(req.user);
    if (deptScope !== null) {
      filter.departmentId = { $in: deptScope };
    }
    const pages = await Page.find(filter)
      .sort({ deletedAt: -1 })
      .lean();
    res.json({ pages });
  })
);

// Create a new page
router.post(
  '/sites/:id/pages',
  requirePermission(PERMISSIONS.PAGES_CREATE),
  requireSiteAccess('id'),
  validate({
    body: z.object({
      title: z.string().min(1).max(150),
      path: z.string().min(1).max(200),
      copyFromPageId: z.string().optional(),
      includeSiteShell: z.boolean().optional().default(true),
      starterTemplateKey: z.string().optional().default('page-banner'),
      departmentId: z.string().nullable().optional()
    })
  }),
  asyncHandler(async (req, res) => {
    const deptScope = getUserDepartmentScope(req.user);
    const targetDepartmentId =
      req.body.departmentId !== undefined
        ? req.body.departmentId
        : deptScope !== null
          ? req.user.primaryDepartmentId || deptScope[0] || null
          : null;

    if (deptScope !== null) {
      assertDepartmentAccess(req.user, targetDepartmentId);
    }

    const cleanPath = req.body.path.startsWith('/') ? req.body.path : `/${req.body.path}`;
    const existing = await Page.findOne({ siteId: req.params.id, path: cleanPath });
    if (existing) {
      throw new AppError('A page with this web address already exists', 409, 'PATH_EXISTS');
    }

    let blockIds = [];
    if (req.body.copyFromPageId) {
      const source = await Page.findById(req.body.copyFromPageId).lean();
      if (source) {
        if (source.siteId.toString() !== req.params.id.toString()) {
          throw new AppError('Source page does not belong to this website', 403, 'FORBIDDEN');
        }
        assertDepartmentAccess(req.user, source.departmentId);
        for (const bId of source.blockIds) {
          const orig = await Block.findById(bId).lean();
          if (!orig) continue;
          if (orig.isGlobal) {
            blockIds.push(orig._id);
          } else {
            const { _id, createdAt, updatedAt, ...rest } = orig;
            const cloned = await Block.create(rest);
            blockIds.push(cloned._id);
          }
        }
      }
    } else {
      // Include header/navbar + starter section + footer so new pages match the college site
      let headerBlocks = [];
      let footerBlocks = [];
      if (req.body.includeSiteShell !== false) {
        const homePage = await Page.findOne({ siteId: req.params.id, path: '/', deletedAt: null }).lean()
          || await Page.findOne({ siteId: req.params.id, deletedAt: null }).lean();
        if (homePage?.blockIds?.length) {
          const homeBlocks = await Block.find({ _id: { $in: homePage.blockIds } }).lean();
          const byId = new Map(homeBlocks.map((b) => [String(b._id), b]));
          for (const bId of homePage.blockIds) {
            const b = byId.get(String(bId));
            if (!b) continue;
            if (b.type === 'header' || b.type === 'navbar') {
              const { _id, createdAt, updatedAt, ...rest } = b;
              const copy = b.isGlobal ? b : await Block.create({ ...rest, version: 1 });
              headerBlocks.push(copy._id);
            } else if (b.type === 'footer') {
              const { _id, createdAt, updatedAt, ...rest } = b;
              const copy = b.isGlobal ? b : await Block.create({ ...rest, version: 1 });
              footerBlocks.push(copy._id);
            }
          }
        }
      }

      const midBlocks = [];
      const tplKey = req.body.starterTemplateKey || 'page-banner';
      if (tplKey !== 'blank') {
        const tpl = SECTION_TEMPLATES.find((t) => t.key === tplKey) || SECTION_TEMPLATES.find((t) => t.key === 'page-banner');
        if (tpl) {
          const renderedHtml = tpl.html.replace('>Page Title<', `>${req.body.title}<`);
          const { template, schema, content } = templatizeBlock(renderedHtml, tpl.name);
          const created = await Block.create({
            siteId: req.params.id,
            type: tpl.type,
            name: tpl.name,
            template,
            schema,
            content,
            isGlobal: false,
            locked: false,
            version: 1
          });
          midBlocks.push(created._id);
        }
      }

      blockIds = [...headerBlocks, ...midBlocks, ...footerBlocks];
    }

    const count = await Page.countDocuments({ siteId: req.params.id });
    const page = await Page.create({
      siteId: req.params.id,
      departmentId: targetDepartmentId || null,
      title: req.body.title,
      slug: cleanPath === '/' ? 'home' : cleanPath.replace(/^\/+/, '').replace(/\//g, '-'),
      path: cleanPath,
      status: 'draft',
      blockIds,
      order: count,
      updatedBy: req.user._id
    });

    res.status(201).json({ page });
  })
);

// Get single page with populated blocks
router.get(
  '/pages/:pageId',
  requirePermission(PERMISSIONS.PAGES_READ),
  asyncHandler(async (req, res) => {
    const page = await Page.findById(req.params.pageId).lean();
    if (!page) throw new AppError('Page not found', 404, 'PAGE_NOT_FOUND');

    assertSiteAccess(req.user, page.siteId);
    assertDepartmentAccess(req.user, page.departmentId);

    const blocks = await Block.find({ _id: { $in: page.blockIds } }).lean();
    const blockMap = new Map(blocks.map((b) => [b._id.toString(), b]));
    const orderedBlocks = page.blockIds.map((id) => blockMap.get(id.toString())).filter(Boolean);

    res.json({ page, blocks: orderedBlocks });
  })
);

// Update page metadata / SEO / status
router.patch(
  '/pages/:pageId',
  requirePermission(PERMISSIONS.PAGES_UPDATE),
  asyncHandler(async (req, res) => {
    const page = await Page.findById(req.params.pageId);
    if (!page) throw new AppError('Page not found', 404, 'PAGE_NOT_FOUND');

    assertSiteAccess(req.user, page.siteId);
    assertDepartmentAccess(req.user, page.departmentId);

    const { title, path, seo, order, parentPageId, scheduledPublishAt, departmentId } = req.body;
    const oldPath = page.path;
    if (title !== undefined) page.title = title;
    if (path !== undefined) {
      const nextPath = path.startsWith('/') ? path : `/${path}`;
      if (nextPath !== oldPath) {
        await Redirect.findOneAndUpdate(
          { siteId: page.siteId, fromPath: oldPath },
          { siteId: page.siteId, fromPath: oldPath, toPath: nextPath, statusCode: 301 },
          { upsert: true }
        );
      }
      page.path = nextPath;
    }
    if (seo !== undefined) page.seo = { ...page.seo.toObject(), ...seo };
    if (order !== undefined) page.order = order;
    if (parentPageId !== undefined) page.parentPageId = parentPageId;
    if (scheduledPublishAt !== undefined) page.scheduledPublishAt = scheduledPublishAt;
    if (departmentId !== undefined) {
      if (getUserDepartmentScope(req.user) !== null) {
        assertDepartmentAccess(req.user, departmentId);
      }
      page.departmentId = departmentId || null;
    }
    page.updatedBy = req.user._id;

    await page.save();
    invalidateSiteCache(page.siteId);
    await logAudit({ userId: req.user._id, siteId: page.siteId, action: 'page.update', entityType: 'page', entityId: page._id, details: { title: page.title }, ip: req.ip });
    res.json({ page });
  })
);

// Soft delete page (to Trash)
router.delete(
  '/pages/:pageId',
  requirePermission(PERMISSIONS.PAGES_DELETE),
  asyncHandler(async (req, res) => {
    const existing = await Page.findById(req.params.pageId).lean();
    if (!existing) throw new AppError('Page not found', 404, 'PAGE_NOT_FOUND');

    assertSiteAccess(req.user, existing.siteId);
    assertDepartmentAccess(req.user, existing.departmentId);

    const page = await Page.findByIdAndUpdate(
      req.params.pageId,
      { deletedAt: new Date(), status: 'draft' },
      { new: true }
    );
    invalidateSiteCache(page.siteId);
    await logAudit({ userId: req.user._id, siteId: page.siteId, action: 'page.trash', entityType: 'page', entityId: page._id });
    res.json({ message: 'Moved to Trash', page });
  })
);

// Permanently delete page from Trash
router.delete(
  '/pages/:pageId/permanent',
  requirePermission(PERMISSIONS.PAGES_DELETE),
  asyncHandler(async (req, res) => {
    const existing = await Page.findById(req.params.pageId).lean();
    if (!existing) throw new AppError('Page not found', 404, 'PAGE_NOT_FOUND');

    assertSiteAccess(req.user, existing.siteId);
    assertDepartmentAccess(req.user, existing.departmentId);

    await Page.findByIdAndDelete(req.params.pageId);
    invalidateSiteCache(existing.siteId);
    await logAudit({
      userId: req.user._id,
      siteId: existing.siteId,
      action: 'page.delete_permanent',
      entityType: 'page',
      entityId: existing._id,
      details: { title: existing.title, path: existing.path },
      ip: req.ip
    });
    res.json({ message: 'Page permanently deleted' });
  })
);

// Restore from Trash
router.post(
  '/pages/:id/restore',
  requirePermission(PERMISSIONS.PAGES_RESTORE),
  asyncHandler(async (req, res) => {
    const existing = await Page.findById(req.params.id).lean();
    if (!existing) throw new AppError('Page not found', 404, 'PAGE_NOT_FOUND');

    assertSiteAccess(req.user, existing.siteId);
    assertDepartmentAccess(req.user, existing.departmentId);

    const page = await Page.findByIdAndUpdate(
      req.params.id,
      { deletedAt: null },
      { new: true }
    );
    res.json({ page });
  })
);

// Duplicate page
router.post(
  '/pages/:id/duplicate',
  requirePermission(PERMISSIONS.PAGES_DUPLICATE),
  asyncHandler(async (req, res) => {
    const orig = await Page.findById(req.params.id).lean();
    if (!orig) throw new AppError('Page not found', 404, 'PAGE_NOT_FOUND');

    assertSiteAccess(req.user, orig.siteId);
    assertDepartmentAccess(req.user, orig.departmentId);

    const newBlockIds = [];
    for (const bId of orig.blockIds) {
      const b = await Block.findById(bId).lean();
      if (!b) continue;
      if (b.isGlobal) {
        newBlockIds.push(b._id);
      } else {
        const { _id, createdAt, updatedAt, ...rest } = b;
        const copy = await Block.create(rest);
        newBlockIds.push(copy._id);
      }
    }

    const suffix = Date.now().toString().slice(-4);
    const copyPage = await Page.create({
      siteId: orig.siteId,
      departmentId: orig.departmentId || null,
      title: `${orig.title} (Copy)`,
      slug: `${orig.slug}-copy-${suffix}`,
      path: `${orig.path === '/' ? '' : orig.path}-copy-${suffix}`,
      status: 'draft',
      seo: orig.seo,
      blockIds: newBlockIds,
      updatedBy: req.user._id
    });

    res.status(201).json({ page: copyPage });
  })
);

// Publish / Unpublish
router.post(
  '/pages/:id/publish',
  requirePermission(PERMISSIONS.PAGES_PUBLISH),
  asyncHandler(async (req, res) => {
    const page = await Page.findById(req.params.id);
    if (!page) throw new AppError('Page not found', 404, 'PAGE_NOT_FOUND');

    assertSiteAccess(req.user, page.siteId);
    assertDepartmentAccess(req.user, page.departmentId);

    const blocks = await Block.find({ _id: { $in: page.blockIds } }).lean();
    const version = await Version.create({
      siteId: page.siteId,
      entityType: 'page',
      entityId: page._id,
      snapshot: { page: page.toObject(), blocks },
      note: req.body?.note || 'Published changes',
      createdBy: req.user._id
    });

    page.status = 'published';
    page.publishedVersionId = version._id;
    page.updatedBy = req.user._id;
    await page.save();

    invalidateSiteCache(page.siteId);
    await logAudit({ userId: req.user._id, siteId: page.siteId, action: 'page.publish', entityType: 'page', entityId: page._id, details: { title: page.title }, ip: req.ip });
    res.json({ page, version });
  })
);

router.post(
  '/pages/:id/unpublish',
  requirePermission(PERMISSIONS.PAGES_UNPUBLISH),
  asyncHandler(async (req, res) => {
    const existing = await Page.findById(req.params.id).lean();
    if (!existing) throw new AppError('Page not found', 404, 'PAGE_NOT_FOUND');

    assertSiteAccess(req.user, existing.siteId);
    assertDepartmentAccess(req.user, existing.departmentId);

    const page = await Page.findByIdAndUpdate(
      req.params.id,
      { status: 'draft', updatedBy: req.user._id },
      { new: true }
    );
    invalidateSiteCache(page.siteId);
    res.json({ page });
  })
);

// Reorder / add / remove blocks on a page
router.put(
  '/pages/:id/blocks',
  requirePermission(PERMISSIONS.PAGES_UPDATE),
  validate({
    body: z.object({
      blockIds: z.array(z.string())
    })
  }),
  asyncHandler(async (req, res) => {
    const existing = await Page.findById(req.params.id).lean();
    if (!existing) throw new AppError('Page not found', 404, 'PAGE_NOT_FOUND');

    assertSiteAccess(req.user, existing.siteId);
    assertDepartmentAccess(req.user, existing.departmentId);

    const uniqueBlockIds = [...new Set(req.body.blockIds)];
    if (uniqueBlockIds.length > 0) {
      const validCount = await Block.countDocuments({
        _id: { $in: uniqueBlockIds },
        siteId: existing.siteId
      });
      if (validCount !== uniqueBlockIds.length) {
        throw new AppError('One or more sections do not belong to this website', 403, 'FORBIDDEN');
      }
    }

    const page = await Page.findByIdAndUpdate(
      req.params.id,
      { blockIds: req.body.blockIds, updatedBy: req.user._id },
      { new: true }
    );
    invalidateSiteCache(page.siteId);
    res.json({ page });
  })
);

export default router;
