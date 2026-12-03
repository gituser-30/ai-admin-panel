import { Router } from 'express';
import { Collection } from '../models/Collection.js';
import { CollectionItem } from '../models/CollectionItem.js';
import { asyncHandler, AppError } from '../middleware/error.js';
import { authenticate } from '../middleware/auth.js';
import { invalidateSiteCache } from '../services/renderer/renderPage.js';

const router = Router();
router.use(authenticate);

router.get(
  '/sites/:id/collections',
  asyncHandler(async (req, res) => {
    const collections = await Collection.find({ siteId: req.params.id }).lean();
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
  asyncHandler(async (req, res) => {
    const { name, slug, fields = [] } = req.body;
    const cleanSlug = (slug || name).toLowerCase().replace(/[^a-z0-9-]+/g, '-');
    const col = await Collection.create({
      siteId: req.params.id,
      name,
      slug: cleanSlug,
      fields
    });
    res.status(201).json({ collection: col });
  })
);

router.delete(
  '/collections/:id',
  asyncHandler(async (req, res) => {
    await Collection.findByIdAndDelete(req.params.id);
    await CollectionItem.deleteMany({ collectionId: req.params.id });
    res.json({ message: 'List deleted' });
  })
);

// Items
router.get(
  '/collections/:id/items',
  asyncHandler(async (req, res) => {
    const items = await CollectionItem.find({ collectionId: req.params.id, deletedAt: null })
      .sort({ order: 1, createdAt: -1 })
      .lean();
    res.json({ items });
  })
);

router.post(
  '/collections/:id/items',
  asyncHandler(async (req, res) => {
    const col = await Collection.findById(req.params.id);
    if (!col) throw new AppError('List not found', 404, 'COLLECTION_NOT_FOUND');

    const title = req.body.data?.title || 'item';
    const slug = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}-${Date.now().toString().slice(-4)}`;
    const count = await CollectionItem.countDocuments({ collectionId: col._id });

    const item = await CollectionItem.create({
      collectionId: col._id,
      siteId: col.siteId,
      data: req.body.data || {},
      slug,
      status: req.body.status || 'published',
      publishedAt: req.body.publishedAt || new Date(),
      order: count
    });

    invalidateSiteCache(col.siteId);
    res.status(201).json({ item });
  })
);

router.patch(
  '/collections/:id/items/:itemId',
  asyncHandler(async (req, res) => {
    const item = await CollectionItem.findByIdAndUpdate(
      req.params.itemId,
      {
        ...(req.body.data ? { data: req.body.data } : {}),
        ...(req.body.status ? { status: req.body.status } : {}),
        ...(req.body.publishedAt ? { publishedAt: req.body.publishedAt } : {})
      },
      { new: true }
    );
    if (!item) throw new AppError('Item not found', 404, 'ITEM_NOT_FOUND');
    invalidateSiteCache(item.siteId);
    res.json({ item });
  })
);

router.delete(
  '/collections/:id/items/:itemId',
  asyncHandler(async (req, res) => {
    const item = await CollectionItem.findByIdAndUpdate(
      req.params.itemId,
      { deletedAt: new Date() },
      { new: true }
    );
    if (!item) throw new AppError('Item not found', 404, 'ITEM_NOT_FOUND');
    invalidateSiteCache(item.siteId);
    res.json({ message: 'Item deleted' });
  })
);

router.post(
  '/collections/:id/items/reorder',
  asyncHandler(async (req, res) => {
    const { itemIds = [] } = req.body;
    await Promise.all(
      itemIds.map((id, idx) => CollectionItem.findByIdAndUpdate(id, { order: idx }))
    );
    res.json({ ok: true });
  })
);

export default router;
