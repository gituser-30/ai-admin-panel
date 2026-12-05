import { Router } from 'express';
import { Menu } from '../models/Menu.js';
import { asyncHandler, AppError } from '../middleware/error.js';
import { authenticate } from '../middleware/auth.js';
import { requireSiteAccess } from '../middleware/role.js';
import { assertSiteAccess, requirePermission } from '../middleware/permissions.js';
import { PERMISSIONS } from '../config/permissions.js';
import { invalidateSiteCache } from '../services/renderer/renderPage.js';

const router = Router();
router.use(authenticate);

router.get(
  '/sites/:id/menus',
  requirePermission(PERMISSIONS.MENUS_READ),
  requireSiteAccess('id'),
  asyncHandler(async (req, res) => {
    const menus = await Menu.find({ siteId: req.params.id }).lean();
    res.json({ menus });
  })
);

router.post(
  '/sites/:id/menus',
  requirePermission(PERMISSIONS.MENUS_WRITE),
  requireSiteAccess('id'),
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
  requirePermission(PERMISSIONS.MENUS_WRITE),
  asyncHandler(async (req, res) => {
    const existing = await Menu.findById(req.params.menuId).lean();
    if (!existing) throw new AppError('Menu not found', 404, 'MENU_NOT_FOUND');

    assertSiteAccess(req.user, existing.siteId);

    const menu = await Menu.findByIdAndUpdate(
      req.params.menuId,
      { items: req.body.items || [] },
      { new: true }
    );
    invalidateSiteCache(menu.siteId);
    res.json({ menu });
  })
);

router.delete(
  '/menus/:menuId',
  requirePermission(PERMISSIONS.MENUS_WRITE),
  asyncHandler(async (req, res) => {
    const existing = await Menu.findById(req.params.menuId).lean();
    if (!existing) throw new AppError('Menu not found', 404, 'MENU_NOT_FOUND');

    assertSiteAccess(req.user, existing.siteId);

    await Menu.findByIdAndDelete(req.params.menuId);
    invalidateSiteCache(existing.siteId);
    res.json({ message: 'Menu deleted' });
  })
);

export default router;
