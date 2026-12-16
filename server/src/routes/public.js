import { Router } from 'express';
import nodemailer from 'nodemailer';
import { Site } from '../models/Site.js';
import { Page } from '../models/Page.js';
import { Redirect } from '../models/Redirect.js';
import { FormDef } from '../models/FormDef.js';
import { FormSubmission } from '../models/FormSubmission.js';
import { Program } from '../models/Program.js';
import { asyncHandler, AppError } from '../middleware/error.js';
import { escapeRegex } from '../utils/security.js';
import { publicFormLimiter } from '../middleware/rateLimit.js';
import { renderFullPage } from '../services/renderer/renderPage.js';
import { generateRobotsTxt, generateSitemapXml } from '../services/renderer/sitemap.js';
import { env } from '../config/env.js';

export const publicApiRouter = Router();
export const publicSiteRouter = Router();

// Public form submission
publicApiRouter.post(
  '/forms/:id/submit',
  publicFormLimiter,
  asyncHandler(async (req, res) => {
    const form = await FormDef.findById(req.params.id);
    if (!form) {
      throw new AppError('Form not found', 404, 'FORM_NOT_FOUND');
    }

    // Honeypot check
    if (form.honeypot && req.body._hp_field) {
      return res.json({ ok: true, message: form.successMessage });
    }

    const cleanData = { ...req.body };
    delete cleanData._hp_field;

    await FormSubmission.create({
      formId: form._id,
      siteId: form.siteId,
      data: cleanData,
      ip: req.ip,
      userAgent: req.headers['user-agent'] || ''
    });

    // Send email notification if SMTP & emailTo are configured
    if (env.SMTP_HOST && Array.isArray(form.emailTo) && form.emailTo.length > 0) {
      const transporter = nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT || 587,
        secure: Number(env.SMTP_PORT) === 465,
        auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined
      });
      const bodyLines = Object.entries(cleanData)
        .map(([k, v]) => `${k}: ${String(v)}`)
        .join('\n');
      transporter
        .sendMail({
          from: env.SMTP_FROM || 'noreply@example.com',
          to: form.emailTo.join(', '),
          subject: `New submission: ${form.name}`,
          text: `A visitor submitted "${form.name}":\n\n${bodyLines}`
        })
        .catch(() => {});
    }

    if (req.headers.accept?.includes('application/json')) {
      return res.json({ ok: true, message: form.successMessage });
    }

    if (form.redirectUrl) {
      return res.redirect(form.redirectUrl);
    }

    res.send(`<!doctype html><html><body style="font-family:sans-serif;padding:40px;text-align:center;"><h2>${form.successMessage}</h2><p><a href="javascript:history.back()">Go back</a></p></body></html>`);
  })
);

