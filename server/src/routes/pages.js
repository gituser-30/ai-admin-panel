import { Router } from 'express';
import { z } from 'zod';
import { Page } from '../models/Page.js';
import { Block } from '../models/Block.js';
import { Version } from '../models/Version.js';
import { asyncHandler, AppError } from '../middleware/error.js';
import { validate } from '../middleware/validate.js';
import { authenticate } from '../middleware/auth.js';
import { requireRole } from '../middleware/role.js';
import { invalidateSiteCache } from '../services/renderer/renderPage.js';
import { logAudit } from '../utils/audit.js';

const router = Router();
router.use(authenticate);

// List pages for a site
router.get(
  '/sites/:id/pages',
  asyncHandler(async (req, res) => {
    const pages = await Page.find({ siteId: req.params.id, deletedAt: null })
      .sort({ order: 1, createdAt: 1 })
      .lean();
    res.json({ pages });
  })
);

// List trash pages for a site
router.get(
  '/sites/:id/trash',
  asyncHandler(async (req, res) => {
    const pages = await Page.find({ siteId: req.params.id, deletedAt: { $ne: null } })
      .sort({ deletedAt: -1 })
      .lean();
    res.json({ pages });
  })
);

// Create a new page
router.post(
  '/sites/:id/pages',
  validate({
    body: z.object({
      title: z.string().min(1).max(150),
      path: z.string().min(1).max(200),
      copyFromPageId: z.string().optional()
    })
  }),
  asyncHandler(async (req, res) => {
    const cleanPath = req.body.path.startsWith('/') ? req.body.path : `/${req.body.path}`;
    const existing = await Page.findOne({ siteId: req.params.id, path: cleanPath });
    if (existing) {
      throw new AppError('A page with this web address already exists', 409, 'PATH_EXISTS');
    }

    let blockIds = [];
    if (req.body.copyFromPageId) {
      const source = await Page.findById(req.body.copyFromPageId).lean();
      if (source) {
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
    }

    const count = await Page.countDocuments({ siteId: req.params.id });
    const page = await Page.create({
      siteId: req.params.id,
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
  asyncHandler(async (req, res) => {
    const page = await Page.findById(req.params.pageId).lean();
    if (!page) throw new AppError('Page not found', 404, 'PAGE_NOT_FOUND');

    const blocks = await Block.find({ _id: { $in: page.blockIds } }).lean();
    const blockMap = new Map(blocks.map((b) => [b._id.toString(), b]));
    const orderedBlocks = page.blockIds.map((id) => blockMap.get(id.toString())).filter(Boolean);

    res.json({ page, blocks: orderedBlocks });
  })
);

// Update page metadata / SEO / status
router.patch(
  '/pages/:pageId',
  asyncHandler(async (req, res) => {
    const page = await Page.findById(req.params.pageId);
    if (!page) throw new AppError('Page not found', 404, 'PAGE_NOT_FOUND');

    const { title, path, seo, order, parentPageId, scheduledPublishAt } = req.body;
    if (title !== undefined) page.title = title;
    if (path !== undefined) page.path = path.startsWith('/') ? path : `/${path}`;
    if (seo !== undefined) page.seo = { ...page.seo.toObject(), ...seo };
    if (order !== undefined) page.order = order;
    if (parentPageId !== undefined) page.parentPageId = parentPageId;
    if (scheduledPublishAt !== undefined) page.scheduledPublishAt = scheduledPublishAt;
    page.updatedBy = req.user._id;

    await page.save();
    invalidateSiteCache(page.siteId);
    res.json({ page });
  })
);

// Soft delete page (to Trash)
router.delete(
  '/pages/:pageId',
  requireRole('superadmin', 'admin'),
  asyncHandler(async (req, res) => {
    const page = await Page.findByIdAndUpdate(
      req.params.pageId,
      { deletedAt: new Date(), status: 'draft' },
      { new: true }
    );
    if (!page) throw new AppError('Page not found', 404, 'PAGE_NOT_FOUND');
    invalidateSiteCache(page.siteId);
    await logAudit({ userId: req.user._id, siteId: page.siteId, action: 'page.trash', entityType: 'page', entityId: page._id });
    res.json({ message: 'Moved to Trash', page });
  })
);

// Restore from Trash
router.post(
  '/pages/:id/restore',
  asyncHandler(async (req, res) => {
    const page = await Page.findByIdAndUpdate(
      req.params.id,
      { deletedAt: null },
      { new: true }
    );
    if (!page) throw new AppError('Page not found', 404, 'PAGE_NOT_FOUND');
    res.json({ page });
  })
);

// Duplicate page
router.post(
  '/pages/:id/duplicate',
  asyncHandler(async (req, res) => {
    const orig = await Page.findById(req.params.id).lean();
    if (!orig) throw new AppError('Page not found', 404, 'PAGE_NOT_FOUND');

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
  asyncHandler(async (req, res) => {
    const page = await Page.findById(req.params.id);
    if (!page) throw new AppError('Page not found', 404, 'PAGE_NOT_FOUND');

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
    res.json({ page, version });
  })
);

router.post(
  '/pages/:id/unpublish',
  asyncHandler(async (req, res) => {
    const page = await Page.findByIdAndUpdate(
      req.params.id,
      { status: 'draft', updatedBy: req.user._id },
      { new: true }
    );
    if (!page) throw new AppError('Page not found', 404, 'PAGE_NOT_FOUND');
    invalidateSiteCache(page.siteId);
    res.json({ page });
  })
);

// Reorder / add / remove blocks on a page
router.put(
  '/pages/:id/blocks',
  validate({
    body: z.object({
      blockIds: z.array(z.string())
    })
  }),
  asyncHandler(async (req, res) => {
    const page = await Page.findByIdAndUpdate(
      req.params.id,
      { blockIds: req.body.blockIds, updatedBy: req.user._id },
      { new: true }
    );
    if (!page) throw new AppError('Page not found', 404, 'PAGE_NOT_FOUND');
    invalidateSiteCache(page.siteId);
    res.json({ page });
  })
);

export default router;
