import { Router } from 'express';
import { z } from 'zod';
import { FormDef } from '../models/FormDef.js';
import { FormSubmission } from '../models/FormSubmission.js';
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
import { PERMISSIONS } from '../config/permissions.js';
import { sanitizeCsvCell } from '../utils/security.js';

const router = Router();
router.use(authenticate);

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
      name: req.body.name || 'Contact Form',
      fields: req.body.fields || [],
      emailTo: req.body.emailTo || [],
      successMessage: req.body.successMessage || 'Thank you! Your message has been sent.'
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
    if (req.body.name !== undefined) update.name = req.body.name;
    if (req.body.fields !== undefined) update.fields = req.body.fields;
    if (req.body.emailTo !== undefined) update.emailTo = req.body.emailTo;
    if (req.body.successMessage !== undefined) update.successMessage = req.body.successMessage;
    if (req.body.redirectUrl !== undefined) update.redirectUrl = req.body.redirectUrl;
    if (req.body.honeypot !== undefined) update.honeypot = Boolean(req.body.honeypot);

    const form = await FormDef.findByIdAndUpdate(existing._id, update, { new: true });
    res.json({ form });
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

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="form-messages.csv"');
    res.send(rows.join('\n'));
  })
);

export default router;
