import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import crypto from 'crypto';
import mongoose from 'mongoose';
import nodemailer from 'nodemailer';
import { Site } from '../models/Site.js';
import { Page } from '../models/Page.js';
import { FormDef } from '../models/FormDef.js';
import { FormSubmission } from '../models/FormSubmission.js';
import { Program } from '../models/Program.js';
import { asyncHandler, AppError } from '../middleware/error.js';
import { escapeRegex } from '../utils/security.js';
import { publicFormLimiter } from '../middleware/rateLimit.js';
import { renderPageEntry } from '../services/renderer/renderPage.js';
import { generateRobotsTxt, generateSitemapXml } from '../services/renderer/sitemap.js';
import { renderProgramPage } from '../services/renderer/programPage.js';
import { notFoundPage, maintenancePage, missingFilePage } from '../services/renderer/messages.js';
import { sendEntry } from '../services/renderer/htmlResponse.js';
import { makeEntry } from '../services/renderer/pageCache.js';
import { safeUrl } from '../services/renderer/contentSafety.js';
import { env } from '../config/env.js';
import { getSiteByDomain } from '../services/site/lookup.js';
import { isRootSite, isProduction, legacyBase, canonicalBase } from '../services/site/config.js';
import { BadPathError, DOC_RE, resolvePath, resolveStorageFile, safeLocalPath, splitUrl } from '../services/site/paths.js';

export const publicApiRouter = Router();
export const publicSiteRouter = Router();
export const publicRootRouter = Router();

const isId = (v) => typeof v === 'string' && mongoose.isValidObjectId(v) && /^[a-f0-9]{24}$/i.test(v);
const skipInTests = () => env.NODE_ENV === 'test';
const limiter = (windowMs, limit) =>
  rateLimit({ windowMs, limit, standardHeaders: true, legacyHeaders: false, skip: skipInTests, message: { error: { code: 'RATE_LIMITED', message: 'Too many requests' } } });
const searchLimiter = limiter(60_000, 60);
const likeLimiter = limiter(10 * 60_000, 60);
const likeReadLimiter = limiter(60_000, 120);

const MAX_FIELDS = 40;
const MAX_VALUE = 5000;
let transporter = null;
function mailer() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT || 587,
      secure: Number(env.SMTP_PORT) === 465,
      pool: true,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined
    });
  }
  return transporter;
}
const oneLine = (s, n = 120) => String(s).replace(/[\r\n]+/g, ' ').slice(0, n);
const escHtml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Only fields the FormDef declares, bounded in count and length. */
function acceptedFields(form, raw) {
  const allowed = new Set((form.fields || []).map((f) => f.name));
  const out = {};
  let n = 0;
  for (const [k, v] of Object.entries(raw || {})) {
    if (!allowed.has(k) || v === null || typeof v === 'object') continue;
    if (++n > MAX_FIELDS) break;
    out[k] = String(v).slice(0, MAX_VALUE);
  }
  return out;
}

function notifyByEmail(form, data, where) {
  if (!env.SMTP_HOST || !Array.isArray(form.emailTo) || form.emailTo.length === 0) return;
  const lines = Object.entries(data).map(([k, v]) => `${oneLine(k, 80)}: ${v}`).join('\n');
  mailer()
    .sendMail({
      from: env.SMTP_FROM || 'noreply@example.com',
      to: form.emailTo.join(', '),
      subject: `New submission: ${oneLine(form.name)}`,
      text: `A visitor submitted "${oneLine(form.name)}"${where}:\n\n${lines}`
    })
    .catch(() => {});
}

