import { Router } from 'express';
import { Menu } from '../models/Menu.js';
import { asyncHandler, AppError } from '../middleware/error.js';
import { authenticate } from '../middleware/auth.js';
import { requireSiteAccess } from '../middleware/role.js';
import { assertSiteAccess, requirePermission } from '../middleware/permissions.js';
import { PERMISSIONS } from '../config/permissions.js';
import { invalidateSiteCache } from '../services/renderer/renderPage.js';
import { safeUrl } from '../services/security/sanitizeContent.js';
import {
  ensureSiteMenusPopulated,
  extractSiteMenusFromBlocks,
  syncMenuToNavbarBlocks
} from '../services/editor/menuSync.js';

/** Menu labels and URLs end up in the navbar HTML: clean them on write (F1/F13). */
function cleanMenuItems(items, depth = 0) {
  if (!Array.isArray(items) || depth > 5) return [];
  return items.slice(0, 100).map((it) => ({
    id: String(it?.id ?? '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40),
    label: String(it?.label ?? '').replace(/[<>]/g, '').slice(0, 200),
    url: safeUrl(String(it?.url ?? '#')),
    newTab: Boolean(it?.newTab),
    isHomeIcon: Boolean(it?.isHomeIcon),
    children: cleanMenuItems(it?.children, depth + 1)
  }));
}

const router = Router();
router.use(authenticate);

router.get(
  '/sites/:id/menus',
  requirePermission(PERMISSIONS.MENUS_READ),
  requireSiteAccess('id'),
  asyncHandler(async (req, res) => {
    const menus = await ensureSiteMenusPopulated(req.params.id);
    res.json({ menus });
  })
);

router.post(
  '/sites/:id/menus/import',
  requirePermission(PERMISSIONS.MENUS_WRITE),
  requireSiteAccess('id'),
  asyncHandler(async (req, res) => {
    const extracted = await extractSiteMenusFromBlocks(req.params.id);
    for (const spec of extracted) {
      await Menu.findOneAndUpdate(
        { siteId: req.params.id, name: spec.name },
        { siteId: req.params.id, name: spec.name, items: cleanMenuItems(spec.items) },
        { upsert: true, new: true }
      );
    }
    const menus = await Menu.find({ siteId: req.params.id }).lean();
    res.json({ menus, imported: extracted.length });
  })
);

router.post(
  '/sites/:id/menus',
  requirePermission(PERMISSIONS.MENUS_WRITE),
  requireSiteAccess('id'),
  asyncHandler(async (req, res) => {
    const name = String(req.body.name || 'main').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) || 'main';
    const items = cleanMenuItems(req.body.items);
    const menu = await Menu.findOneAndUpdate(
      { siteId: req.params.id, name },
      { siteId: req.params.id, name, items },
      { upsert: true, new: true }
    );
    const syncedBlocks = await syncMenuToNavbarBlocks(req.params.id, name, items);
    invalidateSiteCache(req.params.id);
    res.status(201).json({ menu, syncedBlocks });
  })
);

router.patch(
  '/menus/:menuId',
  requirePermission(PERMISSIONS.MENUS_WRITE),
  asyncHandler(async (req, res) => {
    const existing = await Menu.findById(req.params.menuId).lean();
    if (!existing) throw new AppError('Menu not found', 404, 'MENU_NOT_FOUND');

    assertSiteAccess(req.user, existing.siteId);

    const items = cleanMenuItems(req.body.items);
    const menu = await Menu.findByIdAndUpdate(
      req.params.menuId,
      { items },
      { new: true }
    );
    const syncedBlocks = await syncMenuToNavbarBlocks(menu.siteId, menu.name, items);
    invalidateSiteCache(menu.siteId);
    res.json({ menu, syncedBlocks });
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
