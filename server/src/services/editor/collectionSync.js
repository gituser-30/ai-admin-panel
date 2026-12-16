import { Collection } from '../../models/Collection.js';
import { CollectionItem } from '../../models/CollectionItem.js';
import { Block } from '../../models/Block.js';
import { templatizeBlock } from '../clone/06-templatizer.js';
import { invalidateSiteCache } from '../renderer/renderPage.js';
import { safeUrl } from '../security/sanitizeContent.js';

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderCollectionHtml(col, items, layout = 'cards') {
  const title = escapeHtml(col.name);

  if (layout === 'table') {
    const rows = items
      .map((item) => {
        const d = item.data || {};
        const itemTitle = escapeHtml(d.title || item.slug);
        const desc = escapeHtml(d.description || '');
        const date = escapeHtml(d.date || '');
        const url = d.url ? escapeHtml(safeUrl(String(d.url))) : '';
        return `<tr>
          <td style="padding: 12px 14px; border-bottom: 1px solid #e2e8f0; font-weight: 600;">${
            url ? `<a href="${url}" style="color: #991b1b; text-decoration: none;">${itemTitle}</a>` : itemTitle
          }</td>
          <td style="padding: 12px 14px; border-bottom: 1px solid #e2e8f0; color: #475569;">${desc}</td>
          <td style="padding: 12px 14px; border-bottom: 1px solid #e2e8f0; color: #64748b; white-space: nowrap;">${date}</td>
        </tr>`;
      })
      .join('\n');

    return `<section data-aicms-collection="${col._id}" data-aicms-layout="table" style="padding: 40px 20px; background-color: #ffffff;">
  <div style="max-width: 1140px; margin: 0 auto;">
    <h2 style="font-size: 26px; font-weight: 700; margin: 0 0 20px; color: #0f172a;">${title}</h2>
    <div style="overflow-x: auto; border: 1px solid #e2e8f0; border-radius: 10px;">
      <table style="width: 100%; border-collapse: collapse; text-align: left; font-size: 14px;">
        <thead style="background-color: #f8fafc;">
          <tr>
            <th style="padding: 12px 14px; border-bottom: 1px solid #e2e8f0;">Title</th>
            <th style="padding: 12px 14px; border-bottom: 1px solid #e2e8f0;">Details</th>
            <th style="padding: 12px 14px; border-bottom: 1px solid #e2e8f0;">Date</th>
          </tr>
        </thead>
        <tbody>${rows || '<tr><td colspan="3" style="padding: 20px; text-align: center; color: #94a3b8;">No items yet.</td></tr>'}</tbody>
      </table>
    </div>
  </div>
</section>`;
  }

  if (layout === 'list') {
    const listHtml = items
      .map((item) => {
        const d = item.data || {};
        const itemTitle = escapeHtml(d.title || item.slug);
        const desc = escapeHtml(d.description || '');
        const date = escapeHtml(d.date || '');
        const url = d.url ? escapeHtml(safeUrl(String(d.url))) : '';
        return `<div style="padding: 16px 20px; border: 1px solid #e2e8f0; border-radius: 10px; background-color: #ffffff; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px;">
          <div>
            <h3 style="margin: 0 0 4px; font-size: 17px; font-weight: 700; color: #0f172a;">${itemTitle}</h3>
            ${desc ? `<p style="margin: 0; font-size: 14px; color: #475569;">${desc}</p>` : ''}
            ${date ? `<span style="display: inline-block; margin-top: 6px; font-size: 12px; color: #64748b;">${date}</span>` : ''}
          </div>
          ${url ? `<a href="${url}" style="padding: 8px 16px; background-color: #991b1b; color: #ffffff; border-radius: 8px; font-size: 13px; font-weight: 600; text-decoration: none;">View</a>` : ''}
        </div>`;
      })
      .join('\n');

    return `<section data-aicms-collection="${col._id}" data-aicms-layout="list" style="padding: 40px 20px; background-color: #f8fafc;">
  <div style="max-width: 1000px; margin: 0 auto;">
    <h2 style="font-size: 26px; font-weight: 700; margin: 0 0 20px; color: #0f172a;">${title}</h2>
    <div style="display: flex; flex-direction: column; gap: 12px;">${listHtml || '<p style="color: #94a3b8;">No items yet.</p>'}</div>
  </div>
</section>`;
  }

  // Default: 'cards'
  const cardsHtml = items
    .map((item) => {
      const d = item.data || {};
      const itemTitle = escapeHtml(d.title || item.slug);
      const desc = escapeHtml(d.description || '');
      const date = escapeHtml(d.date || '');
      const img = d.image ? escapeHtml(safeUrl(String(d.image), { allowDataImage: true })) : '';
      const url = d.url ? escapeHtml(safeUrl(String(d.url))) : '';
      return `<div style="background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; display: flex; flex-direction: column;">
        ${img ? `<img src="${img}" alt="${itemTitle}" style="width: 100%; height: 180px; object-fit: cover; display: block;" />` : ''}
        <div style="padding: 18px; flex: 1; display: flex; flex-direction: column;">
          ${date ? `<span style="font-size: 12px; color: #64748b; margin-bottom: 4px;">${date}</span>` : ''}
          <h3 style="margin: 0 0 8px; font-size: 18px; font-weight: 700; color: #0f172a;">${itemTitle}</h3>
          ${desc ? `<p style="margin: 0 0 14px; font-size: 14px; line-height: 1.5; color: #475569; flex: 1;">${desc}</p>` : ''}
          ${url ? `<a href="${url}" style="display: inline-block; align-self: flex-start; padding: 8px 14px; background-color: #991b1b; color: #ffffff; border-radius: 8px; font-size: 13px; font-weight: 600; text-decoration: none;">Read More</a>` : ''}
        </div>
      </div>`;
    })
    .join('\n');

  return `<section data-aicms-collection="${col._id}" data-aicms-layout="cards" style="padding: 48px 20px; background-color: #f8fafc;">
  <div style="max-width: 1140px; margin: 0 auto;">
    <h2 style="font-size: 28px; font-weight: 700; text-align: center; margin: 0 0 28px; color: #0f172a;">${title}</h2>
    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 20px;">${cardsHtml || '<p style="color: #94a3b8;">No items yet.</p>'}</div>
  </div>
</section>`;
}

/**
 * If a Collection is linked to a dynamic section block (via data-aicms-collection),
 * re-render that block with the latest published items so the live website stays in sync.
 */
export async function syncCollectionBlock(collectionId) {
  const col = await Collection.findById(collectionId).lean();
  if (!col || !col.listTemplateBlockId) return false;

  const block = await Block.findById(col.listTemplateBlockId);
  if (!block || !String(block.template || '').includes('data-aicms-collection')) {
    return false;
  }

  const layoutMatch = String(block.template).match(/data-aicms-layout="([^"]+)"/);
  const layout = layoutMatch?.[1] || 'cards';

  const items = await CollectionItem.find({
    collectionId: col._id,
    deletedAt: null,
    status: 'published'
  })
    .sort({ order: 1, createdAt: -1 })
    .lean();

  const html = renderCollectionHtml(col, items, layout);
  const { template, schema, content } = templatizeBlock(html, col.name);
  block.template = template;
  block.schema = schema;
  block.content = content;
  block.version += 1;
  await block.save();

  invalidateSiteCache(col.siteId);
  return true;
}
