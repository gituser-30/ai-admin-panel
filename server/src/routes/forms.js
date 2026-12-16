import { Router } from 'express';
import { z } from 'zod';
import { FormDef } from '../models/FormDef.js';
import { FormSubmission } from '../models/FormSubmission.js';
import { Page } from '../models/Page.js';
import { Block } from '../models/Block.js';
import { asyncHandler, AppError } from '../middleware/error.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { requireSiteAccess } from '../middleware/role.js';
import { holdLiveVersion } from '../services/editor/liveVersion.js';
import {
  assertDepartmentAccess,
  assertSiteAccess,
  getUserDepartmentScope,
  requirePermission
} from '../middleware/permissions.js';
import { PERMISSIONS } from '../config/permissions.js';
import { sanitizeCsvCell } from '../utils/security.js';
import { escapeText, sanitizeContent } from '../services/security/sanitizeContent.js';
import { invalidateSiteCache } from '../services/renderer/renderPage.js';
import { templatizeBlock } from '../services/clone/06-templatizer.js';

const router = Router();
router.use(authenticate);


const FIELD_TYPES = new Set(['text', 'email', 'tel', 'number', 'textarea', 'select', 'checkbox', 'date', 'url']);
const EMAIL_RX = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;

function plain(value, max = 200) {
  return String(value ?? '').replace(/[<>\r\n]/g, ' ').trim().slice(0, max);
}

/** Field names become HTML name attributes and submission keys: letters, digits, _ and - only. */
export function cleanFormFields(fields) {
  if (!Array.isArray(fields)) return [];
  return fields.slice(0, 40).map((f, i) => ({
    name: plain(f?.name, 60).replace(/[^A-Za-z0-9_-]/g, '_') || `field_${i + 1}`,
    label: plain(f?.label || f?.name || `Field ${i + 1}`, 120),
    type: FIELD_TYPES.has(f?.type) ? f.type : 'text',
    required: Boolean(f?.required),
    options: Array.isArray(f?.options) ? f.options.slice(0, 50).map((o) => plain(o, 120)) : []
  }));
}

function cleanEmails(list) {
  const arr = Array.isArray(list) ? list : [];
  const bad = arr.filter((e) => !EMAIL_RX.test(String(e)));
  if (bad.length) throw new AppError('One of the email addresses is not valid', 400, 'VALIDATION_ERROR');
  return arr.map((e) => String(e).trim().slice(0, 200));
}

/** Only same-site relative paths: closes the open redirect (L1). */
function cleanRedirect(url) {
  const v = String(url ?? '').trim();
  if (v === '') return '';
  if (/^\/(?![/\\])/.test(v) && !/[\u0000-\u001f]/.test(v)) return v.slice(0, 300);
  throw new AppError('The redirect must be a page on this website, such as /thank-you', 400, 'VALIDATION_ERROR');
}

async function loadScopedForm(formId, user) {
  const form = await FormDef.findById(formId).lean();
  if (!form) throw new AppError('Form not found', 404, 'FORM_NOT_FOUND');
  assertSiteAccess(user, form.siteId);
  assertDepartmentAccess(user, form.departmentId);
  return form;
}

router.get(
  '/sites/:id/forms',
  requirePermission(PERMISSIONS.FORMS_READ),
  requireSiteAccess('id'),
  asyncHandler(async (req, res) => {
    const filter = { siteId: req.params.id };
    const deptScope = getUserDepartmentScope(req.user);
    if (deptScope !== null) {
      filter.departmentId = { $in: deptScope };
    }
    const forms = await FormDef.find(filter).lean();
    const enriched = await Promise.all(
      forms.map(async (f) => ({
        ...f,
        unreadCount: await FormSubmission.countDocuments({ formId: f._id, status: 'new' }),
        totalCount: await FormSubmission.countDocuments({ formId: f._id })
      }))
    );
    res.json({ forms: enriched });
  })
);

