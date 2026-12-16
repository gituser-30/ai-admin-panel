import { Router } from 'express';
import { z } from 'zod';
import { Site } from '../models/Site.js';
import { Page } from '../models/Page.js';
import { Block } from '../models/Block.js';
import { Redirect } from '../models/Redirect.js';
import { asyncHandler, AppError } from '../middleware/error.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { requireSiteAccess } from '../middleware/role.js';
import {
  assertSiteAccess,
  getUserDepartmentScope,
  requirePermission
} from '../middleware/permissions.js';
import { hasPermission, PERMISSIONS } from '../config/permissions.js';
import { safeUrl } from '../services/security/sanitizeContent.js';

function cleanRedirectPath(raw) {
  let v = String(raw ?? '').trim();
  if (!v.startsWith('/')) v = `/${v}`;
  if (!/^\/[A-Za-z0-9/_\-.~%]*$/.test(v) || v.startsWith('//')) {
    throw new AppError('Use a simple page address such as /about-us', 400, 'VALIDATION_ERROR');
  }
  return v.slice(0, 300);
}

/** Department-scoped users may only redirect addresses of their own pages. */
async function assertRedirectScope(user, siteId, fromPath) {
  const scope = getUserDepartmentScope(user);
  if (scope === null) return;
  const own = await Page.exists({ siteId, path: fromPath, departmentId: { $in: scope } });
  if (!own) throw new AppError('You can only redirect addresses of your own department pages', 403, 'FORBIDDEN');
}

const router = Router();
router.use(authenticate);

router.get(
  '/sites/:id/seo',
  requirePermission(PERMISSIONS.SEO_READ),
  requireSiteAccess('id'),
  asyncHandler(async (req, res) => {
    const pageFilter = { siteId: req.params.id, deletedAt: null };
    const deptScope = getUserDepartmentScope(req.user);
    if (deptScope !== null) {
      pageFilter.departmentId = { $in: deptScope };
    }

    const [site, pages, redirects] = await Promise.all([
      Site.findById(req.params.id).select('name domain headMeta settings').lean(),
      Page.find(pageFilter).select('title path status seo').lean(),
      Redirect.find({ siteId: req.params.id }).sort({ createdAt: -1 }).lean()
    ]);
    if (site?.settings && !hasPermission(req.user, PERMISSIONS.SITES_SETTINGS_HEAD)) {
      delete site.settings.customHeadHtml;
      delete site.settings.thirdPartyScripts;
    }
    res.json({ site, pages, redirects });
  })
);

router.post(
  '/sites/:id/redirects',
  requirePermission(PERMISSIONS.SEO_WRITE),
  requireSiteAccess('id'),
  validate({
    body: z.object({
      fromPath: z.string().min(1),
      toPath: z.string().min(1),
      statusCode: z.union([z.literal(301), z.literal(302)]).optional()
    })
  }),
  asyncHandler(async (req, res) => {
    const fromPath = cleanRedirectPath(req.body.fromPath);
    const toPath = cleanRedirectPath(req.body.toPath);
    if (fromPath === '/') throw new AppError('The home page cannot be redirected', 400, 'VALIDATION_ERROR');
    if (fromPath === toPath) throw new AppError('A page cannot redirect to itself', 400, 'VALIDATION_ERROR');
    // Follow the chain from toPath: it must not come back to fromPath
    let hop = toPath;
    for (let i = 0; i < 10; i += 1) {
      const next = await Redirect.findOne({ siteId: req.params.id, fromPath: hop }).lean();
      if (!next) break;
      if (next.toPath === fromPath) throw new AppError('This redirect would create a loop', 400, 'VALIDATION_ERROR');
      hop = next.toPath;
    }
    await assertRedirectScope(req.user, req.params.id, fromPath);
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
  requirePermission(PERMISSIONS.SEO_WRITE),
  asyncHandler(async (req, res) => {
    const existing = await Redirect.findById(req.params.redirectId).lean();
    if (!existing) throw new AppError('Redirect not found', 404, 'REDIRECT_NOT_FOUND');

    assertSiteAccess(req.user, existing.siteId);
    await assertRedirectScope(req.user, existing.siteId, existing.fromPath);

    await Redirect.findByIdAndDelete(req.params.redirectId);
    res.json({ message: 'Redirect removed' });
  })
);

// Link checker across all blocks
router.get(
  '/sites/:id/link-check',
  requirePermission(PERMISSIONS.SEO_READ),
  requireSiteAccess('id'),
  asyncHandler(async (req, res) => {
    const pages = await Page.find({ siteId: req.params.id, deletedAt: null }).select('path title').lean();
    const validPaths = new Set(pages.map((p) => p.path));
    const scope = getUserDepartmentScope(req.user);
    const blockFilter = { siteId: req.params.id };
    if (scope !== null) {
      const own = await Page.find({ siteId: req.params.id, departmentId: { $in: scope } }).select('blockIds').lean();
      blockFilter._id = { $in: own.flatMap((p) => p.blockIds) };
    }
    const blocks = await Block.find(blockFilter).select('name content').lean();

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