// Public form submission by form id
publicApiRouter.post(
  '/forms/:id/submit',
  publicFormLimiter,
  asyncHandler(async (req, res) => {
    if (!isId(req.params.id)) throw new AppError('Form not found', 404, 'FORM_NOT_FOUND');
    const form = await FormDef.findById(req.params.id);
    if (!form) throw new AppError('Form not found', 404, 'FORM_NOT_FOUND');
    if (form.honeypot && req.body?._hp_field) return res.json({ ok: true, message: form.successMessage });

    const data = acceptedFields(form, req.body);
    if (Object.keys(data).length === 0) throw new AppError('Please fill in the form before submitting.', 400, 'EMPTY_FORM');
    await FormSubmission.create({ formId: form._id, siteId: form.siteId, data, ip: req.ip, userAgent: oneLine(req.headers['user-agent'] || '', 300) });
    notifyByEmail(form, data, '');

    if (req.headers.accept?.includes('application/json')) return res.json({ ok: true, message: form.successMessage });
    const target = safeUrl(form.redirectUrl);
    if (target.startsWith('/') && !target.startsWith('//')) return res.redirect(target);
    res.send(`<!doctype html><html><body style="font-family:sans-serif;padding:40px;text-align:center;"><h2>${escHtml(form.successMessage)}</h2><p><a href="/">Back to the website</a></p></body></html>`);
  })
);

// Submission from the page script. Never creates forms or fields; see services/forms/ensureFormDefs.js.
publicApiRouter.post(
  '/sites/:siteId/forms/submit',
  publicFormLimiter,
  asyncHandler(async (req, res) => {
    const { siteId } = req.params;
    if (!isId(siteId)) throw new AppError('Site not found', 404, 'SITE_NOT_FOUND');
    const site = await Site.findById(siteId).select('_id').lean();
    if (!site) throw new AppError('Site not found', 404, 'SITE_NOT_FOUND');

    const body = req.body || {};
    if (body._hp_field) return res.json({ ok: true, message: 'Thank you! Your message has been sent.' });

    let form = null;
    if (isId(String(body.formId || ''))) form = await FormDef.findOne({ _id: body.formId, siteId });
    if (!form && typeof body.formName === 'string' && body.formName.trim()) {
      form = await FormDef.findOne({ siteId, name: body.formName.trim().slice(0, 120) });
    }
    if (!form) throw new AppError('This form is not available.', 404, 'FORM_NOT_FOUND');

    const rawData = body.data && typeof body.data === 'object' && !Array.isArray(body.data) ? body.data : {};
    const data = acceptedFields(form, rawData);
    if (Object.keys(data).length === 0) throw new AppError('Please fill in the form before submitting.', 400, 'EMPTY_FORM');

    const pagePath = oneLine(String(body.pagePath || '/'), 200);
    await FormSubmission.create({ formId: form._id, siteId: site._id, data: { ...data, _pagePath: pagePath }, ip: req.ip, userAgent: oneLine(req.headers['user-agent'] || '', 300) });
    notifyByEmail(form, data, ` on ${pagePath}`);
    res.json({ ok: true, message: form.successMessage || 'Thank you! Your message has been sent successfully.' });
  })
);

const MAX_LIKE_KEYS = 50;
const publishedPage = (id) => Page.findOne({ _id: id, status: 'published', deletedAt: null });

publicApiRouter.get(
  '/pages/:pageId/likes',
  likeReadLimiter,
  asyncHandler(async (req, res) => {
    if (!isId(req.params.pageId)) throw new AppError('Page not found', 404, 'PAGE_NOT_FOUND');
    const page = await publishedPage(req.params.pageId).select('likesById').lean();
    if (!page) throw new AppError('Page not found', 404, 'PAGE_NOT_FOUND');
    res.set('Cache-Control', 'no-store');
    res.json({ likesById: page.likesById || {} });
  })
);

publicApiRouter.post(
  '/pages/:pageId/like',
  likeLimiter,
  asyncHandler(async (req, res) => {
    const { pageId } = req.params;
    if (!isId(pageId)) throw new AppError('Page not found', 404, 'PAGE_NOT_FOUND');
    const { itemId = 'default', action = 'like', initialCount = 0 } = req.body || {};
    const key = String(itemId).replace(/[^a-zA-Z0-9_=:-]/g, '').slice(0, 64) || 'default';
    const page = await publishedPage(pageId).select('likesById').lean();
    if (!page) throw new AppError('Page not found', 404, 'PAGE_NOT_FOUND');
    const known = page.likesById || {};
    if (!(key in known) && Object.keys(known).length >= MAX_LIKE_KEYS) throw new AppError('Too many like buttons', 400, 'LIKE_LIMIT');

    const path = `likesById.${key}`;
    const opts = { timestamps: false };
    if (action === 'unlike') {
      await Page.updateOne({ _id: pageId, [path]: { $gt: 0 } }, { $inc: { [path]: -1 } }, opts);
    } else {
      // The first like starts from the count shown on the page (bounded), later ones are atomic increments.
      const base = Math.min(Math.max(0, Math.floor(Number(initialCount)) || 0), 100000);
      const set = await Page.updateOne({ _id: pageId, [path]: { $exists: false } }, { $set: { [path]: base + 1 } }, opts);
      if (!set.modifiedCount) await Page.updateOne({ _id: pageId }, { $inc: { [path]: 1 } }, opts);
    }
    const fresh = await Page.findById(pageId).select('likesById').lean();
    res.json({ itemId: key, likes: Number(fresh?.likesById?.[key] || 0) });
  })
);

