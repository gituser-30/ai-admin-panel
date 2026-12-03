import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { User } from '../models/User.js';
import { asyncHandler, AppError } from '../middleware/error.js';
import { validate } from '../middleware/validate.js';
import { authenticate } from '../middleware/auth.js';
import { requireRole } from '../middleware/role.js';

const router = Router();
router.use(authenticate);
router.use(requireRole('superadmin', 'admin'));

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const users = await User.find().select('-passwordHash -resetTokenHash').sort({ createdAt: -1 }).lean();
    res.json({ users });
  })
);

router.post(
  '/',
  validate({
    body: z.object({
      name: z.string().min(1),
      email: z.string().email(),
      password: z.string().min(8),
      role: z.enum(['admin', 'editor']).default('editor'),
      siteIds: z.array(z.string()).optional()
    })
  }),
  asyncHandler(async (req, res) => {
    const existing = await User.findOne({ email: req.body.email.toLowerCase() });
    if (existing) throw new AppError('A team member with this email already exists', 409, 'EMAIL_EXISTS');

    const passwordHash = await bcrypt.hash(req.body.password, 12);
    const user = await User.create({
      name: req.body.name,
      email: req.body.email.toLowerCase(),
      passwordHash,
      role: req.body.role,
      siteIds: req.body.siteIds || []
    });

    res.status(201).json({
      user: { _id: user._id, name: user.name, email: user.email, role: user.role, active: user.active }
    });
  })
);

router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const { role, active, siteIds, name } = req.body;
    const update = {};
    if (name !== undefined) update.name = name;
    if (role !== undefined && ['admin', 'editor'].includes(role)) update.role = role;
    if (active !== undefined) update.active = Boolean(active);
    if (siteIds !== undefined) update.siteIds = siteIds;

    const user = await User.findByIdAndUpdate(req.params.id, update, { new: true }).select('-passwordHash');
    if (!user) throw new AppError('Team member not found', 404, 'USER_NOT_FOUND');
    res.json({ user });
  })
);

export default router;
