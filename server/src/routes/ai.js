import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler, AppError } from '../middleware/error.js';
import { validate } from '../middleware/validate.js';
import { authenticate } from '../middleware/auth.js';
import { requirePermission } from '../middleware/permissions.js';
import { PERMISSIONS } from '../config/permissions.js';
import { llm } from '../services/ai/groq.js';
import { buildImproveTextPrompt, buildSeoSuggestPrompt } from '../services/ai/prompts/suggestImprovements.js';

const router = Router();
router.use(authenticate);

router.post(
  '/improve-text',
  requirePermission(PERMISSIONS.AI_USE),
  validate({
    body: z.object({
      text: z.string().min(1).max(5000),
      action: z.enum(['improve', 'shorter', 'grammar', 'translate', 'alt']).default('improve'),
      targetLanguage: z.string().optional()
    })
  }),
  asyncHandler(async (req, res) => {
    if (!llm.isConfigured()) {
      throw new AppError('AI helper is not configured yet (add GROQ_API_KEY in .env)', 503, 'AI_NOT_CONFIGURED');
    }
    const result = await llm.json(buildImproveTextPrompt(req.body));
    if (!result) {
      throw new AppError(`AI helper failed: ${llm.lastError || 'Please check your GROQ_MODEL and GROQ_API_KEY'}`, 502, 'AI_ERROR');
    }
    res.json({ result });
  })
);

router.post(
  '/seo',
  requirePermission(PERMISSIONS.AI_USE),
  validate({
    body: z.object({
      pageTitle: z.string().min(1).max(300),
      pageText: z.string().max(5000).default('')
    })
  }),
  asyncHandler(async (req, res) => {
    if (!llm.isConfigured()) {
      throw new AppError('AI helper is not configured yet (add GROQ_API_KEY in .env)', 503, 'AI_NOT_CONFIGURED');
    }
    const result = await llm.json(buildSeoSuggestPrompt(req.body));
    if (!result) {
      throw new AppError(`AI helper failed: ${llm.lastError || 'Please check your GROQ_MODEL and GROQ_API_KEY'}`, 502, 'AI_ERROR');
    }
    res.json({ result });
  })
);

export default router;
