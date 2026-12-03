import { Router } from 'express';
import { FormDef } from '../models/FormDef.js';
import { FormSubmission } from '../models/FormSubmission.js';
import { asyncHandler, AppError } from '../middleware/error.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();
router.use(authenticate);

router.get(
  '/sites/:id/forms',
  asyncHandler(async (req, res) => {
    const forms = await FormDef.find({ siteId: req.params.id }).lean();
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
  asyncHandler(async (req, res) => {
    const form = await FormDef.create({
      siteId: req.params.id,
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
  asyncHandler(async (req, res) => {
    const form = await FormDef.findByIdAndUpdate(req.params.id, req.body, { new: true });
    if (!form) throw new AppError('Form not found', 404, 'FORM_NOT_FOUND');
    res.json({ form });
  })
);

router.get(
  '/forms/:id/submissions',
  asyncHandler(async (req, res) => {
    const submissions = await FormSubmission.find({ formId: req.params.id })
      .sort({ createdAt: -1 })
      .lean();
    res.json({ submissions });
  })
);

router.patch(
  '/submissions/:subId',
  asyncHandler(async (req, res) => {
    const sub = await FormSubmission.findByIdAndUpdate(
      req.params.subId,
      { status: req.body.status },
      { new: true }
    );
    if (!sub) throw new AppError('Message not found', 404, 'SUBMISSION_NOT_FOUND');
    res.json({ submission: sub });
  })
);

router.get(
  '/forms/:id/export.csv',
  asyncHandler(async (req, res) => {
    const submissions = await FormSubmission.find({ formId: req.params.id }).sort({ createdAt: -1 }).lean();
    const keys = new Set(['createdAt', 'status']);
    submissions.forEach((s) => Object.keys(s.data || {}).forEach((k) => keys.add(k)));
    const headers = [...keys];

    const escapeCsv = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [
      headers.join(','),
      ...submissions.map((s) =>
        headers
          .map((h) => (h === 'createdAt' ? escapeCsv(s.createdAt) : h === 'status' ? escapeCsv(s.status) : escapeCsv(s.data?.[h])))
          .join(',')
      )
    ];

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="form-messages.csv"');
    res.send(rows.join('\n'));
  })
);

export default router;
