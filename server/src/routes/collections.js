import { Router } from 'express';
import { z } from 'zod';
import { Collection } from '../models/Collection.js';
import { CollectionItem } from '../models/CollectionItem.js';
import { Page } from '../models/Page.js';
import { Block } from '../models/Block.js';
import { asyncHandler, AppError } from '../middleware/error.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { requireSiteAccess } from '../middleware/role.js';
import { holdLiveVersion } from '../services/editor/liveVersion.js';
import {
  assertDepartmentAccess,
  assertSiteAccess,
  getUserDepartmentScope,
  requirePermission
} from '../middleware/permissions.js';
import { hasPermission, PERMISSIONS } from '../config/permissions.js';
import { sanitizeContent } from '../services/security/sanitizeContent.js';
import { invalidateSiteCache } from '../services/renderer/renderPage.js';
import { templatizeBlock } from '../services/clone/06-templatizer.js';
import { renderCollectionHtml, syncCollectionBlock } from '../services/editor/collectionSync.js';

const router = Router();
router.use(authenticate);

const ITEM_STATUSES = ['draft', 'published', 'archived'];

/** Only holders of collection_items:publish may make an item live (A2/F11.4). */
function resolveItemStatus(user, requested, fallback) {
  const wanted = ITEM_STATUSES.includes(requested) ? requested : fallback;
  if (wanted === 'published' && !hasPermission(user, PERMISSIONS.COLLECTION_ITEMS_PUBLISH)) {
    if (requested === 'published') {
      throw new AppError('You do not have permission to publish items', 403, 'FORBIDDEN');
    }
    return 'draft';
  }
  return wanted;
}

async function loadScopedCollection(collectionId, user) {
  const col = await Collection.findById(collectionId);
  if (!col) throw new AppError('List not found', 404, 'COLLECTION_NOT_FOUND');
  assertSiteAccess(user, col.siteId);
  assertDepartmentAccess(user, col.departmentId);
  return col;
}

router.get(
  '/sites/:id/collections',
  requirePermission(PERMISSIONS.COLLECTIONS_READ),
  requireSiteAccess('id'),
  asyncHandler(async (req, res) => {
    const filter = { siteId: req.params.id };
    const deptScope = getUserDepartmentScope(req.user);
    if (deptScope !== null) {
      filter.departmentId = { $in: deptScope };
    }
    const collections = await Collection.find(filter).lean();
    const enriched = await Promise.all(
      collections.map(async (c) => ({
        ...c,
        itemCount: await CollectionItem.countDocuments({ collectionId: c._id, deletedAt: null })
      }))
    );
    res.json({ collections: enriched });
  })
);

router.post(
  '/sites/:id/collections',
  requirePermission(PERMISSIONS.COLLECTIONS_CREATE),
  requireSiteAccess('id'),
  validate({
    body: z.object({
      name: z.string().min(1).max(120).transform((v) => v.replace(/[<>]/g, '')),
      slug: z.string().optional(),
      fields: z.array(z.any()).optional(),
      departmentId: z.string().nullable().optional()
    })
  }),
  asyncHandler(async (req, res) => {
    const { name, slug, fields = [], departmentId } = req.body;
    const deptScope = getUserDepartmentScope(req.user);
    const targetDepartmentId =
      departmentId !== undefined
        ? departmentId
        : deptScope !== null
          ? req.user.primaryDepartmentId || deptScope[0] || null
          : null;

    if (deptScope !== null) {
      assertDepartmentAccess(req.user, targetDepartmentId);
    }

    const cleanSlug = (slug || name).toLowerCase().replace(/[^a-z0-9-]+/g, '-');
    const col = await Collection.create({
      siteId: req.params.id,
      departmentId: targetDepartmentId || null,
      name,
      slug: cleanSlug,
      fields
    });
    res.status(201).json({ collection: col });
  })
);

router.patch(
  '/collections/:id',
  requirePermission(PERMISSIONS.COLLECTIONS_UPDATE),
  asyncHandler(async (req, res) => {
    const col = await loadScopedCollection(req.params.id, req.user);
    if (req.body.name !== undefined) col.name = String(req.body.name).replace(/[<>]/g, '').trim();
    if (req.body.fields !== undefined) col.fields = req.body.fields;
    await col.save();
    await syncCollectionBlock(col._id);
    res.json({ collection: col });
  })
);

