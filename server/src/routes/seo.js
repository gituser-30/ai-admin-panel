import { Router } from 'express';
import { Site } from '../models/Site.js';
import { Page } from '../models/Page.js';
import { Block } from '../models/Block.js';
import { Redirect } from '../models/Redirect.js';
import { asyncHandler, AppError } from '../middleware/error.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();
router.use(authenticate);

router.get(
  '/sites/:id/seo',
  asyncHandler(async (req, res) => {
    const [site, pages, redirects] = await Promise.all([
      Site.findById(req.params.id).select('name domain headMeta settings').lean(),
      Page.find({ siteId: req.params.id, deletedAt: null }).select('title path status seo').lean(),
      Redirect.find({ siteId: req.params.id }).sort({ createdAt: -1 }).lean()
    ]);
    res.json({ site, pages, redirects });
  })
);

router.post(
  '/sites/:id/redirects',
  asyncHandler(async (req, res) => {
    const fromPath = req.body.fromPath.startsWith('/') ? req.body.fromPath : `/${req.body.fromPath}`;
    const toPath = req.body.toPath.startsWith('/') ? req.body.toPath : `/${req.body.toPath}`;
    const redirect = await Redirect.create({
      siteId: req.params.id,
      fromPath,
      toPath,
      statusCode: req.body.statusCode || 301
    });
    res.status(201).json({ redirect });
  })
);

router.delete(
  '/redirects/:redirectId',
  asyncHandler(async (req, res) => {
    await Redirect.findByIdAndDelete(req.params.redirectId);
    res.json({ message: 'Redirect removed' });
  })
);

// Link checker across all blocks
router.get(
  '/sites/:id/link-check',
  asyncHandler(async (req, res) => {
    const pages = await Page.find({ siteId: req.params.id, deletedAt: null }).select('path title').lean();
    const validPaths = new Set(pages.map((p) => p.path));
    const blocks = await Block.find({ siteId: req.params.id }).select('name content').lean();

    const broken = [];
    for (const b of blocks) {
      for (const [k, v] of Object.entries(b.content || {})) {
        if (v && typeof v === 'object' && typeof v.url === 'string' && v.url.startsWith('/')) {
          const clean = v.url.split('?')[0].split('#')[0];
          if (clean !== '/' && !clean.startsWith('/assets/') && !validPaths.has(clean)) {
            broken.push({ blockName: b.name, field: k, url: v.url });
          }
        }
      }
    }

    res.json({ broken, checkedBlocks: blocks.length });
  })
);

export default router;
