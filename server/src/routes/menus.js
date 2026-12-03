import { Router } from 'express';
import { Menu } from '../models/Menu.js';
import { asyncHandler, AppError } from '../middleware/error.js';
import { authenticate } from '../middleware/auth.js';
import { invalidateSiteCache } from '../services/renderer/renderPage.js';

const router = Router();
router.use(authenticate);

router.get(
  '/sites/:id/menus',
  asyncHandler(async (req, res) => {
    const menus = await Menu.find({ siteId: req.params.id }).lean();
    res.json({ menus });
  })
);

router.post(
  '/sites/:id/menus',
  asyncHandler(async (req, res) => {
    const { name = 'main', items = [] } = req.body;
    const menu = await Menu.findOneAndUpdate(
      { siteId: req.params.id, name },
      { siteId: req.params.id, name, items },
      { upsert: true, new: true }
    );
    invalidateSiteCache(req.params.id);
    res.status(201).json({ menu });
  })
);

router.patch(
  '/menus/:menuId',
  asyncHandler(async (req, res) => {
    const menu = await Menu.findByIdAndUpdate(
      req.params.menuId,
      { items: req.body.items || [] },
      { new: true }
    );
    if (!menu) throw new AppError('Menu not found', 404, 'MENU_NOT_FOUND');
    invalidateSiteCache(menu.siteId);
    res.json({ menu });
  })
);

router.delete(
  '/menus/:menuId',
  asyncHandler(async (req, res) => {
    await Menu.findByIdAndDelete(req.params.menuId);
    res.json({ message: 'Menu deleted' });
  })
);

export default router;