router.post(
  '/collections/:id/add-to-page',
  requirePermission(PERMISSIONS.COLLECTIONS_UPDATE),
  asyncHandler(async (req, res) => {
    const col = await loadScopedCollection(req.params.id, req.user);
    const { pageId, layout = 'cards' } = req.body;
    if (!pageId) throw new AppError('Please choose a page', 400, 'BAD_REQUEST');

    const page = await Page.findOne({ _id: pageId, siteId: col.siteId, deletedAt: null });
    if (!page) throw new AppError('Page not found', 404, 'PAGE_NOT_FOUND');
    assertDepartmentAccess(req.user, page.departmentId);

    const items = await CollectionItem.find({
      collectionId: col._id,
      deletedAt: null,
      status: 'published'
    })
      .sort({ order: 1, createdAt: -1 })
      .lean();

    const html = renderCollectionHtml(col, items, layout);
    const { template, schema, content } = templatizeBlock(html, col.name);

    const block = await Block.create({
      siteId: col.siteId,
      type: 'collection-list',
      name: col.name,
      template,
      schema,
      content: sanitizeContent(schema, content),
      isGlobal: false,
      locked: false,
      version: 1
    });

    col.listTemplateBlockId = block._id;
    await col.save();

    await holdLiveVersion(req.user, { pageId: page._id });
    page.blockIds.push(block._id);
    await page.save();
    invalidateSiteCache(col.siteId);

    res.status(201).json({ block, page });
  })
);

router.delete(
  '/collections/:id',
  requirePermission(PERMISSIONS.COLLECTIONS_DELETE),
  asyncHandler(async (req, res) => {
    const col = await loadScopedCollection(req.params.id, req.user);
    await Collection.findByIdAndDelete(col._id);
    await CollectionItem.deleteMany({ collectionId: col._id });
    invalidateSiteCache(col.siteId);
    res.json({ message: 'List deleted' });
  })
);

// Items
router.get(
  '/collections/:id/items',
  requirePermission(PERMISSIONS.COLLECTION_ITEMS_READ),
  asyncHandler(async (req, res) => {
    const col = await loadScopedCollection(req.params.id, req.user);
    const items = await CollectionItem.find({ collectionId: col._id, deletedAt: null })
      .sort({ order: 1, createdAt: -1 })
      .lean();
    res.json({ items });
  })
);

router.post(
  '/collections/:id/items',
  requirePermission(PERMISSIONS.COLLECTION_ITEMS_CREATE),
  asyncHandler(async (req, res) => {
    const col = await loadScopedCollection(req.params.id, req.user);

    const data = sanitizeContent(null, req.body.data);
    const title = String(data.title || 'item');
    const slug = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}-${Date.now().toString().slice(-4)}`;
    const count = await CollectionItem.countDocuments({ collectionId: col._id });

    const item = await CollectionItem.create({
      collectionId: col._id,
      siteId: col.siteId,
      departmentId: col.departmentId || null,
      data,
      slug,
      status: resolveItemStatus(
        req.user,
        req.body.status,
        hasPermission(req.user, PERMISSIONS.COLLECTION_ITEMS_PUBLISH) ? 'published' : 'draft'
      ),
      publishedAt: req.body.publishedAt || new Date(),
      order: count
    });

    await syncCollectionBlock(col._id);
    invalidateSiteCache(col.siteId);
    res.status(201).json({ item });
  })
);

router.patch(
  '/collections/:id/items/:itemId',
  requirePermission(PERMISSIONS.COLLECTION_ITEMS_UPDATE),
  asyncHandler(async (req, res) => {
    const col = await loadScopedCollection(req.params.id, req.user);
    const item = await CollectionItem.findOneAndUpdate(
      { _id: req.params.itemId, collectionId: col._id },
      {
        ...(req.body.data ? { data: sanitizeContent(null, req.body.data) } : {}),
        ...(req.body.status ? { status: resolveItemStatus(req.user, req.body.status, null) } : {}),
        ...(req.body.publishedAt ? { publishedAt: req.body.publishedAt } : {})
      },
      { new: true }
    );
    if (!item) throw new AppError('Item not found', 404, 'ITEM_NOT_FOUND');
    await syncCollectionBlock(col._id);
    invalidateSiteCache(item.siteId);
    res.json({ item });
  })
);

router.delete(
  '/collections/:id/items/:itemId',
  requirePermission(PERMISSIONS.COLLECTION_ITEMS_DELETE),
  asyncHandler(async (req, res) => {
    const col = await loadScopedCollection(req.params.id, req.user);
    const item = await CollectionItem.findOneAndUpdate(
      { _id: req.params.itemId, collectionId: col._id },
      { deletedAt: new Date() },
      { new: true }
    );
    if (!item) throw new AppError('Item not found', 404, 'ITEM_NOT_FOUND');
    await syncCollectionBlock(col._id);
    invalidateSiteCache(item.siteId);
    res.json({ message: 'Item deleted' });
  })
);

router.post(
  '/collections/:id/items/reorder',
  requirePermission(PERMISSIONS.COLLECTION_ITEMS_UPDATE),
  asyncHandler(async (req, res) => {
    const col = await loadScopedCollection(req.params.id, req.user);
    const { itemIds = [] } = req.body;
    await Promise.all(
      itemIds.map((id, idx) =>
        CollectionItem.findOneAndUpdate({ _id: id, collectionId: col._id }, { order: idx })
      )
    );
    await syncCollectionBlock(col._id);
    invalidateSiteCache(col.siteId);
    res.json({ ok: true });
  })
);

export default router;