router.post(
  '/sites/:id/forms',
  requirePermission(PERMISSIONS.FORMS_WRITE),
  requireSiteAccess('id'),
  asyncHandler(async (req, res) => {
    const deptScope = getUserDepartmentScope(req.user);
    const targetDepartmentId =
      req.body.departmentId !== undefined
        ? req.body.departmentId
        : deptScope !== null
          ? req.user.primaryDepartmentId || deptScope[0] || null
          : null;
    if (deptScope !== null) {
      assertDepartmentAccess(req.user, targetDepartmentId);
    }

    const form = await FormDef.create({
      siteId: req.params.id,
      departmentId: targetDepartmentId || null,
      name: plain(req.body.name || 'Contact Form', 120) || 'Contact Form',
      fields: cleanFormFields(req.body.fields),
      emailTo: cleanEmails(req.body.emailTo),
      successMessage: plain(req.body.successMessage || 'Thank you! Your message has been sent.', 500)
    });
    res.status(201).json({ form });
  })
);

router.patch(
  '/forms/:id',
  requirePermission(PERMISSIONS.FORMS_WRITE),
  asyncHandler(async (req, res) => {
    const existing = await loadScopedForm(req.params.id, req.user);

    const update = {};
    if (req.body.name !== undefined) update.name = plain(req.body.name, 120) || existing.name;
    if (req.body.fields !== undefined) update.fields = cleanFormFields(req.body.fields);
    if (req.body.emailTo !== undefined) update.emailTo = cleanEmails(req.body.emailTo);
    if (req.body.successMessage !== undefined) update.successMessage = plain(req.body.successMessage, 500);
    if (req.body.redirectUrl !== undefined) update.redirectUrl = cleanRedirect(req.body.redirectUrl);
    if (req.body.honeypot !== undefined) update.honeypot = Boolean(req.body.honeypot);

    const form = await FormDef.findByIdAndUpdate(existing._id, update, { new: true });
    res.json({ form });
  })
);

router.delete(
  '/forms/:id',
  requirePermission(PERMISSIONS.FORMS_WRITE),
  asyncHandler(async (req, res) => {
    const existing = await loadScopedForm(req.params.id, req.user);
    await FormDef.findByIdAndDelete(existing._id);
    await FormSubmission.deleteMany({ formId: existing._id });
    res.json({ message: 'Form deleted' });
  })
);

router.post(
  '/forms/:id/add-to-page',
  requirePermission(PERMISSIONS.FORMS_WRITE),
  asyncHandler(async (req, res) => {
    const form = await loadScopedForm(req.params.id, req.user);
    const { pageId } = req.body;
    if (!pageId) throw new AppError('Please choose a page', 400, 'BAD_REQUEST');

    const page = await Page.findOne({ _id: pageId, siteId: form.siteId, deletedAt: null });
    if (!page) throw new AppError('Page not found', 404, 'PAGE_NOT_FOUND');
    assertDepartmentAccess(req.user, page.departmentId);

    const fields = form.fields?.length
      ? form.fields
      : [
          { name: 'name', label: 'Your Name', type: 'text', required: true },
          { name: 'email', label: 'Email Address', type: 'email', required: true },
          { name: 'message', label: 'Message', type: 'textarea', required: true }
        ];

    const fieldsHtml = cleanFormFields(fields)
      .map((f) => {
        f = { ...f, label: escapeText(f.label), name: escapeText(f.name) };
        const reqAttr = f.required ? ' required' : '';
        if (f.type === 'textarea') {
          return `<div style="margin-bottom: 14px;">
            <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px; color: #334155;">${f.label}</label>
            <textarea name="${f.name}" rows="4"${reqAttr} style="width: 100%; padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px;"></textarea>
          </div>`;
        }
        return `<div style="margin-bottom: 14px;">
          <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px; color: #334155;">${f.label}</label>
          <input type="${f.type || 'text'}" name="${f.name}"${reqAttr} style="width: 100%; padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px;" />
        </div>`;
      })
      .join('\n');

    const honeypotHtml = form.honeypot
      ? '<input type="text" name="_hp_field" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px;opacity:0;" aria-hidden="true" />'
      : '';

    const html = `<section style="padding: 48px 20px; background-color: #f8fafc;">
  <div style="max-width: 640px; margin: 0 auto; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 28px;">
    <h2 style="font-size: 24px; font-weight: 700; margin: 0 0 18px; color: #0f172a;">${escapeText(form.name)}</h2>
    <form action="/api/public/forms/${form._id}/submit" method="POST" data-aicms-form="${form._id}">
      ${fieldsHtml}
      ${honeypotHtml}
      <button type="submit" style="padding: 11px 24px; background-color: #991b1b; color: #ffffff; border: 0; border-radius: 8px; font-size: 14px; font-weight: 600; cursor: pointer;">Send Message</button>
    </form>
  </div>
</section>`;

    const { template, schema, content } = templatizeBlock(html, plain(form.name, 120));
    const block = await Block.create({
      siteId: form.siteId,
      type: 'form',
      name: plain(form.name, 120),
      template,
      schema,
      content: sanitizeContent(schema, content),
      isGlobal: false,
      locked: false,
      version: 1
    });

    await holdLiveVersion(req.user, { pageId: page._id });
    page.blockIds.push(block._id);
    await page.save();
    invalidateSiteCache(form.siteId);

    res.status(201).json({ block, page });
  })
);

