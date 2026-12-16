import { Router } from 'express';
import { z } from 'zod';
import { Page } from '../models/Page.js';
import { Block } from '../models/Block.js';
import { CollectionItem } from '../models/CollectionItem.js';
import { Media } from '../models/Media.js';
import { FormSubmission } from '../models/FormSubmission.js';
import { Version } from '../models/Version.js';
import { asyncHandler, AppError } from '../middleware/error.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { requireSiteAccess } from '../middleware/role.js';
import {
  assertDepartmentAccess,
  assertSiteAccess,
  getUserDepartmentScope,
  requirePermission
} from '../middleware/permissions.js';
import { FormDef } from '../models/FormDef.js';
import { hasPermission, PERMISSIONS } from '../config/permissions.js';
import { sanitizeContent } from '../services/security/sanitizeContent.js';
import { invalidateSiteCache } from '../services/renderer/renderPage.js';
import { escapeRegex } from '../utils/security.js';
import { logAudit } from '../utils/audit.js';

const router = Router();
router.use(authenticate);

async function searchMessages(req, regex) {
  if (!hasPermission(req.user, PERMISSIONS.FORMS_SUBMISSIONS_READ)) return [];
  const deptScope = getUserDepartmentScope(req.user);
  const filter = { siteId: req.params.id };
  if (deptScope !== null) {
    const forms = await FormDef.find({ siteId: req.params.id, departmentId: { $in: deptScope } }).select('_id').lean();
    filter.formId = { $in: forms.map((f) => f._id) };
  }
  const rows = await FormSubmission.find(filter)
    .sort({ createdAt: -1 })
    .limit(50)
    .select('formId data status createdAt')
    .lean();
  return rows.filter((r) => regex.test(JSON.stringify(r.data || {}))).slice(0, 10);
}

// Block ids a user may bulk-edit: everything for global roles, department pages for scoped roles
async function editableBlockFilter(user, siteId) {
  const deptScope = getUserDepartmentScope(user);
  if (deptScope === null) return { siteId };
  const pages = await Page.find({ siteId, departmentId: { $in: deptScope } }).select('blockIds').lean();
  const ids = pages.flatMap((p) => p.blockIds);
  return { siteId, isGlobal: { $ne: true }, _id: { $in: ids } };
}

const MAX_REPLACE_BLOCKS = 500;

// Unified Admin Search across pages, collection items, media, and messages
router.get(
  '/sites/:id/admin-search',
  requirePermission(PERMISSIONS.PAGES_READ),
  requireSiteAccess('id'),
  asyncHandler(async (req, res) => {
    const q = String(req.query.q || '').trim();
    if (!q) return res.json({ pages: [], items: [], media: [], messages: [] });

    const regex = new RegExp(escapeRegex(q), 'i');
    const deptScope = getUserDepartmentScope(req.user);
    const deptFilter = deptScope !== null ? { departmentId: { $in: deptScope } } : {};

    const [pages, items, media, messages] = await Promise.all([
      Page.find({ siteId: req.params.id, deletedAt: null, ...deptFilter, $or: [{ title: regex }, { path: regex }] })
        .select('title path status')
        .limit(10)
        .lean(),
      CollectionItem.find({ siteId: req.params.id, deletedAt: null, ...deptFilter, 'data.title': regex })
        .select('collectionId slug data.title status')
        .limit(10)
        .lean(),
      Media.find({ siteId: req.params.id, ...deptFilter, $or: [{ originalFilename: regex }, { alt: regex }] })
        .select('originalFilename url alt')
        .limit(10)
        .lean(),
      searchMessages(req, regex)
    ]);

    res.json({ pages, items, media, messages });
  })
);

// Find-and-replace preview across all blocks in a site
router.post(
  '/sites/:id/find-replace/preview',
  requirePermission(PERMISSIONS.BLOCKS_UPDATE, PERMISSIONS.BLOCKS_BULK_REPLACE),
  requireSiteAccess('id'),
  validate({
    body: z.object({
      find: z.string().min(1),
      caseSensitive: z.boolean().optional()
    })
  }),
  asyncHandler(async (req, res) => {
    const { find, caseSensitive = false } = req.body;
    const flags = caseSensitive ? 'g' : 'gi';
    const regex = new RegExp(escapeRegex(find), flags);
    const testRx = new RegExp(escapeRegex(find), caseSensitive ? '' : 'i');

    const blocks = await Block.find(await editableBlockFilter(req.user, req.params.id)).select('name type content').lean();
    const matches = [];

    for (const b of blocks) {
      for (const [k, v] of Object.entries(b.content || {})) {
        if (typeof v === 'string' && testRx.test(v)) {
          matches.push({ blockId: b._id, blockName: b.name, field: k, preview: v.slice(0, 160) });
        } else if (v && typeof v === 'object' && typeof v.label === 'string' && testRx.test(v.label)) {
          matches.push({ blockId: b._id, blockName: b.name, field: `${k}.label`, preview: v.label });
        }
      }
    }

    res.json({ matches, totalMatches: matches.length });
  })
);

