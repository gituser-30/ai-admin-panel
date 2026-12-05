import { Router } from 'express';
import { Site } from '../models/Site.js';
import { asyncHandler, AppError } from '../middleware/error.js';
import { authenticate } from '../middleware/auth.js';
import { requireSiteAccess } from '../middleware/role.js';
import { requirePermission } from '../middleware/permissions.js';
import { hasPermission, PERMISSIONS } from '../config/permissions.js';
import { invalidateSiteCache } from '../services/renderer/renderPage.js';

const router = Router();
router.use(authenticate);

router.get(
  '/sites/:id/theme',
  requirePermission(PERMISSIONS.THEME_READ),
  requireSiteAccess('id'),
  asyncHandler(async (req, res) => {
    const site = await Site.findById(req.params.id).select('theme settings').lean();
    if (!site) throw new AppError('Website not found', 404, 'SITE_NOT_FOUND');
    res.json({ theme: site.theme, settings: site.settings });
  })
);

router.patch(
  '/sites/:id/theme',
  requirePermission(PERMISSIONS.THEME_UPDATE),
  requireSiteAccess('id'),
  asyncHandler(async (req, res) => {
    const site = await Site.findById(req.params.id);
    if (!site) throw new AppError('Website not found', 404, 'SITE_NOT_FOUND');

    if (req.body.globalCss !== undefined) {
      if (!hasPermission(req.user, PERMISSIONS.THEME_EDIT_GLOBAL_CSS)) {
        throw new AppError('Only superadmins can edit global CSS', 403, 'FORBIDDEN');
      }
      site.theme.globalCss = req.body.globalCss;
    }
    if (req.body.cssVariables) {
      site.theme.cssVariables = { ...site.theme.cssVariables, ...req.body.cssVariables };
    }
    if (req.body.design !== undefined) {
      site.theme.design = { ...(site.theme.design || {}), ...req.body.design };
    }
    if (req.body.logoMediaId !== undefined) {
      site.settings.logoMediaId = req.body.logoMediaId;
    }
    if (req.body.faviconMediaId !== undefined) {
      site.settings.faviconMediaId = req.body.faviconMediaId;
    }

    await site.save();
    invalidateSiteCache(site._id);
    res.json({ theme: site.theme, settings: site.settings });
  })
);

router.post(
  '/sites/:id/theme/reset',
  requirePermission(PERMISSIONS.THEME_RESET),
  requireSiteAccess('id'),
  asyncHandler(async (req, res) => {
    const site = await Site.findById(req.params.id);
    if (!site) throw new AppError('Website not found', 404, 'SITE_NOT_FOUND');
    site.theme.cssVariables = site.theme.originalCssVariables || {};
    site.theme.design = {};
    await site.save();
    invalidateSiteCache(site._id);
    res.json({ theme: site.theme });
  })
);

export default router;