// Universal public form submission for cloned & editor-created page forms (Contact Us, Inquiry, Feedback, etc.)
publicApiRouter.post(
  '/sites/:siteId/forms/submit',
  publicFormLimiter,
  asyncHandler(async (req, res) => {
    const { siteId } = req.params;
    const site = await Site.findById(siteId).select('_id name').lean();
    if (!site) {
      throw new AppError('Site not found', 404, 'SITE_NOT_FOUND');
    }

    const body = req.body || {};
    const formId = body.formId;
    const pagePath = String(body.pagePath || '/').trim() || '/';
    const rawFormName = String(body.formName || '').trim();
    const derivedName =
      rawFormName ||
      (pagePath === '/'
        ? 'Homepage Form'
        : `${pagePath.replace(/^\/+|\/+$/g, '').replace(/[/_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())} Form`);

    const rawData = body.data && typeof body.data === 'object' ? { ...body.data } : { ...body };
    delete rawData._hp_field;
    delete rawData._token;
    delete rawData.csrf_token;
    delete rawData.formId;
    delete rawData.formName;
    delete rawData.pagePath;

    // Honeypot check
    if (body._hp_field) {
      return res.json({ ok: true, message: 'Thank you! Your message has been sent.' });
    }

    if (Object.keys(rawData).length === 0) {
      throw new AppError('Please fill in the form before submitting.', 400, 'EMPTY_FORM');
    }

    let form = null;
    if (formId && /^[a-f0-9]{24}$/i.test(String(formId))) {
      form = await FormDef.findOne({ _id: formId, siteId });
    }
    if (!form) {
      form = await FormDef.findOne({ siteId, name: derivedName });
    }
    if (!form) {
      const fields = Object.keys(rawData).map((key) => ({
        name: key,
        label: key.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
        type: /email/i.test(key) ? 'email' : /message|comment|query/i.test(key) ? 'textarea' : 'text',
        required: false
      }));
      form = await FormDef.create({
        siteId,
        name: derivedName,
        fields,
        successMessage: 'Thank you! Your message has been sent successfully.'
      });
    } else {
      // Ensure any newly added form fields appear in FormDef schema
      const existingNames = new Set((form.fields || []).map((f) => f.name));
      let added = false;
      for (const key of Object.keys(rawData)) {
        if (!existingNames.has(key)) {
          form.fields.push({
            name: key,
            label: key.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
            type: 'text',
            required: false
          });
          added = true;
        }
      }
      if (added) await form.save();
    }

    await FormSubmission.create({
      formId: form._id,
      siteId: site._id,
      data: { ...rawData, _pagePath: pagePath },
      ip: req.ip,
      userAgent: req.headers['user-agent'] || ''
    });

    if (env.SMTP_HOST && Array.isArray(form.emailTo) && form.emailTo.length > 0) {
      const transporter = nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT || 587,
        secure: Number(env.SMTP_PORT) === 465,
        auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined
      });
      const bodyLines = Object.entries(rawData)
        .map(([k, v]) => `${k}: ${String(v)}`)
        .join('\n');
      transporter
        .sendMail({
          from: env.SMTP_FROM || 'noreply@example.com',
          to: form.emailTo.join(', '),
          subject: `New submission: ${form.name}`,
          text: `A visitor submitted "${form.name}" on ${pagePath}:\n\n${bodyLines}`
        })
        .catch(() => {});
    }

    res.json({
      ok: true,
      message: form.successMessage || 'Thank you! Your message has been sent successfully.'
    });
  })
);

// Public blog / page like counter
publicApiRouter.get(
  '/pages/:pageId/likes',
  asyncHandler(async (req, res) => {
    const page = await Page.findById(req.params.pageId).select('likesById').lean();
    if (!page) throw new AppError('Page not found', 404, 'PAGE_NOT_FOUND');
    res.json({ likesById: page.likesById || {} });
  })
);

publicApiRouter.post(
  '/pages/:pageId/like',
  asyncHandler(async (req, res) => {
    const { itemId = 'default', action = 'like', initialCount = 0 } = req.body || {};
    const key = String(itemId).replace(/[^a-zA-Z0-9_=:-]/g, '').slice(0, 64) || 'default';
    const page = await Page.findById(req.params.pageId);
    if (!page) throw new AppError('Page not found', 404, 'PAGE_NOT_FOUND');

    const map = page.likesById || new Map();
    const base = map.has(key) ? Number(map.get(key)) : Math.max(0, Number(initialCount) || 0);
    const next = action === 'unlike' ? Math.max(0, base - 1) : base + 1;
    map.set(key, next);
    page.likesById = map;
    await page.save();

    res.json({ itemId: key, likes: next });
  })
);

