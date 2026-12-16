import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../middleware/error.js';
import { validate } from '../middleware/validate.js';
import { authenticate } from '../middleware/auth.js';
import { loginLimiter, resetLimiter } from '../middleware/rateLimit.js';
import * as authController from '../controllers/authController.js';

const router = Router();

router.post(
  '/login',
  loginLimiter,
  validate({
    body: z.object({
      email: z.string().email(),
      password: z.string().min(1)
    })
  }),
  asyncHandler(authController.login)
);

router.post('/refresh', asyncHandler(authController.refresh));
router.post('/logout', asyncHandler(authController.logout));
router.get('/me', authenticate, asyncHandler(authController.me));

router.post(
  '/change-password',
  authenticate,
  validate({
    body: z.object({
      currentPassword: z.string().min(1).max(200),
      password: z.string().min(8).max(72)
    })
  }),
  asyncHandler(authController.changePassword)
);

router.post(
  '/forgot',
  resetLimiter,
  validate({ body: z.object({ email: z.string().email() }) }),
  asyncHandler(authController.forgotPassword)
);

router.post(
  '/reset',
  resetLimiter,
  validate({
    body: z.object({
      token: z.string().min(10).max(200),
      password: z.string().min(8).max(72)
    })
  }),
  asyncHandler(authController.resetPassword)
);

export default router;
