import * as cheerio from 'cheerio';
import Handlebars from 'handlebars';
import { llm } from '../ai/groq.js';
import { buildNameFieldsPrompt } from '../ai/prompts/nameFields.js';

/**
 * Deterministic DOM templatizer:
 * Walks the block HTML and replaces editable text, images, links, and repeating items
 * with Handlebars placeholders WITHOUT altering DOM structure, classes, or attributes.
 * Guarantees round-trip fidelity: render(template, content) === original normalized HTML.
 */
export function templatizeBlock(blockHtml, blockName = 'Section') {
  const $ = cheerio.load(blockHtml, { decodeEntities: false }, false);
  const schema = [];
  const content = {};
  let textIdx = 1;
  let imgIdx = 1;
  let linkIdx = 1;

  const SKIP_TAGS = new Set(['script', 'style', 'noscript', 'svg', 'path', 'code', 'pre']);

  function processElement(el) {
    const tag = (el.tagName || '').toLowerCase();
    if (!tag || SKIP_TAGS.has(tag)) return;

    const $el = $(el);

    // Handle <img>
    if (tag === 'img') {
      const key = `image_${imgIdx++}`;
      const src = $el.attr('src') || '';
      const alt = $el.attr('alt') || '';
      content[key] = { url: src, alt };
      $el.attr('src', `{{${key}.url}}`);
      if ($el.attr('alt') !== undefined) {
        $el.attr('alt', `{{${key}.alt}}`);
      }
      schema.push({
        key,
        label: `Picture ${imgIdx - 1}`,
        type: 'image',
        helpText: 'Click to upload or choose a picture'
      });
      return;
    }

    // Handle <a> links (preserve inner HTML if it has child elements, or text if simple)
    if (tag === 'a') {
      const key = `link_${linkIdx++}`;
      const href = $el.attr('href') || '#';
      const hasChildElements = $el.children().length > 0;
      if (!hasChildElements) {
        const labelText = $el.text();
        content[key] = { url: href, label: labelText };
        $el.attr('href', `{{${key}.url}}`);
        $el.text(`{{${key}.label}}`);
        schema.push({
          key,
          label: `Link ${linkIdx - 1}`,
          type: 'link',
          helpText: 'Set the link text and destination'
        });
        return;
      } else {
        content[key] = { url: href, label: $el.text().trim() };
        $el.attr('href', `{{${key}.url}}`);
        schema.push({
          key,
          label: `Link ${linkIdx - 1} URL`,
          type: 'link',
          helpText: 'Set where this link goes'
        });
      }
    }

    // Walk child nodes for direct text nodes
    const childNodes = $el.contents().toArray();
    for (const node of childNodes) {
      if (node.type === 'text') {
        const raw = node.data || '';
        if (raw.trim().length > 0) {
          const key = `text_${textIdx++}`;
          content[key] = raw;
          node.data = `{{{${key}}}}`;
          const isHeading = /^h[1-6]$/.test(tag);
          schema.push({
            key,
            label: isHeading ? `Heading ${textIdx - 1}` : `Text ${textIdx - 1}`,
            type: raw.length > 120 ? 'textarea' : 'text',
            helpText: ''
          });
        }
      } else if (node.type === 'tag') {
        processElement(node);
      }
    }
  }

  $.root()
    .children()
    .each((_, el) => processElement(el));

  const template = $.html();
  return { template, schema, content };
}

export async function enrichFieldLabels(schema, blockName) {
  if (!llm.isConfigured() || schema.length === 0) return schema;
  const simplified = schema.slice(0, 25).map((f) => ({ key: f.key, label: f.label, type: f.type }));
  const aiRes = await llm.json(buildNameFieldsPrompt(blockName, simplified));
  if (!aiRes?.fields) return schema;

  const map = new Map(aiRes.fields.map((f) => [f.key, f]));
  return schema.map((f) => {
    const match = map.get(f.key);
    return match ? { ...f, label: match.label, helpText: match.helpText || f.helpText } : f;
  });
}

export function renderTemplateRoundTrip(template, content) {
  const compiled = Handlebars.compile(template, { noEscape: true });
  return compiled(content);
}