// Public site search — Programs only
publicApiRouter.get(
  '/search',
  asyncHandler(async (req, res) => {
    const { siteId, q = '' } = req.query;
    if (!siteId) {
      return res.json({ results: [] });
    }

    const queryText = String(q || '').trim();
    const programFilter = { siteId, status: 'published' };
    if (queryText) {
      const regex = new RegExp(escapeRegex(queryText), 'i');
      programFilter.$or = [
        { name: regex },
        { shortName: regex },
        { stream: regex },
        { level: regex },
        { description: regex }
      ];
    }

    const programs = await Program.find(programFilter)
      .select('name shortName level stream targetUrl slug')
      .sort({ featured: -1, order: 1, name: 1 })
      .limit(20)
      .lean();

    const results = programs.map((p) => ({
      type: 'program',
      title: p.name,
      subtitle: [p.level, p.stream].filter(Boolean).join(' • '),
      url: p.targetUrl || `/programs/${p.slug}`
    }));

    // Fallback/supplement from existing cloned program pages so existing programs are always searchable
    if (results.length < 20) {
      const pageFilter = {
        siteId,
        status: 'published',
        deletedAt: null,
        path: { $regex: /\/programme\/|\/academics\/programme|\/program/i }
      };
      if (queryText) {
        const regex = new RegExp(escapeRegex(queryText), 'i');
        pageFilter.$and = [{ $or: [{ title: regex }, { path: regex }] }];
      }

      const pages = await Page.find(pageFilter)
        .select('title path')
        .sort({ title: 1 })
        .limit(20)
        .lean();

      const seenUrls = new Set(results.map((r) => r.url));
      for (const pg of pages) {
        if (seenUrls.has(pg.path)) continue;
        // Skip sub-tab duplicates unless specifically matching query
        if (!queryText && /\/(syllabus|result|faculty|activities)\//i.test(pg.path)) continue;
        seenUrls.add(pg.path);
        const cleanTitle = String(pg.title || pg.path).split('|')[0].trim();
        results.push({
          type: 'program',
          title: cleanTitle || pg.path,
          subtitle: 'Program Page',
          url: pg.path
        });
        if (results.length >= 20) break;
      }
    }

    res.json({ results });
  })
);

// Serve cloned site under /sites/:domain/*
publicSiteRouter.get(
  '/:domain/sitemap.xml',
  asyncHandler(async (req, res) => {
    const site = await Site.findOne({ domain: req.params.domain.toLowerCase() }).lean();
    if (!site) return res.status(404).send('Site not found');
    const xml = await generateSitemapXml(site, `${env.PUBLIC_BASE_URL}/sites/${site.domain}`);
    res.type('application/xml').send(xml);
  })
);

publicSiteRouter.get(
  '/:domain/robots.txt',
  asyncHandler(async (req, res) => {
    const site = await Site.findOne({ domain: req.params.domain.toLowerCase() }).lean();
    if (!site) return res.status(404).send('Site not found');
    res.type('text/plain').send(generateRobotsTxt(`${env.PUBLIC_BASE_URL}/sites/${site.domain}`));
  })
);

publicSiteRouter.get(
  '/:domain*',
  asyncHandler(async (req, res) => {
    const domain = req.params.domain.toLowerCase();
    const site = await Site.findOne({ domain }).lean();
    if (!site) {
      return res.status(404).send('Website not found');
    }

    if (site.settings?.maintenanceMode && !req.query.preview) {
      return res.status(503).send('<h1>We will be back shortly</h1><p>This website is undergoing brief maintenance.</p>');
    }

    let reqPath = req.params[0] || '/';
    if (reqPath.length > 1 && reqPath.endsWith('/')) {
      reqPath = reqPath.slice(0, -1);
    }

    // Check redirects
    const redirect = await Redirect.findOne({ siteId: site._id, fromPath: reqPath }).lean();
    if (redirect) {
      return res.redirect(redirect.statusCode || 301, `/sites/${domain}${redirect.toPath}`);
    }

    const isPreview = Boolean(req.query.preview && req.query.preview === site.previewToken);
    const editOverlay = req.query.editOverlay === '1' && isPreview;

    const statusFilter = isPreview ? { $in: ['draft', 'published'] } : 'published';
    let page = await Page.findOne({
      siteId: site._id,
      path: reqPath,
      status: statusFilter,
      deletedAt: null
    }).lean();

    // Case-insensitive path fallback (e.g. /programme/BscCSCC/... vs /programme/bsccscc/...)
    if (!page && reqPath !== '/') {
      page = await Page.findOne({
        siteId: site._id,
        path: { $regex: new RegExp(`^${escapeRegex(reqPath)}$`, 'i') },
        status: statusFilter,
        deletedAt: null
      }).lean();
    }

    // Graceful fallback for uncloned PDF/document files referenced from cloned pages
    if (!page && /\.(pdf|docx?|xlsx?|pptx?)$/i.test(reqPath)) {
      return res.redirect(302, `https://${site.domain}${reqPath}`);
    }

    if (!page && reqPath.startsWith('/programs/')) {
      const progSlug = reqPath.replace(/^\/programs\//, '').split('/')[0];
      const program = await Program.findOne({
        siteId: site._id,
        slug: progSlug,
        ...(isPreview ? {} : { status: 'published' })
      }).lean();

      if (program) {
        const esc = (s) =>
          String(s || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
        const highlightsHtml = (program.highlights || []).length
          ? `<div style="margin-top:24px;"><h2 style="font-size:20px;font-weight:700;color:#0f172a;margin-bottom:12px;">Program Highlights</h2><ul style="padding-left:20px;line-height:1.8;color:#334155;">${program.highlights
              .map((h) => `<li>${esc(h)}</li>`)
              .join('')}</ul></div>`
          : '';
        const syllabusBtn = program.syllabusUrl
          ? `<a href="${esc(program.syllabusUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:11px 22px;background:#991b1b;color:#fff;font-weight:600;border-radius:8px;text-decoration:none;margin-right:12px;">Download Syllabus (PDF)</a>`
          : '';

        const syntheticHtml = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(
          program.name
        )} | ${esc(site.name)}</title></head><body style="margin:0;font-family:system-ui,-apple-system,sans-serif;background:#f8fafc;color:#1e293b;">
<div style="background:#991b1b;color:#fff;padding:42px 24px;">
  <div style="max-width:960px;margin:0 auto;">
    <a href="/sites/${esc(domain)}/" style="color:#fecaca;text-decoration:none;font-size:13px;">&larr; Back to Home</a>
    <div style="margin-top:12px;font-size:13px;font-weight:600;text-transform:uppercase;letter-spacing:.05em;color:#fde68a;">${esc(
      program.level
    )} &bull; ${esc(program.stream)}</div>
    <h1 style="margin:8px 0 0;font-size:34px;font-weight:800;">${esc(program.name)}</h1>
  </div>
</div>
<main style="max-width:960px;margin:32px auto;padding:0 24px 48px;">
  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:16px;margin-bottom:28px;">
    <div style="background:#fff;padding:16px;border-radius:12px;border:1px solid #e2e8f0;"><div style="font-size:12px;color:#64748b;">Duration</div><div style="font-size:16px;font-weight:700;margin-top:4px;">${esc(
      program.duration || 'As per University norms'
    )}</div></div>
    <div style="background:#fff;padding:16px;border-radius:12px;border:1px solid #e2e8f0;"><div style="font-size:12px;color:#64748b;">Intake Capacity</div><div style="font-size:16px;font-weight:700;margin-top:4px;">${esc(
      program.intake || 'As per norms'
    )}</div></div>
    <div style="background:#fff;padding:16px;border-radius:12px;border:1px solid #e2e8f0;"><div style="font-size:12px;color:#64748b;">Fee Structure</div><div style="font-size:16px;font-weight:700;margin-top:4px;">${esc(
      program.fees || 'As per College / University norms'
    )}</div></div>
  </div>
  <div style="background:#fff;padding:28px;border-radius:16px;border:1px solid #e2e8f0;">
    ${
      program.imageUrl
        ? `<img src="${esc(program.imageUrl)}" alt="${esc(
            program.name
          )}" style="width:100%;max-height:360px;object-fit:cover;border-radius:12px;margin-bottom:20px;" />`
        : ''
    }
    <h2 style="font-size:20px;font-weight:700;color:#0f172a;margin:0 0 10px;">About the Program</h2>
    <p style="line-height:1.7;color:#334155;margin:0 0 20px;">${esc(
      program.description || `${program.name} offered under ${program.stream}.`
    )}</p>
    ${
      program.eligibility
        ? `<div style="padding:14px 16px;background:#f8fafc;border-left:4px solid #991b1b;border-radius:6px;margin-bottom:20px;"><strong>Eligibility:</strong> ${esc(
            program.eligibility
          )}</div>`
        : ''
    }
    ${highlightsHtml}
    <div style="margin-top:28px;padding-top:20px;border-top:1px solid #e2e8f0;">
      ${syllabusBtn}
      <a href="/sites/${esc(domain)}/contact" style="display:inline-block;padding:11px 22px;background:#0f172a;color:#fff;font-weight:600;border-radius:8px;text-decoration:none;">Admission Inquiry</a>
    </div>
  </div>
</main>
</body></html>`;
        return res.type('text/html').send(syntheticHtml);
      }
    }

    if (!page) {
      const notFoundPage = await Page.findOne({ siteId: site._id, is404: true, deletedAt: null }).lean();
      if (notFoundPage) {
        const html = await renderFullPage({ site, page: notFoundPage, isPreview, editOverlay });
        return res.status(404).send(html);
      }
      return res.status(404).send('<h1>Page not found</h1>');
    }

    const html = await renderFullPage({ site, page, isPreview, editOverlay });
    res.type('text/html').send(html);
  })
);
