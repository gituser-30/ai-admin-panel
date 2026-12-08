import Handlebars from 'handlebars';
import * as cheerio from 'cheerio';
import { templatizeBlock } from '../clone/06-templatizer.js';
import { sanitizeRichText } from '../security/sanitizeHtml.js';
import { AppError } from '../../middleware/error.js';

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
  'object-fit'
]);

const INSERT_SNIPPETS = {
  heading: '<h2 style="font-size: 26px; font-weight: 700; margin: 12px 0;">New Heading</h2>',
  paragraph: '<p style="font-size: 15px; line-height: 1.6; margin: 10px 0;">Click here to edit this paragraph text.</p>',
  button: '<a href="#" style="display: inline-block; padding: 10px 20px; background-color: #991b1b; color: #ffffff; font-weight: 600; border-radius: 8px; text-decoration: none; margin: 6px 4px;">New Button</a>',
  link: '<a href="#" style="margin: 0 8px; text-decoration: underline;">New Link</a>',
  image: '<img src="https://placehold.co/800x400/e2e8f0/334155?text=Click+to+Upload+Picture" alt="New picture" style="max-width: 100%; height: auto; border-radius: 8px; display: block; margin: 12px 0;" />',
  divider: '<hr style="border: 0; border-top: 1px solid #cbd5e1; margin: 20px 0;" />'
};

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
  if (/^javascript:/i.test(val)) return '#';
  // Strip /sites/<domain> prefix if copied from preview
  const stripped = val.replace(/^\/sites\/[^/]+/, '');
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

  const { action, elementPath, updates = {}, insertType, position = 'after' } = payload;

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
        styleMap.set(normProp, String(val));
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
        target.attr('src', String(updates.src).trim());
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
            styleMap.set(normProp, String(val));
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
        if (img.length > 0) img.attr('src', String(updates.src).trim());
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
        $newEl.root().children().first().attr('src', String(updates.src).trim());
      }
      if (position === 'inside') {
        target.append($newEl.html());
      } else if (position === 'before') {
        target.before($newEl.html());
      } else {
        target.after($newEl.html());
      }
    } else {
      throw new AppError(`Unsupported action: ${action}`, 400, 'INVALID_ACTION');
    }
  }

  const updatedHtml = $.html();
  return templatizeBlock(updatedHtml, block.name);
}
