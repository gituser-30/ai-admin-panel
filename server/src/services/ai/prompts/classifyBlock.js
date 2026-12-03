import { z } from 'zod';

export const classifyBlockSchema = z.object({
  type: z.enum([
    'navbar',
    'hero',
    'features',
    'cards-grid',
    'text',
    'gallery',
    'testimonials',
    'pricing',
    'faq',
    'cta',
    'form',
    'footer',
    'embed',
    'section'
  ]),
  name: z.string().min(1).max(80),
  hasRepeatingList: z.boolean()
});

export function buildClassifyBlockPrompt(trimmedHtml) {
  return {
    system:
      'You classify website sections for a non-technical website owner. Return JSON: { "type": string, "name": string, "hasRepeatingList": boolean }. Use plain friendly names like "Top Navigation", "Welcome Banner", "News Cards", "Contact Form", "Footer".',
    user: `Classify this HTML section:\n\n${trimmedHtml}`,
    schema: classifyBlockSchema
  };
}
