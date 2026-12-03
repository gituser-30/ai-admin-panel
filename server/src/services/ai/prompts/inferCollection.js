import { z } from 'zod';

export const inferCollectionSchema = z.object({
  collectionName: z.string().min(1).max(60),
  slug: z.string().min(1).max(60),
  hasDetailPages: z.boolean(),
  detailRoutePattern: z.string().default('/items/:slug'),
  fields: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      type: z.enum(['text', 'richtext', 'image', 'link', 'date', 'number', 'textarea'])
    })
  )
});

export function buildInferCollectionPrompt(sampleItemsHtml) {
  return {
    system:
      'You analyze repeating items on a website (like news articles, team members, events, or products) and name the list and its fields in plain English. Return JSON matching { collectionName, slug, hasDetailPages, detailRoutePattern, fields: [{ key, label, type }] }.',
    user: `Sample repeating items HTML:\n\n${sampleItemsHtml}`,
    schema: inferCollectionSchema
  };
}
