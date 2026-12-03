import * as cheerio from 'cheerio';
import { llm } from '../ai/groq.js';
import { buildInferCollectionPrompt } from '../ai/prompts/inferCollection.js';

export function detectRepeatingChildren(blockHtml) {
  const $ = cheerio.load(blockHtml, null, false);
  const root = $.root().children().first();
  if (!root.length) return null;

  let bestContainer = null;
  let bestChildren = [];

  root.find('*').addBack().each((_, el) => {
    const $el = $(el);
    const kids = $el.children().toArray().filter((c) => {
      const t = (c.tagName || '').toLowerCase();
      return !['script', 'style', 'br', 'hr'].includes(t);
    });
    if (kids.length >= 3) {
      const firstTag = kids[0].tagName;
      const sameTagCount = kids.filter((k) => k.tagName === firstTag).length;
      if (sameTagCount >= 3 && sameTagCount === kids.length) {
        if (kids.length > bestChildren.length) {
          bestContainer = $el;
          bestChildren = kids;
        }
      }
    }
  });

  if (!bestContainer || bestChildren.length < 3) return null;
  return {
    containerTag: bestContainer.prop('tagName')?.toLowerCase(),
    itemTag: bestChildren[0].tagName?.toLowerCase(),
    count: bestChildren.length,
    sampleHtml: bestChildren.slice(0, 2).map((c) => $.html(c)).join('\n')
  };
}

export async function inferCollections(segmentedPages, onLog = () => {}) {
  const collections = [];

  for (const page of segmentedPages) {
    for (const block of page.blocks) {
      if (block.type === 'navbar' || block.type === 'footer') continue;
      const repeating = detectRepeatingChildren(block.html);
      if (!repeating) continue;

      let inferred = null;
      if (llm.isConfigured()) {
        inferred = await llm.json(buildInferCollectionPrompt(repeating.sampleHtml.slice(0, 3000)));
      }

      if (!inferred) {
        inferred = {
          collectionName: block.name || 'Items List',
          slug: `list-${collections.length + 1}`,
          hasDetailPages: false,
          detailRoutePattern: '/items/:slug',
          fields: [
            { key: 'title', label: 'Title', type: 'text' },
            { key: 'description', label: 'Description', type: 'textarea' },
            { key: 'image', label: 'Picture', type: 'image' },
            { key: 'link', label: 'Link', type: 'link' }
          ]
        };
      }

      block.repeatingInfo = repeating;
      block.inferredCollection = inferred;
      if (inferred.hasDetailPages) {
        collections.push({
          ...inferred,
          sourcePagePath: page.path
        });
      }
    }
  }

  onLog(`Detected ${collections.length} dynamic content lists`);
  return collections;
}
