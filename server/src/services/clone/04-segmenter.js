import crypto from 'crypto';
import * as cheerio from 'cheerio';
import { llm } from '../ai/groq.js';
import { buildClassifyBlockPrompt } from '../ai/prompts/classifyBlock.js';

function normalizeShapeSignature(html) {
  const $ = cheerio.load(html, null, false);
  const tags = [];
  $('*')
    .slice(0, 30)
    .each((_, el) => {
      tags.push(el.tagName || '');
    });
  return crypto.createHash('md5').update(tags.join('>')).digest('hex');
}

function heuristicClassify($el) {
  const tag = ($el.prop('tagName') || '').toLowerCase();
  const cls = ($el.attr('class') || '').toLowerCase();
  const id = ($el.attr('id') || '').toLowerCase();
  const combined = `${tag} ${cls} ${id}`;

  if (tag === 'header' || /\b(header|navbar|topbar|site-header)\b/.test(combined)) {
    return { type: 'navbar', name: 'Top Navigation', hasRepeatingList: false };
  }
  if (tag === 'footer' || /\b(footer|site-footer)\b/.test(combined)) {
    return { type: 'footer', name: 'Footer', hasRepeatingList: false };
  }
  if (/\b(hero|banner|jumbotron)\b/.test(combined)) {
    return { type: 'hero', name: 'Hero Banner', hasRepeatingList: false };
  }
  if ($el.find('form').length > 0) {
    return { type: 'form', name: 'Contact Form', hasRepeatingList: false };
  }
  if ($el.find('iframe').length > 0) {
    return { type: 'embed', name: 'Embedded Content', hasRepeatingList: false };
  }
  if (/\b(cards|grid|news|blog|posts|team|features)\b/.test(combined)) {
    return { type: 'cards-grid', name: 'Cards Section', hasRepeatingList: true };
  }
  return { type: 'section', name: 'Content Section', hasRepeatingList: false };
}

export async function segmentPages(capturedPages, onLog = () => {}) {
  const segmentedPages = [];
  const headerCandidates = new Map(); // sig -> { html, count }
  const footerCandidates = new Map();

  for (const page of capturedPages) {
    const html = page.rewrittenHtml || page.renderedHtml || '';
    const $ = cheerio.load(html);
    const body = $('body');
    const rawBlocks = [];

    // Extract top-level semantic sections
    const children = body.children().toArray().filter((el) => {
      const tag = (el.tagName || '').toLowerCase();
      return !['script', 'style', 'noscript', 'link', 'meta'].includes(tag);
    });

    // If body has a single wrapper (e.g. #app, #root, .wrapper), unwrap one level if it has multiple sections
    let candidates = children;
    if (candidates.length === 1) {
      const inner = $(candidates[0]).children().toArray().filter((el) => {
        const tag = (el.tagName || '').toLowerCase();
        return !['script', 'style', 'noscript'].includes(tag);
      });
      if (inner.length > 1) candidates = inner;
    }

    for (const el of candidates) {
      const $el = $(el);
      const tag = (el.tagName || '').toLowerCase();

      // If <main>, split its direct children into sections
      if (tag === 'main') {
        const mainChildren = $el.children().toArray().filter((c) => {
          const ct = (c.tagName || '').toLowerCase();
          return !['script', 'style', 'noscript'].includes(ct);
        });
        if (mainChildren.length > 0) {
          for (const mc of mainChildren) {
            rawBlocks.push({ html: $.html(mc), $el: $(mc) });
          }
          continue;
        }
      }

      rawBlocks.push({ html: $.html(el), $el });
    }

    const blocks = [];
    for (let i = 0; i < rawBlocks.length; i++) {
      const { html: blockHtml, $el } = rawBlocks[i];
      if (!blockHtml.trim()) continue;

      let info = heuristicClassify($el);
      if (llm.isConfigured() && info.type === 'section') {
        const trimmed = blockHtml.replace(/\s+/g, ' ').slice(0, 2500);
        const aiRes = await llm.json(buildClassifyBlockPrompt(trimmed));
        if (aiRes) info = aiRes;
      }

      const sig = normalizeShapeSignature(blockHtml);
      if (info.type === 'navbar' && i === 0) {
        const cur = headerCandidates.get(sig) || { html: blockHtml, count: 0 };
        cur.count += 1;
        headerCandidates.set(sig, cur);
      }
      if (info.type === 'footer' && i === rawBlocks.length - 1) {
        const cur = footerCandidates.get(sig) || { html: blockHtml, count: 0 };
        cur.count += 1;
        footerCandidates.set(sig, cur);
      }

      blocks.push({
        order: i,
        type: info.type,
        name: info.name,
        hasRepeatingList: info.hasRepeatingList,
        signature: sig,
        html: blockHtml
      });
    }

    segmentedPages.push({
      ...page,
      blocks
    });
  }

  // Detect global header & footer (>= 80% of pages when > 1 page, or single header/footer on 1 page)
  const threshold = Math.max(1, Math.ceil(capturedPages.length * 0.8));
  let globalHeaderSig = null;
  let globalFooterSig = null;

  for (const [sig, data] of headerCandidates.entries()) {
    if (data.count >= threshold) {
      globalHeaderSig = sig;
      break;
    }
  }
  for (const [sig, data] of footerCandidates.entries()) {
    if (data.count >= threshold) {
      globalFooterSig = sig;
      break;
    }
  }

  onLog(`Segmented ${segmentedPages.length} pages into editable sections`);
  return { segmentedPages, globalHeaderSig, globalFooterSig };
}