router.get(
  '/forms/:id/submissions',
  requirePermission(PERMISSIONS.FORMS_SUBMISSIONS_READ),
  asyncHandler(async (req, res) => {
    const form = await loadScopedForm(req.params.id, req.user);
    const submissions = await FormSubmission.find({ formId: form._id })
      .sort({ createdAt: -1 })
      .lean();
    res.json({ submissions });
  })
);

router.patch(
  '/submissions/:subId',
  requirePermission(PERMISSIONS.FORMS_SUBMISSIONS_UPDATE),
  validate({
    body: z.object({
      status: z.enum(['new', 'read', 'archived'])
    })
  }),
  asyncHandler(async (req, res) => {
    const existing = await FormSubmission.findById(req.params.subId).lean();
    if (!existing) throw new AppError('Message not found', 404, 'SUBMISSION_NOT_FOUND');

    assertSiteAccess(req.user, existing.siteId);
    if (getUserDepartmentScope(req.user) !== null) {
      await loadScopedForm(existing.formId, req.user);
    }

    const sub = await FormSubmission.findByIdAndUpdate(
      req.params.subId,
      { status: req.body.status },
      { new: true }
    );
    res.json({ submission: sub });
  })
);

router.delete(
  '/submissions/:subId',
  requirePermission(PERMISSIONS.FORMS_SUBMISSIONS_UPDATE),
  asyncHandler(async (req, res) => {
    const existing = await FormSubmission.findById(req.params.subId).lean();
    if (!existing) throw new AppError('Message not found', 404, 'SUBMISSION_NOT_FOUND');

    assertSiteAccess(req.user, existing.siteId);
    if (getUserDepartmentScope(req.user) !== null) {
      await loadScopedForm(existing.formId, req.user);
    }

    await FormSubmission.findByIdAndDelete(req.params.subId);
    res.json({ message: 'Message deleted' });
  })
);

router.get(
  '/forms/:id/export.csv',
  requirePermission(PERMISSIONS.FORMS_EXPORT),
  asyncHandler(async (req, res) => {
    const form = await loadScopedForm(req.params.id, req.user);
    const submissions = await FormSubmission.find({ formId: form._id }).sort({ createdAt: -1 }).lean();
    const keys = new Set(['createdAt', 'status']);
    submissions.forEach((s) => Object.keys(s.data || {}).forEach((k) => keys.add(k)));
    const headers = [...keys];

    const rows = [
      headers.map((h) => sanitizeCsvCell(h)).join(','),
      ...submissions.map((s) =>
        headers
          .map((h) =>
            h === 'createdAt'
              ? sanitizeCsvCell(s.createdAt)
              : h === 'status'
                ? sanitizeCsvCell(s.status)
                : sanitizeCsvCell(s.data?.[h])
          )
          .join(',')
      )
    ];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="form-messages.csv"');
    res.send('\uFEFF' + rows.join('\n'));
  })
);

export default router;