// Find-and-replace apply (creates a Version snapshot per modified block for undo)
router.post(
  '/sites/:id/find-replace/apply',
  requirePermission(PERMISSIONS.BLOCKS_UPDATE, PERMISSIONS.BLOCKS_BULK_REPLACE),
  requireSiteAccess('id'),
  validate({
    body: z.object({
      find: z.string().min(1),
      replace: z.string(),
      caseSensitive: z.boolean().optional(),
      skipBlockIds: z.array(z.string()).optional()
    })
  }),
  asyncHandler(async (req, res) => {
    const { find, replace, caseSensitive = false, skipBlockIds = [] } = req.body;
    const skipSet = new Set(skipBlockIds);
    const regex = new RegExp(escapeRegex(find), caseSensitive ? 'g' : 'gi');
    const testRx = new RegExp(escapeRegex(find), caseSensitive ? '' : 'i');

    const blocks = await Block.find(await editableBlockFilter(req.user, req.params.id));
    let updatedBlocks = 0;
    const replacer = () => replace;
    const wouldChange = blocks.filter((b) => !skipSet.has(String(b._id)) && testRx.test(JSON.stringify(b.content || {}))).length;
    if (wouldChange > MAX_REPLACE_BLOCKS) {
      throw new AppError(`This would change ${wouldChange} sections. Narrow the search first.`, 400, 'TOO_MANY_MATCHES');
    }

    for (const block of blocks) {
      if (skipSet.has(String(block._id))) continue;
      let changed = false;
      const nextContent = { ...(block.content || {}) };

      for (const [k, v] of Object.entries(nextContent)) {
        if (typeof v === 'string' && testRx.test(v)) {
          nextContent[k] = v.replace(regex, replacer);
          changed = true;
        } else if (v && typeof v === 'object' && typeof v.label === 'string' && testRx.test(v.label)) {
          nextContent[k] = { ...v, label: v.label.replace(regex, replacer) };
          changed = true;
        }
      }

      if (changed) {
        await Version.create({
          siteId: block.siteId,
          entityType: 'block',
          entityId: block._id,
          snapshot: block.toObject(),
          note: `Find & Replace: "${find}" -> "${replace}"`,
          createdBy: req.user._id
        });
        block.content = sanitizeContent(block.schema, nextContent);
        block.version += 1;
        await block.save();
        updatedBlocks += 1;
      }
    }

    invalidateSiteCache(req.params.id);
    await logAudit({
      userId: req.user._id,
      siteId: req.params.id,
      action: 'site.find_replace',
      details: { find, replace, updatedBlocks },
      ip: req.ip
    });

    res.json({ updatedBlocks });
  })
);

// Bulk page actions (publish, unpublish, trash)
router.post(
  '/sites/:id/pages/bulk',
  requirePermission(PERMISSIONS.PAGES_UPDATE),
  requireSiteAccess('id'),
  validate({
    body: z.object({
      pageIds: z.array(z.string()).min(1),
      action: z.enum(['publish', 'unpublish', 'trash'])
    })
  }),
  asyncHandler(async (req, res) => {
    const { pageIds, action } = req.body;
    const needed = {
      publish: PERMISSIONS.PAGES_PUBLISH,
      unpublish: PERMISSIONS.PAGES_UNPUBLISH,
      trash: PERMISSIONS.PAGES_DELETE
    }[action];
    if (!hasPermission(req.user, needed)) {
      throw new AppError('You do not have permission to perform this action', 403, 'FORBIDDEN');
    }

    const deptScope = getUserDepartmentScope(req.user);
    const filter = {
      _id: { $in: pageIds },
      siteId: req.params.id,
      ...(deptScope !== null ? { departmentId: { $in: deptScope } } : {})
    };

    const update =
      action === 'publish'
        ? { status: 'published', liveVersionId: null, updatedBy: req.user._id }
        : action === 'unpublish'
          ? { status: 'draft', liveVersionId: null, updatedBy: req.user._id }
          : { deletedAt: new Date(), status: 'draft', updatedBy: req.user._id };

    const result = await Page.updateMany(filter, update);
    invalidateSiteCache(req.params.id);
    res.json({ modifiedCount: result.modifiedCount });
  })
);

// Media usage ("where is this picture used?")
router.get(
  '/media/:id/usage',
  requirePermission(PERMISSIONS.MEDIA_READ),
  asyncHandler(async (req, res) => {
    const media = await Media.findById(req.params.id).lean();
    if (!media) throw new AppError('Picture not found', 404, 'MEDIA_NOT_FOUND');
    assertSiteAccess(req.user, media.siteId);
    if (getUserDepartmentScope(req.user) !== null) assertDepartmentAccess(req.user, media.departmentId);

    const blocks = await Block.find({ siteId: media.siteId }).select('_id name content template').lean();
    const usedInBlockIds = blocks
      .filter((b) => JSON.stringify(b.content || {}).includes(media.url) || String(b.template || '').includes(media.url))
      .map((b) => b._id);

    const pages = await Page.find({ siteId: media.siteId, deletedAt: null, blockIds: { $in: usedInBlockIds } })
      .select('title path')
      .lean();

    res.json({ usedOnPages: pages, count: pages.length });
  })
);

export default router;
