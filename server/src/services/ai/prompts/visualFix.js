import { z } from 'zod';

export const visualFixSchema = z.object({
  reason: z.string(),
  cssPatch: z.string().default(''),
  templatePatch: z.string().optional()
});

export function buildVisualFixPrompt({ blockName, similarity, blockCss, blockHtml }) {
  return {
    system:
      'You are a CSS fidelity engineer. A cloned website block looks slightly different from the original. Propose a minimal CSS patch scoped to the block to fix spacing, fonts, colors, or alignment. Never rewrite text content. Return JSON: { "reason": string, "cssPatch": string }.',
    user: `Block: "${blockName}" (current similarity: ${(similarity * 100).toFixed(2)}%)\nCurrent CSS:\n${blockCss.slice(0, 2000)}\n\nBlock HTML:\n${blockHtml.slice(0, 3000)}`,
    schema: visualFixSchema
  };
}
