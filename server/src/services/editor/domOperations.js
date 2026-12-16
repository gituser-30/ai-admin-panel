import Handlebars from 'handlebars';
import * as cheerio from 'cheerio';
import { templatizeBlock } from '../clone/06-templatizer.js';
import { sanitizeRichText } from '../security/sanitizeHtml.js';
import { AppError } from '../../middleware/error.js';
import { safeUrl, safeStyleValue, sanitizeAttrText } from '../security/sanitizeContent.js';

const STYLE_WHITELIST = new Set([
  'color',
  'background-color',
  'font-size',
  'font-weight',
  'text-align',
  'padding',
  'margin',
  'border-radius',
  'display',
  'width',
  'max-width',
  'height',
  'max-height',
  'margin-left',
  'margin-right',
  'object-fit',
  'aspect-ratio',
  'border'
]);

const INSERT_SNIPPETS = {
  heading: '<h2 style="font-size: 26px; font-weight: 700; margin: 12px 0;">New Heading</h2>',
  paragraph: '<p style="font-size: 15px; line-height: 1.6; margin: 10px 0;">Click here to edit this paragraph text.</p>',
  button: '<a href="#" style="display: inline-block; padding: 10px 20px; background-color: #991b1b; color: #ffffff; font-weight: 600; border-radius: 8px; text-decoration: none; margin: 6px 4px;">New Button</a>',
  link: '<a href="#" style="margin: 0 8px; text-decoration: underline;">New Link</a>',
  image: '<img src="https://placehold.co/800x400/e2e8f0/334155?text=Click+to+Upload+Picture" alt="New picture" style="max-width: 100%; height: auto; border-radius: 8px; display: block; margin: 12px 0;" />',
  divider: '<hr style="border: 0; border-top: 1px solid #cbd5e1; margin: 20px 0;" />',
  table: `<div style="overflow-x: auto; margin: 16px 0;">
  <table style="width: 100%; border-collapse: collapse; border: 1px solid #cbd5e1; font-size: 14px;">
    <thead>
      <tr style="background-color: #991b1b; color: #ffffff;">
        <th style="padding: 10px 12px; border: 1px solid #cbd5e1; text-align: left;">Column 1</th>
        <th style="padding: 10px 12px; border: 1px solid #cbd5e1; text-align: left;">Column 2</th>
        <th style="padding: 10px 12px; border: 1px solid #cbd5e1; text-align: left;">Column 3</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td style="padding: 10px 12px; border: 1px solid #cbd5e1;">Row 1, Cell 1</td>
        <td style="padding: 10px 12px; border: 1px solid #cbd5e1;">Row 1, Cell 2</td>
        <td style="padding: 10px 12px; border: 1px solid #cbd5e1;">Row 1, Cell 3</td>
      </tr>
      <tr>
        <td style="padding: 10px 12px; border: 1px solid #cbd5e1;">Row 2, Cell 1</td>
        <td style="padding: 10px 12px; border: 1px solid #cbd5e1;">Row 2, Cell 2</td>
        <td style="padding: 10px 12px; border: 1px solid #cbd5e1;">Row 2, Cell 3</td>
      </tr>
    </tbody>
  </table>
</div>`,
  form: `<form method="post" style="max-width: 640px; margin: 16px 0; padding: 20px; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #ffffff;">
  <h3 style="margin: 0 0 14px; font-size: 20px; font-weight: 700; color: #0f172a;">Inquiry Form</h3>
  <div class="mb-3" style="margin-bottom: 14px;">
    <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px; color: #334155;">Full Name</label>
    <input type="text" name="name" placeholder="Enter your name" required style="width: 100%; padding: 9px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px;" />
  </div>
  <div class="mb-3" style="margin-bottom: 14px;">
    <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px; color: #334155;">Email Address</label>
    <input type="email" name="email" placeholder="you@example.com" required style="width: 100%; padding: 9px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px;" />
  </div>
  <div class="mb-3" style="margin-bottom: 14px;">
    <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px; color: #334155;">Message</label>
    <textarea name="message" rows="3" placeholder="Write your message..." style="width: 100%; padding: 9px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px;"></textarea>
  </div>
  <button type="submit" style="padding: 10px 22px; background-color: #991b1b; color: #ffffff; border: 0; border-radius: 8px; font-weight: 600; font-size: 14px; cursor: pointer;">Submit</button>
</form>`,
  video: `<div style="margin: 16px 0; max-width: 720px;">
  <iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ" title="Embedded Video" style="width: 100%; height: 400px; border: 0; border-radius: 12px;" allowfullscreen></iframe>
</div>`,
  list: `<ul style="margin: 12px 0; padding-left: 22px; font-size: 15px; line-height: 1.7;">
  <li>First list item</li>
  <li>Second list item</li>
  <li>Third list item</li>
</ul>`,
  accordion: `<details style="margin: 10px 0; padding: 12px 16px; border: 1px solid #e2e8f0; border-radius: 10px; background-color: #ffffff;">
  <summary style="font-weight: 600; font-size: 15px; cursor: pointer; color: #0f172a;">Click to expand question or topic</summary>
  <p style="margin: 10px 0 0; font-size: 14px; line-height: 1.6; color: #475569;">Write the answer or detailed information here.</p>
</details>`,
  card: `<div style="margin: 12px 0; padding: 20px; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #ffffff;">
  <h3 style="margin: 0 0 8px; font-size: 18px; font-weight: 700; color: #0f172a;">Card Title</h3>
  <p style="margin: 0; font-size: 14px; line-height: 1.6; color: #475569;">Click to edit this card content or add a button/image inside.</p>
</div>`
};

