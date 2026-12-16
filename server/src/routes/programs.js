import { Router } from 'express';
import { z } from 'zod';
import { Program } from '../models/Program.js';
import { Page } from '../models/Page.js';
import { Menu } from '../models/Menu.js';
import { asyncHandler, AppError } from '../middleware/error.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { requireSiteAccess } from '../middleware/role.js';
import { assertSiteAccess, requirePermission } from '../middleware/permissions.js';
import { PERMISSIONS } from '../config/permissions.js';
import { invalidateSiteCache } from '../services/renderer/renderPage.js';
import { escapeRegex } from '../utils/security.js';
import { logAudit } from '../utils/audit.js';

const router = Router();
router.use(authenticate);

function makeSlug(name) {
  return (
    String(name || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || `program-${Date.now()}`
  );
}

async function ensureUniqueSlug(siteId, baseSlug, excludeId = null) {
  let slug = baseSlug;
  let counter = 2;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const query = { siteId, slug };
    if (excludeId) query._id = { $ne: excludeId };
    const exists = await Program.exists(query);
    if (!exists) return slug;
    slug = `${baseSlug}-${counter}`;
    counter += 1;
  }
}

const FRIENDLY_NAMES = {
  bscfashiondesign: 'B.Sc. (Fashion Design)',
  bscinteriordesign: 'B.Sc. (Interior Design)',
  bsccybersecuritycloudcomp: 'B.Sc. (Cyber Security & Cloud Computing)',
  bscaiml: 'B.Sc. (AI & Machine Learning)',
  'msc.(ds)': 'M.Sc. (Data Science)',
  'm.sc.(i.t.)': 'M.Sc. (Information Technology)',
  'b.sc.(i.t.)': 'B.Sc. (Information Technology)',
  'm.a.(eco)': 'M.A. (Economics)',
  'm.a.(psychology)': 'M.A. (Psychology)',
  'm.com(adv.a/c)': 'M.Com (Advanced Accountancy)',
  'm.com(business management)': 'M.Com (Business Management)',
  'm. com.(e-commerce)': 'M.Com (E-Commerce)'
};

function inferProgramMeta(title = '', pagePath = '') {
  const combined = `${title} ${pagePath}`.toLowerCase();
  let level = 'Undergraduate (UG)';
  if (/\b(m\.?com|m\.?a\.?|m\.?sc|postgraduate|pg)\b/i.test(combined)) {
    level = 'Postgraduate (PG)';
  } else if (/\b(ph\.?d|research|doctorate)\b/i.test(combined)) {
    level = 'Ph.D. / Research';
  } else if (/\b(junior|fyjc|syjc|hsc)\b/i.test(combined)) {
    level = 'Junior College';
  } else if (/\b(diploma|certificate|skill)\b/i.test(combined)) {
    level = 'Diploma / Certificate';
  }

  let stream = 'Commerce';
  if (/\b(it|i\.t\.|computer|cs|cyber|aiml|data science|science|b\.?sc|m\.?sc|bca|fashion|interior)\b/i.test(combined)) {
    stream = 'Science & IT';
  } else if (/\b(bms|b\.?m\.?s|management|bba|mba)\b/i.test(combined)) {
    stream = 'Management';
  } else if (/\b(arts|b\.?a\.?|m\.?a\.?|eco|economics|psychology|history|english|marathi)\b/i.test(combined)) {
    stream = 'Arts';
  }

  let cleanTitle = String(title || pagePath)
    .split('|')[0]
    .replace(/\s*-\s*NKT.*$/i, '')
    .trim();
  const mapped = FRIENDLY_NAMES[cleanTitle.toLowerCase()];
  if (mapped) cleanTitle = mapped;

  return { level, stream, cleanTitle: cleanTitle || pagePath };
}

