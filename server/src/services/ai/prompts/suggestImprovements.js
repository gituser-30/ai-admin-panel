import { z } from 'zod';

export const improveTextSchema = z.object({
  suggestion: z.string(),
  explanation: z.string().default('')
});

export const seoSuggestSchema = z.object({
  metaTitle: z.string().max(70),
  metaDescription: z.string().max(170)
});

export function buildImproveTextPrompt({ text, action, targetLanguage = 'English' }) {
  const instructions = {
    improve: 'Improve the clarity, flow, and professionalism while keeping the exact meaning.',
    shorter: 'Make this text concise and punchy without losing key information.',
    grammar: 'Fix any spelling, grammar, or punctuation mistakes only.',
    translate: `Translate this text naturally into ${targetLanguage}.`,
    alt: 'Write a clear, concise image description (alt text) for screen readers and search engines.'
  };

  return {
    system:
      'You help a non-technical website owner polish their website text. Return JSON: { "suggestion": string, "explanation": string }.',
    user: `Task: ${instructions[action] || instructions.improve}\n\nOriginal text:\n${text}`,
    schema: improveTextSchema
  };
}

export function buildSeoSuggestPrompt({ pageTitle, pageText }) {
  return {
    system:
      'Write a clear Google search title (max 60 chars) and description (max 155 chars) for this page. Return JSON: { "metaTitle": string, "metaDescription": string }.',
    user: `Page title: ${pageTitle}\nPage summary:\n${pageText.slice(0, 1500)}`,
    schema: seoSuggestSchema
  };
}
