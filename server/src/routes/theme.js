import { Router } from 'express';
import mongoose from 'mongoose';
import { Site } from '../models/Site.js';
import { asyncHandler, AppError } from '../middleware/error.js';
import { authenticate } from '../middleware/auth.js';
import { requireSiteAccess } from '../middleware/role.js';
import { requirePermission } from '../middleware/permissions.js';
import { hasPermission, PERMISSIONS } from '../config/permissions.js';
import { validateCssVariables, validateDesign } from '../services/security/validators.js';
import { invalidateSiteCache } from '../services/renderer/renderPage.js';

const router = Router();
router.use(authenticate);

function withoutHeadCode(user, settings) {
  if (!settings || hasPermission(user, PERMISSIONS.SITES_SETTINGS_HEAD)) return settings;
  const { customHeadHtml, ...rest } = typeof settings.toObject === 'function' ? settings.toObject() : settings;
  return rest;
}

router.get(
  '/sites/:id/theme',
  requirePermission(PERMISSIONS.THEME_READ),
  requireSiteAccess('id'),
  asyncHandler(async (req, res) => {
    const site = await Site.findById(req.params.id).select('theme settings').lean();
    if (!site) throw new AppError('Website not found', 404, 'SITE_NOT_FOUND');
    res.json({ theme: site.theme, settings: withoutHeadCode(req.user, site.settings) });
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
      site.theme.cssVariables = { ...site.theme.cssVariables, ...validateCssVariables(req.body.cssVariables) };
    }
    if (req.body.design !== undefined) {
      site.theme.design = { ...(site.theme.design || {}), ...validateDesign(req.body.design) };
    }
    for (const key of ['logoMediaId', 'faviconMediaId']) {
      if (req.body[key] !== undefined) {
        const v = req.body[key];
        if (v !== null && v !== '' && !mongoose.isValidObjectId(v)) {
          throw new AppError('Invalid picture', 400, 'VALIDATION_ERROR');
        }
        site.settings[key] = v || null;
      }
    }

    await site.save();
    invalidateSiteCache(site._id);
    res.json({ theme: site.theme, settings: withoutHeadCode(req.user, site.settings) });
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
