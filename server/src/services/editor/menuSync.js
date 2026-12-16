import crypto from 'crypto';
import Handlebars from 'handlebars';
import * as cheerio from 'cheerio';
import { Block } from '../../models/Block.js';
import { Page } from '../../models/Page.js';
import { Menu } from '../../models/Menu.js';
import { templatizeBlock } from '../clone/06-templatizer.js';
import { invalidateSiteCache } from '../renderer/renderPage.js';
import { safeUrl } from '../security/sanitizeContent.js';

function makeId() {
  return crypto.randomBytes(5).toString('hex');
}

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function sanitizeUrl(raw) {
  const val = String(raw || '').trim();
  if (!val) return '#';
  const safe = safeUrl(val);
  if (safe === '#') return '#';
  return safe.replace(/^\/sites\/[^/]+/, '') || '/';
}

/**
 * Recursively parse a <ul> navigation list (supports both direct <a> children and <li><a><ul>...</ul></li>).
 */
function parseUlToMenuItems($, $ul) {
  const items = [];
  const children = $ul.children().toArray();

  for (const child of children) {
    const $child = $(child);
    const tag = (child.tagName || '').toLowerCase();

    if (tag === 'a') {
      const label = $child.text().trim() || ($child.find('i, svg').length ? 'Home' : '');
      const url = $child.attr('href') || '#';
      if (!label) continue;
      items.push({
        id: makeId(),
        label,
        url,
        newTab: $child.attr('target') === '_blank',
        isHomeIcon: Boolean($child.find('i.fa-house-chimney, i.fa-home').length && !$child.text().trim()),
        children: []
      });
    } else if (tag === 'li') {
      const $link = $child.children('a').first();
      const $subUl = $child.children('ul').first();
      const hasHomeIcon = Boolean($link.find('i.fa-house-chimney, i.fa-home').length && !$link.text().trim());
      const label = $link.text().trim() || (hasHomeIcon ? 'Home' : $child.clone().children('ul').remove().end().text().trim());
      const url = $link.attr('href') || '#';
      if (!label) continue;

      items.push({
        id: makeId(),
        label,
        url,
        newTab: $link.attr('target') === '_blank',
        isHomeIcon: hasHomeIcon,
        children: $subUl.length > 0 ? parseUlToMenuItems($, $subUl) : []
      });
    }
  }

  return items;
}

/**
 * Render nested menu items back into clean Bootstrap-compatible <ul> HTML.
 */
function renderMenuItemsHtml(items, { hasSeparator = false, level = 0 } = {}) {
  const parts = [];

  items.forEach((item, idx) => {
    const hasChildren = Array.isArray(item.children) && item.children.length > 0;
    const href = escapeHtml(sanitizeUrl(item.url));
    const targetAttr = item.newTab ? ' target="_blank" rel="noopener noreferrer"' : '';
    const labelHtml = item.isHomeIcon
      ? '<i style="font-size:12px;" class="fa-solid fa-house-chimney"></i>'
      : escapeHtml(item.label || 'Menu Item');

    if (level === 0) {
      if (idx > 0 && hasSeparator) {
        parts.push('<span class="seperator d-sm-block d-none text-white">|</span>');
      }
      if (hasChildren) {
        const subHtml = renderMenuItemsHtml(item.children, { level: 1 });
        parts.push(
          `<li class="nav-item dropdown">` +
            `<a class="nav-link dropdown-toggle" data-bs-toggle="dropdown" data-bs-auto-close="outside" href="${href}"${targetAttr}>${labelHtml}</a>` +
            `<ul class="dropdown-menu shadow">${subHtml}</ul>` +
          `</li>`
        );
      } else {
        parts.push(
          `<li class="nav-item">` +
            `<a class="nav-link" href="${href}"${targetAttr}>${labelHtml}</a>` +
          `</li>`
        );
      }
    } else if (hasChildren) {
      const subHtml = renderMenuItemsHtml(item.children, { level: level + 1 });
      parts.push(
        `<li class="dropend">` +
          `<a class="dropdown-item dropdown-toggle" data-bs-toggle="dropdown" data-bs-auto-close="outside" href="${href}"${targetAttr}>${labelHtml}</a>` +
          `<ul class="dropdown-menu shadow">${subHtml}</ul>` +
        `</li>`
      );
    } else {
      parts.push(`<a class="dropdown-item" href="${href}"${targetAttr}>${labelHtml}</a>`);
    }
  });

  return parts.join('\n');
}