const programBodySchema = z.object({
  name: z.string().min(1).max(200),
  shortName: z.string().max(60).optional().default(''),
  level: z
    .enum([
      'Undergraduate (UG)',
      'Postgraduate (PG)',
      'Junior College',
      'Diploma / Certificate',
      'Ph.D. / Research'
    ])
    .optional()
    .default('Undergraduate (UG)'),
  stream: z.string().max(100).optional().default('Commerce'),
  duration: z.string().max(100).optional().default('3 Years'),
  intake: z.string().max(100).optional().default(''),
  eligibility: z.string().max(500).optional().default(''),
  fees: z.string().max(300).optional().default(''),
  description: z.string().max(5000).optional().default(''),
  highlights: z.array(z.string()).optional().default([]),
  targetUrl: z.string().max(500).optional().default(''),
  syllabusUrl: z.string().max(500).optional().default(''),
  imageUrl: z.string().max(500).optional().default(''),
  featured: z.boolean().optional().default(false),
  order: z.coerce.number().int().optional().default(0),
  status: z.enum(['published', 'draft']).optional().default('published')
});

function normalizeSitePath(rawUrl = '') {
  let u = String(rawUrl || '').trim();
  if (!u || u === '#' || /^javascript:/i.test(u)) return '';
  if (/^https?:\/\//i.test(u)) {
    try {
      const parsed = new URL(u);
      u = parsed.pathname;
    } catch {
      return '';
    }
  }
  u = u.replace(/^\/sites\/[^/]+/, '');
  if (!u.startsWith('/')) u = `/${u}`;
  if (u.length > 1 && u.endsWith('/')) u = u.slice(0, -1);
  return u;
}

const DEGREE_TITLE_RX = /\b(b\.?com|m\.?com|b\.?sc|m\.?sc|b\.?a\.?|m\.?a\.?|bms|b\.?m\.?s|baf|bbi|bfm|bmm|bamc|junior college|ph\.?d)\b/i;

const FILE_EXT_RX = /\.(pdf|docx?|xlsx?|pptx?|jpg|jpeg|png|webp|gif|zip|rar)$/i;
const SUBTAB_RX = /\/programme\/[^/]+\/(syllabus|result|faculty|activities|timetable|achievements|placement|profile)/i;