// Programs search for the site search box
publicApiRouter.get(
  '/search',
  searchLimiter,
  asyncHandler(async (req, res) => {
    const siteId = String(req.query.siteId || '');
    if (!isId(siteId)) return res.json({ results: [] });
    const queryText = String(req.query.q || '').trim().slice(0, 80);
    const filter = { siteId, status: 'published' };
    if (queryText) {
      const regex = new RegExp(escapeRegex(queryText), 'i');
      filter.$or = [{ name: regex }, { shortName: regex }, { stream: regex }, { level: regex }, { description: regex }];
    }
    const programs = await Program.find(filter).select('name shortName level stream targetUrl slug').sort({ featured: -1, order: 1, name: 1 }).limit(20).lean();
    const results = programs.map((p) => ({
      type: 'program',
      title: p.name,
      subtitle: [p.level, p.stream].filter(Boolean).join(' • '),
      url: p.targetUrl || `/programs/${p.slug}`
    }));

    if (results.length < 20) {
      const pageFilter = { siteId, status: 'published', deletedAt: null, path: { $regex: /\/programme\/|\/academics\/programme|\/program/i } };
      if (queryText) {
        const regex = new RegExp(escapeRegex(queryText), 'i');
        pageFilter.$and = [{ $or: [{ title: regex }, { path: regex }] }];
      }
      const pages = await Page.find(pageFilter).select('title path').sort({ title: 1 }).limit(20).lean();
      const seen = new Set(results.map((r) => r.url));
      for (const pg of pages) {
        if (seen.has(pg.path)) continue;
        if (!queryText && /\/(syllabus|result|faculty|activities)\//i.test(pg.path)) continue;
        seen.add(pg.path);
        results.push({ type: 'program', title: String(pg.title || pg.path).split('|')[0].trim() || pg.path, subtitle: 'Program Page', url: pg.path });
        if (results.length >= 20) break;
      }
    }
    res.set('Cache-Control', 'no-store');
    res.json({ results });
  })
);

// ---------------------------------------------------------------- page serving

function validPreview(req, site) {
  const given = req.query.preview;
  if (typeof given !== 'string' || !site.previewToken) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(site.previewToken);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function sendText(res, status, body, type = 'text/plain') {
  res.status(status).type(type).set('Cache-Control', 'no-store').send(body);
}

async function serveSite(req, res, { site, rawPath, qs, basePath }) {
  const isPreview = validPreview(req, site);
  const editOverlay = req.query.editOverlay === '1' && isPreview;
  const noindexHeaders = { 'X-Robots-Tag': 'noindex, nofollow' };

  if (site.settings?.maintenanceMode && !isPreview) {
    res.set('Retry-After', '600');
    return sendEntry(req, res, makeEntry(maintenancePage(site, basePath), 503), { cacheable: false, status: 503, headers: noindexHeaders });
  }

  let resolved;
  try {
    resolved = await resolvePath(site, rawPath, { preview: isPreview });
  } catch (err) {
    if (err instanceof BadPathError) return sendText(res, 400, 'Bad request');
    throw err;
  }

  if (resolved.redirect) {
    const to = String(resolved.redirect.toPath || '/');
    const location = /^https?:\/\//i.test(to) ? to : `${basePath}${safeLocalPath(to)}${to.includes('?') ? '' : qs}`;
    return res.redirect(resolved.redirect.statusCode || 301, location);
  }

  const { page } = resolved;
  if (page) {
    if (!resolved.exact) return res.redirect(301, `${basePath}${safeLocalPath(encodeURI(page.path))}${qs}`);
    const entry = await renderPageEntry({ site, page, basePath, isPreview, editOverlay, is404: Boolean(page.is404) });
    return sendEntry(req, res, entry, { cacheable: !isPreview && !editOverlay, headers: isPreview ? noindexHeaders : {} });
  }

  const decoded = resolved.decoded || rawPath;
  if (DOC_RE.test(decoded)) {
    const file = resolveStorageFile(site._id, decoded);
    if (file) {
      return res.sendFile(file, { dotfiles: 'deny', headers: { 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' } }, (err) => {
        if (err && !res.headersSent) sendText(res, 404, 'Not found');
      });
    }
    return sendEntry(req, res, makeEntry(missingFilePage(site, basePath), 404), { cacheable: false, status: 404, headers: noindexHeaders });
  }

  if (decoded.startsWith('/programs/')) {
    const slug = decoded.replace(/^\/programs\//, '').split('/')[0];
    const program = await Program.findOne({ siteId: site._id, slug, ...(isPreview ? {} : { status: 'published' }) }).lean();
    if (program) return sendEntry(req, res, makeEntry(renderProgramPage(site, program, basePath)), { cacheable: false, headers: noindexHeaders });
  }

  const custom404 = await Page.findOne({ siteId: site._id, is404: true, deletedAt: null }).lean();
  if (custom404) {
    const entry = await renderPageEntry({ site, page: custom404, basePath, isPreview, editOverlay, is404: true });
    return sendEntry(req, res, entry, { cacheable: false, status: 404, headers: noindexHeaders });
  }
  return sendEntry(req, res, makeEntry(notFoundPage(site, basePath), 404), { cacheable: false, status: 404, headers: noindexHeaders });
}

// Old URLs: /sites/<domain>/...
publicSiteRouter.get(
  '/:domain/sitemap.xml',
  asyncHandler(async (req, res) => {
    const site = await getSiteByDomain(req.params.domain);
    if (!site) return sendText(res, 404, 'Site not found');
    res.type('application/xml').send(await generateSitemapXml(site, canonicalBase(site)));
  })
);

publicSiteRouter.get(
  '/:domain/robots.txt',
  asyncHandler(async (req, res) => {
    const site = await getSiteByDomain(req.params.domain);
    if (!site) return sendText(res, 404, 'Site not found');
    res.type('text/plain').send(generateRobotsTxt(canonicalBase(site), { allow: isRootSite(site) ? undefined : true }));
  })
);

publicSiteRouter.get(
  '/:domain*',
  asyncHandler(async (req, res) => {
    const site = await getSiteByDomain(req.params.domain);
    if (!site) return sendText(res, 404, 'Website not found');
    const [fullPath, qs] = splitUrl(req.originalUrl);
    const rawPath = fullPath.slice(`/sites/${req.params.domain}`.length) || '/';
    const base = legacyBase(site);

    // In production the root URL is the only public one; the admin preview keeps working through its token.
    if (isProduction() && isRootSite(site) && !validPreview(req, site)) {
      return res.redirect(301, `${safeLocalPath(rawPath)}${qs}`);
    }
    await serveSite(req, res, { site, rawPath, qs, basePath: base });
  })
);

// Root URLs for the site named by SITE_DOMAIN.
publicRootRouter.use(
  asyncHandler(async (req, res, next) => {
    if (!env.SITE_DOMAIN || (req.method !== 'GET' && req.method !== 'HEAD')) return next();
    const [rawPath, qs] = splitUrl(req.originalUrl);
    if (/^\/(api|assets|socket\.io)(\/|$)/.test(rawPath)) return next();
    const site = await getSiteByDomain(env.SITE_DOMAIN);
    if (!site) return next();

    if (rawPath === '/robots.txt') return res.type('text/plain').set('Cache-Control', 'public, max-age=3600').send(generateRobotsTxt(env.SITE_URL));
    if (rawPath === '/sitemap.xml') return res.type('application/xml').set('Cache-Control', 'public, max-age=3600').send(await generateSitemapXml(site, env.SITE_URL));
    await serveSite(req, res, { site, rawPath, qs, basePath: '' });
  })
);