function normalizeVideoUrl(rawUrl) {
  const url = String(rawUrl || '').trim();
  if (!url) return '';
  // Convert standard YouTube watch / share links to embed URLs
  const ytWatch = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/)([A-Za-z0-9_-]{6,})/);
  if (ytWatch) {
    return `https://www.youtube.com/embed/${ytWatch[1]}`;
  }
  const vimeo = url.match(/vimeo\.com\/(\d+)/);
  if (vimeo && !url.includes('player.vimeo.com')) {
    return `https://player.vimeo.com/video/${vimeo[1]}`;
  }
  return url;
}

function escapeHtmlAttr(val) {
  return String(val || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function buildFieldMarkup({ fieldType = 'text', label = 'New Field', placeholder = '', required = false, options = [] }) {
  const safeLabel = escapeHtmlAttr(label || 'New Field');
  const slug = String(label || 'field')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'field';
  const reqAttr = required ? ' required' : '';
  const phAttr = placeholder ? ` placeholder="${escapeHtmlAttr(placeholder)}"` : '';
  const inputStyle = 'width: 100%; padding: 9px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px;';

  if (fieldType === 'textarea') {
    return `<div class="mb-3" style="margin-bottom: 14px;">
  <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">${safeLabel}</label>
  <textarea name="${slug}" rows="3"${phAttr}${reqAttr} style="${inputStyle}"></textarea>
</div>`;
  }

  if (fieldType === 'select') {
    const opts = (Array.isArray(options) ? options : String(options || '').split(/[\n,]/))
      .map((o) => o.trim())
      .filter(Boolean);
    const optHtml = (opts.length > 0 ? opts : ['Option 1', 'Option 2'])
      .map((o) => `<option value="${escapeHtmlAttr(o)}">${escapeHtmlAttr(o)}</option>`)
      .join('');
    return `<div class="mb-3" style="margin-bottom: 14px;">
  <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">${safeLabel}</label>
  <select name="${slug}"${reqAttr} style="${inputStyle}">${optHtml}</select>
</div>`;
  }

  if (fieldType === 'checkbox') {
    return `<div class="mb-3" style="margin-bottom: 14px; display: flex; align-items: center; gap: 8px;">
  <input type="checkbox" name="${slug}"${reqAttr} />
  <label style="font-size: 13px; font-weight: 600; margin: 0;">${safeLabel}</label>
</div>`;
  }

  const allowedTypes = new Set(['text', 'email', 'tel', 'number', 'date', 'file', 'url']);
  const safeType = allowedTypes.has(fieldType) ? fieldType : 'text';
  return `<div class="mb-3" style="margin-bottom: 14px;">
  <label style="display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px;">${safeLabel}</label>
  <input type="${safeType}" name="${slug}"${phAttr}${reqAttr} style="${inputStyle}" />
</div>`;
}


function cleanUpdates(u) {
  if (!u || typeof u !== 'object' || Array.isArray(u)) return {};
  const out = { ...u };
  for (const k of ['text', 'label']) {
    if (out[k] !== undefined) out[k] = String(out[k]).replace(/[<>]/g, '');
  }
  for (const k of ['alt', 'placeholder']) {
    if (out[k] !== undefined) out[k] = sanitizeAttrText(String(out[k]));
  }
  if (out.options !== undefined) {
    out.options = (Array.isArray(out.options) ? out.options : String(out.options).split(/[\n,]/)).map((o) =>
      sanitizeAttrText(String(o).replace(/[<>]/g, ''))
    );
  }
  return out;
}

function parseStyleString(styleStr = '') {
  const map = new Map();
  for (const decl of styleStr.split(';')) {
    const idx = decl.indexOf(':');
    if (idx === -1) continue;
    const prop = decl.slice(0, idx).trim().toLowerCase();
    const val = decl.slice(idx + 1).trim();
    if (prop && val) map.set(prop, val);
  }
  return map;
}

function serializeStyleMap(map) {
  return [...map.entries()].map(([k, v]) => `${k}: ${v}`).join('; ');
}

function resolveElementByPath($, pathIndices) {
  if (!Array.isArray(pathIndices) || pathIndices.length === 0) {
    return null;
  }
  let current = $.root().children().eq(pathIndices[0]);
  for (let i = 1; i < pathIndices.length; i++) {
    if (!current || current.length === 0) return null;
    current = current.children().eq(pathIndices[i]);
  }
  return current && current.length > 0 ? current : null;
}

function sanitizeHref(raw) {
  const val = String(raw || '').trim();
  if (!val) return '#';
  if (safeUrl(val) === '#' && val !== '#') return '#';
  // Strip /sites/<domain> prefix if copied from preview
  const stripped = safeUrl(val.replace(/^\/sites\/[^/]+/, ''));
  return stripped || '/';
}

/**
 * Render block HTML, apply a safe no-code DOM operation, and re-templatize back into
 * { template, schema, content } so everything remains editable in MongoDB.
 */
export function applyDomAction(block, payload) {
  const compiled = Handlebars.compile(block.template || '', { noEscape: true });
  const concreteHtml = compiled(block.content || {});
  const $ = cheerio.load(concreteHtml, { decodeEntities: false }, false);

  const { action, elementPath, updates: rawUpdates = {}, insertType, position = 'after' } = payload;
  const updates = cleanUpdates(rawUpdates);

  if (action === 'update_section_style') {
    const rootEl = $.root().children().first();
    if (!rootEl || rootEl.length === 0) {
      throw new AppError('Section has no root element to style', 400, 'INVALID_SECTION');
    }
    const styleMap = parseStyleString(rootEl.attr('style') || '');
    for (const [prop, val] of Object.entries(updates.styles || {})) {
      const normProp = prop.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
      if (!STYLE_WHITELIST.has(normProp)) continue;
      if (val === '' || val === null) {
        styleMap.delete(normProp);
      } else {
        {
          const okVal = safeStyleValue(val);
          if (okVal !== null) styleMap.set(normProp, okVal);
        }
      }
    }
    const serialized = serializeStyleMap(styleMap);
    if (serialized) rootEl.attr('style', serialized);
    else rootEl.removeAttr('style');
  } else {
    const target = resolveElementByPath($, elementPath);
    if (!target) {
      throw new AppError('Selected element could not be found in this section', 404, 'ELEMENT_NOT_FOUND');
    }

    if (action === 'update_element') {
      if (updates.text !== undefined) {
        const safeText = sanitizeRichText(String(updates.text)).replace(/<\/?[^>]+(>|$)/g, '');
        if (target.children().length === 0) {
          target.text(safeText);
        } else {
          // Update first direct non-empty text node, or prepend if none
          const textNode = target
            .contents()
            .toArray()
            .find((n) => n.type === 'text' && (n.data || '').trim().length > 0);
          if (textNode) {
            textNode.data = safeText;
          } else {
            target.prepend(safeText);
          }
        }
      }

      if (updates.href !== undefined && target.is('a')) {
        target.attr('href', sanitizeHref(updates.href));
      }

      if (updates.src !== undefined && target.is('img')) {
        target.attr('src', safeUrl(String(updates.src).trim(), { allowDataImage: true }));
      }

      if (updates.src !== undefined && target.is('iframe, video')) {
        const videoSrc = safeUrl(normalizeVideoUrl(updates.src), { httpsOnly: true });
        if (target.is('iframe')) {
          target.attr('src', videoSrc);
        } else {
          const sourceEl = target.find('source').first();
          if (sourceEl.length > 0) sourceEl.attr('src', videoSrc);
          else target.attr('src', videoSrc);
        }
      }

      if (updates.alt !== undefined && target.is('img')) {
        target.attr('alt', String(updates.alt));
      }

      if (updates.styles && typeof updates.styles === 'object') {
        const styleMap = parseStyleString(target.attr('style') || '');
        for (const [prop, val] of Object.entries(updates.styles)) {
          const normProp = prop.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
          if (!STYLE_WHITELIST.has(normProp)) continue;
          if (val === '' || val === null) {
            styleMap.delete(normProp);
          } else {
            {
          const okVal = safeStyleValue(val);
          if (okVal !== null) styleMap.set(normProp, okVal);
        }
          }
        }
        const serialized = serializeStyleMap(styleMap);
        if (serialized) target.attr('style', serialized);
        else target.removeAttr('style');
      }
    } else if (action === 'duplicate_element') {
      // If user clicked an <a> inside an <li>, duplicate the <li> so menus/lists duplicate cleanly
      let nodeToClone = target;
      const parentLi = target.closest('li');
      if (parentLi.length > 0 && parentLi[0] !== target[0] && target.is('a, span, button')) {
        nodeToClone = parentLi;
      }
      const cloned = nodeToClone.clone();
      if (updates.text !== undefined) {
        const safeText = String(updates.text).trim();
        const link = cloned.is('a') ? cloned : cloned.find('a').first();
        if (link.length > 0 && link.children().length === 0) {
          link.text(safeText);
        } else if (cloned.children().length === 0) {
          cloned.text(safeText);
        }
      }
      if (updates.href !== undefined) {
        const link = cloned.is('a') ? cloned : cloned.find('a').first();
        if (link.length > 0) link.attr('href', sanitizeHref(updates.href));
      }
      if (updates.src !== undefined) {
        const img = cloned.is('img') ? cloned : cloned.find('img').first();
        if (img.length > 0) img.attr('src', safeUrl(String(updates.src).trim(), { allowDataImage: true }));
      }
      nodeToClone.after(cloned);
    } else if (action === 'delete_element') {
      if (elementPath.length <= 1 && $.root().children().length <= 1) {
        throw new AppError('Use "Remove Section" to delete the entire section', 400, 'CANNOT_DELETE_ROOT');
      }
      target.remove();
    } else if (action === 'move_element') {
      const dir = payload.direction === -1 ? -1 : 1;
      if (dir === -1) {
        const prev = target.prev();
        if (prev.length > 0) prev.before(target);
      } else {
        const next = target.next();
        if (next.length > 0) next.after(target);
      }
    } else if (action === 'insert_element') {
      const snippet = INSERT_SNIPPETS[insertType];
      if (!snippet) {
        throw new AppError('Unknown element type to insert', 400, 'INVALID_INSERT_TYPE');
      }
      const $newEl = cheerio.load(snippet, { decodeEntities: false }, false);
      if (updates.text) {
        $newEl.root().children().first().text(String(updates.text));
      }
      if (updates.href && $newEl.root().children().first().is('a')) {
        $newEl.root().children().first().attr('href', sanitizeHref(updates.href));
      }
      if (updates.src && $newEl.root().children().first().is('img')) {
        $newEl.root().children().first().attr('src', safeUrl(String(updates.src).trim(), { allowDataImage: true }));
      }
      if (position === 'inside') {
        target.append($newEl.html());
      } else if (position === 'before') {
        target.before($newEl.html());
      } else {
        target.after($newEl.html());
      }
    } else if (action === 'add_table_row') {
      const table = target.is('table') ? target : target.closest('table');
      if (!table || table.length === 0) {
        throw new AppError('Click inside a table to add a row', 400, 'TABLE_NOT_FOUND');
      }
      let row = target.is('tr') ? target : target.closest('tr');
      if (!row || row.length === 0) {
        row = table.find('tbody tr').last();
        if (row.length === 0) row = table.find('tr').last();
      }
      if (!row || row.length === 0) {
        throw new AppError('Table has no rows to copy', 400, 'ROW_NOT_FOUND');
      }
      const newRow = row.clone();
      newRow.find('td, th').each((_, cellEl) => {
        const $cell = $(cellEl);
        if ($cell.is('th') && $cell.closest('thead').length > 0) {
          // If adding a row from thead, convert th -> td for body
          const td = $('<td></td>').attr('style', $cell.attr('style') || '').attr('class', $cell.attr('class') || '').text('New cell');
          $cell.replaceWith(td);
        } else {
          $cell.text($cell.is('th') ? 'New Header' : 'New cell');
        }
      });
      if (row.closest('thead').length > 0) {
        const tbody = table.find('tbody').first();
        if (tbody.length > 0) tbody.prepend(newRow);
        else row.after(newRow);
      } else if (position === 'before') {
        row.before(newRow);
      } else {
        row.after(newRow);
      }
    } else if (action === 'delete_table_row') {
      const table = target.is('table') ? target : target.closest('table');
      const row = target.is('tr') ? target : target.closest('tr');
      if (!table || !row || row.length === 0) {
        throw new AppError('Click inside a table row to delete it', 400, 'ROW_NOT_FOUND');
      }
      if (table.find('tr').length <= 1) {
        throw new AppError('Cannot delete the only remaining row in the table', 400, 'CANNOT_DELETE_LAST_ROW');
      }
      row.remove();
    } else if (action === 'add_table_column') {
      const table = target.is('table') ? target : target.closest('table');
      if (!table || table.length === 0) {
        throw new AppError('Click inside a table to add a column', 400, 'TABLE_NOT_FOUND');
      }
      const cell = target.is('td, th') ? target : target.closest('td, th');
      const refRow = cell.length > 0 ? cell.closest('tr') : table.find('tr').first();
      const cellsInRef = refRow.children('td, th');
      const colIndex = cell.length > 0 ? cellsInRef.index(cell) : Math.max(0, cellsInRef.length - 1);

      table.find('tr').each((rowIdx, trEl) => {
        const $tr = $(trEl);
        const rowCells = $tr.children('td, th');
        const isHeaderRow = $tr.closest('thead').length > 0 || (rowIdx === 0 && rowCells.first().is('th'));
        const refCell = rowCells.eq(Math.min(colIndex, Math.max(0, rowCells.length - 1)));
        const tagName = isHeaderRow ? 'th' : 'td';
        const newCell = $(`<${tagName}></${tagName}>`).text(isHeaderRow ? 'New Column' : 'New cell');
        const refStyle = refCell.attr('style');
        const refClass = refCell.attr('class');
        if (refStyle) newCell.attr('style', refStyle);
        else if (!refClass) newCell.attr('style', 'padding: 10px 12px; border: 1px solid #cbd5e1;');
        if (refClass) newCell.attr('class', refClass);
        if (refCell.length === 0) {
          $tr.append(newCell);
        } else if (position === 'before') {
          refCell.before(newCell);
        } else {
          refCell.after(newCell);
        }
      });
    } else if (action === 'delete_table_column') {
      const table = target.is('table') ? target : target.closest('table');
      const cell = target.is('td, th') ? target : target.closest('td, th');
      if (!table || !cell || cell.length === 0) {
        throw new AppError('Click a table cell to delete its column', 400, 'CELL_NOT_FOUND');
      }
      const refRow = cell.closest('tr');
      const colCount = refRow.children('td, th').length;
      if (colCount <= 1) {
        throw new AppError('Cannot delete the only remaining column', 400, 'CANNOT_DELETE_LAST_COL');
      }
      const colIndex = refRow.children('td, th').index(cell);
      table.find('tr').each((_, trEl) => {
        const rowCells = $(trEl).children('td, th');
        if (colIndex >= 0 && colIndex < rowCells.length) {
          rowCells.eq(colIndex).remove();
        }
      });
    } else if (action === 'add_carousel_slide' || action === 'delete_carousel_slide' || action === 'move_carousel_slide') {
      let slide = target.closest('.carousel-item, .swiper-slide, .slick-slide');
      let carouselRoot = target.closest('.carousel, .swiper, .slick-slider, [data-carousel]');
      if (slide.length === 0) {
        // Fallback for flex/scroll banner containers
        const flexParent = target.closest('[style*="scroll-snap-type"], .carousel-inner');
        if (flexParent.length > 0) {
          slide = target.parentsUntil(flexParent).last();
          if (slide.length === 0 && target.parent()[0] === flexParent[0]) slide = target;
        }
      }
      if (!slide || slide.length === 0) {
        throw new AppError('Click inside a banner/carousel slide first', 400, 'SLIDE_NOT_FOUND');
      }
      const slideContainer = slide.parent();
      const allSlides = slideContainer.children('.carousel-item, .swiper-slide, .slick-slide, div');

      if (action === 'add_carousel_slide') {
        const clonedSlide = slide.clone();
        clonedSlide.removeClass('active');
        if (updates.src) {
          const img = clonedSlide.is('img') ? clonedSlide : clonedSlide.find('img').first();
          if (img.length > 0) img.attr('src', safeUrl(String(updates.src).trim(), { allowDataImage: true }));
        }
        if (updates.alt) {
          const img = clonedSlide.is('img') ? clonedSlide : clonedSlide.find('img').first();
          if (img.length > 0) img.attr('alt', String(updates.alt));
        }
        slide.after(clonedSlide);

        // Sync Bootstrap .carousel-indicators if present
        if (carouselRoot.length > 0) {
          const indicators = carouselRoot.find('.carousel-indicators').first();
          if (indicators.length > 0) {
            const lastInd = indicators.children().last();
            const newIdx = indicators.children().length;
            if (lastInd.length > 0) {
              const newInd = lastInd.clone().removeClass('active').removeAttr('aria-current');
              if (newInd.attr('data-bs-slide-to') !== undefined) newInd.attr('data-bs-slide-to', String(newIdx));
              if (newInd.attr('data-slide-to') !== undefined) newInd.attr('data-slide-to', String(newIdx));
              if (newInd.attr('aria-label') !== undefined) newInd.attr('aria-label', `Slide ${newIdx + 1}`);
              indicators.append(newInd);
            }
          }
        }
      } else if (action === 'delete_carousel_slide') {
        if (slideContainer.children().length <= 1) {
          throw new AppError('Cannot delete the only remaining banner slide', 400, 'CANNOT_DELETE_LAST_SLIDE');
        }
        const wasActive = slide.hasClass('active');
        slide.remove();
        if (wasActive) {
          slideContainer.children().first().addClass('active');
        }
        if (carouselRoot.length > 0) {
          const indicators = carouselRoot.find('.carousel-indicators').first();
          if (indicators.length > 0 && indicators.children().length > 1) {
            indicators.children().last().remove();
            if (wasActive) indicators.children().first().addClass('active');
          }
        }
      } else if (action === 'move_carousel_slide') {
        const dir = payload.direction === -1 ? -1 : 1;
        if (dir === -1) {
          const prev = slide.prev();
          if (prev.length > 0) prev.before(slide);
        } else {
          const next = slide.next();
          if (next.length > 0) next.after(slide);
        }
      }
    } else if (action === 'add_form_field' || action === 'update_form_field' || action === 'delete_form_field' || action === 'move_form_field') {
      const formEl = target.is('form') ? target : target.closest('form');
      if (!formEl || formEl.length === 0) {
        throw new AppError('Click inside a form to edit its fields', 400, 'FORM_NOT_FOUND');
      }

      // Find the closest field wrapper inside the form
      const findFieldWrapper = (el) => {
        if (el.is('form')) return null;
        let cur = el.is('input, select, textarea, label') ? el : el.find('input, select, textarea').first();
        if (!cur || cur.length === 0) cur = el;
        const wrapper = cur.closest('.form-group, .mb-3, .field, .form-field');
        if (wrapper.length > 0 && formEl.has(wrapper).length > 0) return wrapper;
        const directChild = cur.parentsUntil(formEl).last();
        if (directChild.length > 0 && !directChild.is('button')) return directChild;
        return cur.parent()[0] === formEl[0] ? cur : null;
      };

      if (action === 'add_form_field') {
        const markup = buildFieldMarkup(payload);
        const wrapper = findFieldWrapper(target);
        if (wrapper && wrapper.length > 0) {
          wrapper.after(markup);
        } else {
          const submitBtn = formEl.find('button[type="submit"], input[type="submit"]').first();
          if (submitBtn.length > 0) submitBtn.before(markup);
          else formEl.append(markup);
        }
      } else if (action === 'update_form_field') {
        const wrapper = findFieldWrapper(target);
        const scope = wrapper && wrapper.length > 0 ? wrapper : target;
        const control = scope.is('input, select, textarea') ? scope : scope.find('input, select, textarea').first();
        const labelEl = scope.is('label') ? scope : scope.find('label').first();

        if (updates.label !== undefined && labelEl.length > 0) {
          labelEl.text(String(updates.label));
        }
        if (control.length > 0) {
          if (updates.placeholder !== undefined && !control.is('select')) {
            control.attr('placeholder', String(updates.placeholder));
          }
          if (updates.required !== undefined) {
            if (updates.required) control.attr('required', 'required');
            else control.removeAttr('required');
          }
          if (updates.fieldType !== undefined && control.is('input')) {
            const allowed = new Set(['text', 'email', 'tel', 'number', 'date', 'file', 'url', 'checkbox']);
            if (allowed.has(updates.fieldType)) control.attr('type', updates.fieldType);
          }
          if (updates.options !== undefined && control.is('select')) {
            const opts = (Array.isArray(updates.options) ? updates.options : String(updates.options).split(/[\n,]/))
              .map((o) => o.trim())
              .filter(Boolean);
            control.empty();
            for (const opt of opts) {
              control.append($('<option></option>').attr('value', opt).text(opt));
            }
          }
        }
      } else if (action === 'delete_form_field') {
        const wrapper = findFieldWrapper(target);
        if (!wrapper || wrapper.length === 0) {
          throw new AppError('Select a form field to delete it', 400, 'FIELD_NOT_FOUND');
        }
        wrapper.remove();
      } else if (action === 'move_form_field') {
        const wrapper = findFieldWrapper(target);
        if (!wrapper || wrapper.length === 0) {
          throw new AppError('Select a form field to move it', 400, 'FIELD_NOT_FOUND');
        }
        const dir = payload.direction === -1 ? -1 : 1;
        if (dir === -1) {
          const prev = wrapper.prev();
          if (prev.length > 0 && !prev.is('h1, h2, h3, h4')) prev.before(wrapper);
        } else {
          const next = wrapper.next();
          if (next.length > 0 && !next.is('button[type="submit"], input[type="submit"]')) next.after(wrapper);
        }
      }
    } else {
      throw new AppError(`Unsupported action: ${action}`, 400, 'INVALID_ACTION');
    }
  }

  const updatedHtml = $.html();
  return templatizeBlock(updatedHtml, block.name);
}