async function syncProgramsFromSite(siteId, userId) {
  // Load all published Pages for this site so every imported Program links to a real working page
  const allPublishedPages = await Page.find({ siteId, deletedAt: null, status: 'published' })
    .select('title path')
    .lean();
  const publishedExact = new Set(allPublishedPages.map((p) => p.path));
  const publishedLowerMap = new Map(allPublishedPages.map((p) => [p.path.toLowerCase(), p.path]));

  // Remove previously auto-imported broken/file/homepage entries that cause 404s
  const existingAll = await Program.find({ siteId }).select('_id targetUrl name slug').lean();
  const invalidIds = [];
  for (const p of existingAll) {
    const t = String(p.targetUrl || '').trim();
    if (
      !t ||
      t === '/' ||
      FILE_EXT_RX.test(t) ||
      (!t.startsWith('/programs/') && !publishedLowerMap.has(t.toLowerCase()))
    ) {
      invalidIds.push(p._id);
    }
  }
  if (invalidIds.length > 0) {
    await Program.deleteMany({ _id: { $in: invalidIds } });
  }

  const remaining = await Program.find({ siteId }).select('targetUrl name slug').lean();
  const seenUrls = new Set(remaining.map((p) => normalizeSitePath(p.targetUrl).toLowerCase()).filter(Boolean));
  const seenNames = new Set(remaining.map((p) => p.name.toLowerCase().trim()));
  const candidates = [];

  // 1. Scan published Program Pages
  for (const p of allPublishedPages) {
    const cleanPath = normalizeSitePath(p.path);
    if (!cleanPath || cleanPath === '/' || FILE_EXT_RX.test(cleanPath)) continue;
    const isProgramPage =
      /\/programme\/[^/]+\/Home\/department-site$/i.test(cleanPath) ||
      /\/academics\/programme\//i.test(cleanPath);
    if (!isProgramPage) continue;
    if (SUBTAB_RX.test(cleanPath)) continue;

    const { cleanTitle } = inferProgramMeta(p.title, cleanPath);
    if (!cleanTitle || /view more/i.test(cleanTitle)) continue;

    // Look up matching Syllabus page if it exists (e.g. /programme/bcom/Syllabus/department-site)
    const syllabusGuess = cleanPath.replace(/\/Home\/department-site$/i, '/Syllabus/department-site');
    const syllabusUrl =
      syllabusGuess !== cleanPath ? publishedLowerMap.get(syllabusGuess.toLowerCase()) || '' : '';

    candidates.push({
      title: cleanTitle,
      url: publishedLowerMap.get(cleanPath.toLowerCase()) || cleanPath,
      syllabusUrl,
      featured: /\/programme\//i.test(cleanPath)
    });
  }

  // 2. Scan Menus for any extra valid Page links to programs
  const menus = await Menu.find({ siteId }).select('items').lean();
  const walkMenu = (items = []) => {
    for (const item of items) {
      if (!item) continue;
      const lbl = String(item.label || item.title || '').trim();
      const href = normalizeSitePath(item.url || item.href || '');
      const exactPage = href ? publishedLowerMap.get(href.toLowerCase()) : null;
      if (
        exactPage &&
        exactPage !== '/' &&
        !FILE_EXT_RX.test(exactPage) &&
        !SUBTAB_RX.test(exactPage) &&
        !/view more/i.test(lbl) &&
        (/\/programme|\/academics\/programme/i.test(exactPage) || DEGREE_TITLE_RX.test(lbl))
      ) {
        const syllabusGuess = exactPage.replace(/\/Home\/department-site$/i, '/Syllabus/department-site');
        const syllabusUrl =
          syllabusGuess !== exactPage ? publishedLowerMap.get(syllabusGuess.toLowerCase()) || '' : '';
        candidates.push({ title: lbl || exactPage, url: exactPage, syllabusUrl, featured: false });
      }
      if (Array.isArray(item.children) && item.children.length > 0) walkMenu(item.children);
    }
  };
  for (const m of menus) walkMenu(m.items);

  let imported = 0;
  for (const c of candidates) {
    const normUrl = normalizeSitePath(c.url);
    const normName = String(c.title || '').trim();
    if (!normUrl || !normName || normName.length < 2) continue;
    if (!publishedExact.has(normUrl) && !publishedLowerMap.has(normUrl.toLowerCase())) continue;
    if (seenUrls.has(normUrl.toLowerCase()) || seenNames.has(normName.toLowerCase())) continue;

    const { level, stream, cleanTitle } = inferProgramMeta(normName, normUrl);
    const slug = await ensureUniqueSlug(siteId, makeSlug(cleanTitle));
    await Program.create({
      siteId,
      name: cleanTitle,
      shortName: cleanTitle.slice(0, 40),
      slug,
      level,
      stream,
      duration: level === 'Postgraduate (PG)' ? '2 Years' : level === 'Junior College' ? '2 Years' : '3 Years',
      targetUrl: publishedLowerMap.get(normUrl.toLowerCase()) || normUrl,
      syllabusUrl: c.syllabusUrl || '',
      featured: Boolean(c.featured),
      status: 'published',
      createdBy: userId || null,
      updatedBy: userId || null
    });
    seenUrls.add(normUrl.toLowerCase());
    seenNames.add(cleanTitle.toLowerCase());
    imported += 1;
  }

  return { imported, cleaned: invalidIds.length, scanned: candidates.length };
}