function getTargetNavbarBlocks(blocks, menuName) {
  const withNavUl = blocks.filter((b) => {
    const t = b.template || '';
    return /<nav[\s>]/i.test(t) && /<ul[\s>]/i.test(t);
  });

  if (menuName === 'top-bar') {
    return withNavUl.filter((b) => /header-notification|top-bar/i.test(b.template || ''));
  }

  // Default 'main': prefer the main menu wrapper or largest nav block (excluding top utility bar)
  const mainOnes = withNavUl.filter(
    (b) => !/header-notification|breadcrumb/i.test(b.template || '')
  );
  return mainOnes.length > 0 ? mainOnes : withNavUl;
}

/**
 * Extract the live menu tree from the home page's main navbar block.
 */
export async function extractSiteMenusFromBlocks(siteId) {
  const homePage = await Page.findOne({ siteId, path: '/', deletedAt: null }).lean()
    || await Page.findOne({ siteId, deletedAt: null }).lean();
  if (!homePage?.blockIds?.length) return [];

  const navBlocks = await Block.find({
    _id: { $in: homePage.blockIds },
    type: 'navbar'
  }).lean();

  const mainTargets = getTargetNavbarBlocks(navBlocks, 'main');
  const topTargets = getTargetNavbarBlocks(navBlocks, 'top-bar');

  const extracted = [];

  for (const [menuName, candidates] of [['main', mainTargets], ['top-bar', topTargets]]) {
    if (!candidates.length) continue;
    // Pick the candidate with the largest template (most menu items)
    const best = [...candidates].sort((a, b) => (b.template?.length || 0) - (a.template?.length || 0))[0];
    const html = Handlebars.compile(best.template || '', { noEscape: true })(best.content || {});
    const $ = cheerio.load(html, { decodeEntities: false }, false);
    const $ul = $('nav ul.navbar-nav, nav ul').first();
    if ($ul.length === 0) continue;

    const items = parseUlToMenuItems($, $ul);
    if (items.length > 0) {
      extracted.push({ name: menuName, items });
    }
  }

  return extracted;
}

/**
 * Sync a Menu's nested items back into all matching navbar blocks across the site.
 */
export async function syncMenuToNavbarBlocks(siteId, menuName, items) {
  const allNavBlocks = await Block.find({ siteId, type: 'navbar' }).lean();
  const targets = getTargetNavbarBlocks(allNavBlocks, menuName);
  if (targets.length === 0) return 0;

  // Group by identical template to avoid redundant templatizeBlock calls
  const byTemplate = new Map();
  for (const b of targets) {
    const key = b.template || '';
    if (!byTemplate.has(key)) byTemplate.set(key, []);
    byTemplate.get(key).push(b);
  }

  let updatedCount = 0;

  for (const group of byTemplate.values()) {
    const sample = group[0];
    const html = Handlebars.compile(sample.template || '', { noEscape: true })(sample.content || {});
    const $ = cheerio.load(html, { decodeEntities: false }, false);
    const $ul = $('nav ul.navbar-nav, nav ul').first();
    if ($ul.length === 0) continue;

    const hasSeparator = $ul.children('.seperator, .separator').length > 0;
    const newInnerHtml = renderMenuItemsHtml(items, { hasSeparator, level: 0 });
    $ul.html(newInnerHtml);

    const updatedHtml = $.html();
    const { template, schema, content } = templatizeBlock(updatedHtml, sample.name || 'Top Navigation');

    const ids = group.map((g) => g._id);
    const res = await Block.updateMany(
      { _id: { $in: ids } },
      { $set: { template, schema, content }, $inc: { version: 1 } }
    );
    updatedCount += res.modifiedCount || ids.length;
  }

  invalidateSiteCache(siteId);
  return updatedCount;
}

/**
 * Ensure Menu documents exist and are populated from the site's navbar blocks if empty.
 */
export async function ensureSiteMenusPopulated(siteId) {
  let menus = await Menu.find({ siteId }).lean();
  const hasNonEmpty = menus.some((m) => Array.isArray(m.items) && m.items.length > 0);
  if (hasNonEmpty) return menus;

  const extracted = await extractSiteMenusFromBlocks(siteId);
  if (extracted.length === 0) return menus;

  for (const spec of extracted) {
    await Menu.findOneAndUpdate(
      { siteId, name: spec.name },
      { siteId, name: spec.name, items: spec.items },
      { upsert: true, new: true }
    );
  }

  return Menu.find({ siteId }).lean();
}
