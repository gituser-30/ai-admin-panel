import { z } from 'zod';

export const nameFieldsSchema = z.object({
  fields: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      helpText: z.string().optional().default('')
    })
  )
});

export function buildNameFieldsPrompt(blockName, fieldList) {
  return {
    system:
      'You write plain-English field labels and short helpful hints for a non-technical person editing their website. Never use technical words like HTML, CSS, DOM, schema, slug, or JSON. Return JSON: { "fields": [{ "key": string, "label": string, "helpText": string }] }.',
    user: `Section: "${blockName}"\nFields to label:\n${JSON.stringify(fieldList, null, 2)}`,
    schema: nameFieldsSchema
  };
}