// List programs for a site (auto-imports on first visit or cleans stale file links)
router.get(
  '/sites/:id/programs',
  requirePermission(PERMISSIONS.COLLECTIONS_READ),
  requireSiteAccess('id'),
  asyncHandler(async (req, res) => {
    const siteId = req.params.id;
    const totalExisting = await Program.countDocuments({ siteId });
    const hasStaleLinks =
      totalExisting > 0 &&
      (await Program.exists({
        siteId,
        $or: [{ targetUrl: '/' }, { targetUrl: { $regex: FILE_EXT_RX } }]
      }));

    if (totalExisting === 0 || hasStaleLinks) {
      await syncProgramsFromSite(siteId, req.user._id);
    }

    const { level, status, q } = req.query;
    const filter = { siteId };
    if (level && level !== 'all') filter.level = level;
    if (status && status !== 'all') filter.status = status;
    if (q && String(q).trim()) {
      const rx = new RegExp(escapeRegex(String(q).trim()), 'i');
      filter.$or = [{ name: rx }, { shortName: rx }, { stream: rx }, { description: rx }];
    }

    const programs = await Program.find(filter).sort({ order: 1, name: 1 }).lean();
    res.json({ programs });
  })
);

// Create a program
router.post(
  '/sites/:id/programs',
  requirePermission(PERMISSIONS.COLLECTIONS_CREATE),
  requireSiteAccess('id'),
  validate({ body: programBodySchema }),
  asyncHandler(async (req, res) => {
    const siteId = req.params.id;
    const baseSlug = makeSlug(req.body.shortName || req.body.name);
    const slug = await ensureUniqueSlug(siteId, baseSlug);
    const targetUrl = req.body.targetUrl?.trim() || `/programs/${slug}`;

    const program = await Program.create({
      ...req.body,
      siteId,
      slug,
      targetUrl,
      createdBy: req.user._id,
      updatedBy: req.user._id
    });

    invalidateSiteCache(siteId);
    await logAudit({
      userId: req.user._id,
      siteId,
      action: 'program.create',
      entityType: 'program',
      entityId: program._id,
      details: { name: program.name, level: program.level },
      ip: req.ip
    });

    res.status(201).json({ program });
  })
);

// Sync / import existing program pages & site links into the Programs manager
router.post(
  '/sites/:id/programs/sync-from-pages',
  requirePermission(PERMISSIONS.COLLECTIONS_CREATE),
  requireSiteAccess('id'),
  asyncHandler(async (req, res) => {
    const result = await syncProgramsFromSite(req.params.id, req.user._id);
    invalidateSiteCache(req.params.id);
    res.json(result);
  })
);

// Update a program
router.patch(
  '/programs/:programId',
  requirePermission(PERMISSIONS.COLLECTIONS_UPDATE),
  validate({ body: programBodySchema.partial() }),
  asyncHandler(async (req, res) => {
    const program = await Program.findById(req.params.programId);
    if (!program) throw new AppError('Program not found', 404, 'PROGRAM_NOT_FOUND');
    assertSiteAccess(req.user, program.siteId);

    Object.assign(program, req.body, { updatedBy: req.user._id });
    if (!program.targetUrl?.trim()) {
      program.targetUrl = `/programs/${program.slug}`;
    }
    await program.save();

    invalidateSiteCache(program.siteId);
    await logAudit({
      userId: req.user._id,
      siteId: program.siteId,
      action: 'program.update',
      entityType: 'program',
      entityId: program._id,
      details: { name: program.name },
      ip: req.ip
    });

    res.json({ program });
  })
);

// Delete a program
router.delete(
  '/programs/:programId',
  requirePermission(PERMISSIONS.COLLECTIONS_DELETE),
  asyncHandler(async (req, res) => {
    const program = await Program.findById(req.params.programId);
    if (!program) throw new AppError('Program not found', 404, 'PROGRAM_NOT_FOUND');
    assertSiteAccess(req.user, program.siteId);

    await program.deleteOne();
    invalidateSiteCache(program.siteId);
    await logAudit({
      userId: req.user._id,
      siteId: program.siteId,
      action: 'program.delete',
      entityType: 'program',
      entityId: program._id,
      details: { name: program.name },
      ip: req.ip
    });

    res.json({ ok: true });
  })
);

export default router;
