import { Router } from 'express';
import { z } from 'zod';
import * as cheerio from 'cheerio';
import Handlebars from 'handlebars';
import { Program } from '../models/Program.js';
import { Page } from '../models/Page.js';
import { Menu } from '../models/Menu.js';
import { Block } from '../models/Block.js';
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
  if (/\b(it|i\.t\.|computer|cs|data science|science|b\.?sc|m\.?sc)\b/i.test(combined)) {
    stream = 'Science & IT';
  } else if (/\b(bms|b\.?m\.?s|management|bba|mba)\b/i.test(combined)) {
    stream = 'Management';
  } else if (/\b(arts|b\.?a\.?|m\.?a\.?|eco|economics|history|english|marathi)\b/i.test(combined)) {
    stream = 'Arts';
  }

  const cleanTitle = String(title || pagePath)
    .split('|')[0]
    .replace(/\s*-\s*NKT.*$/i, '')
    .trim();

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

async function syncProgramsFromSite(siteId, userId) {
  const existing = await Program.find({ siteId }).select('targetUrl name slug').lean();
  const seenUrls = new Set(existing.map((p) => normalizeSitePath(p.targetUrl)).filter(Boolean));
  const seenNames = new Set(existing.map((p) => p.name.toLowerCase().trim()));
  const candidates = [];

  // 1. Scan published Pages
  const candidatePages = await Page.find({
    siteId,
    deletedAt: null,
    status: 'published',
    $or: [
      { path: { $regex: /\/programme|\/academics\/programme|\/program|\/department-site/i } },
      { title: { $regex: DEGREE_TITLE_RX } }
    ]
  })
    .select('title path')
    .lean();

  for (const p of candidatePages) {
    const cleanPath = normalizeSitePath(p.path);
    if (!cleanPath) continue;
    // Skip department-site sub-tabs (Syllabus, Result, Faculty, Activities) so each program appears once
    if (/\/programme\/[^/]+\/(syllabus|result|faculty|activities|timetable|achievements|placement)/i.test(cleanPath)) {
      continue;
    }
    const { cleanTitle } = inferProgramMeta(p.title, cleanPath);
    candidates.push({ title: cleanTitle, url: cleanPath, featured: false });
  }

  // 2. Scan Menus (including nested submenus)
  const menus = await Menu.find({ siteId }).select('items').lean();
  const walkMenu = (items = []) => {
    for (const item of items) {
      if (!item) continue;
      const lbl = String(item.label || item.title || '').trim();
      const href = normalizeSitePath(item.url || item.href || '');
      if (href && (/\/programme|\/academics\/programme|\/program/i.test(href) || DEGREE_TITLE_RX.test(lbl))) {
        if (!/\/(syllabus|result|faculty|activities)\//i.test(href)) {
          candidates.push({ title: lbl || href, url: href, featured: false });
        }
      }
      if (Array.isArray(item.children) && item.children.length > 0) walkMenu(item.children);
    }
  };
  for (const m of menus) walkMenu(m.items);

  // 3. Scan Homepage / Header / Marquee Blocks (e.g. "Programmes Offered" ticker)
  const blocks = await Block.find({ siteId }).select('template content').lean();
  for (const b of blocks) {
    const rawStr = `${b.template || ''} ${JSON.stringify(b.content || {})}`;
    if (!/programme|program|b\.com|m\.com|b\.sc|m\.sc/i.test(rawStr)) continue;
    try {
      const html = Handlebars.compile(b.template || '', { noEscape: true })(b.content || {});
      const $ = cheerio.load(html, { decodeEntities: false }, false);
      $('a[href]').each((_, el) => {
        const $a = $(el);
        const href = normalizeSitePath($a.attr('href') || '');
        const text = $a.text().replace(/\s+/g, ' ').trim();
        if (!href || !text) return;
        if (/\/programme|\/academics\/programme|\/program/i.test(href) || DEGREE_TITLE_RX.test(text)) {
          if (!/\/(syllabus|result|faculty|activities)\//i.test(href)) {
            candidates.push({ title: text, url: href, featured: true });
          }
        }
      });
    } catch {
      // ignore malformed block templates
    }
  }

  let imported = 0;
  for (const c of candidates) {
    const normUrl = normalizeSitePath(c.url);
    const normName = String(c.title || '').trim();
    if (!normUrl || !normName || normName.length < 2) continue;
    if (seenUrls.has(normUrl) || seenNames.has(normName.toLowerCase())) continue;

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
      targetUrl: normUrl,
      featured: Boolean(c.featured),
      status: 'published',
      createdBy: userId || null,
      updatedBy: userId || null
    });
    seenUrls.add(normUrl);
    seenNames.add(cleanTitle.toLowerCase());
    imported += 1;
  }

  return { imported, scanned: candidates.length };
}

// List programs for a site (auto-imports on first visit if empty)
router.get(
  '/sites/:id/programs',
  requirePermission(PERMISSIONS.COLLECTIONS_READ),
  requireSiteAccess('id'),
  asyncHandler(async (req, res) => {
    const siteId = req.params.id;
    const totalExisting = await Program.countDocuments({ siteId });
    if (totalExisting === 0) {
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
