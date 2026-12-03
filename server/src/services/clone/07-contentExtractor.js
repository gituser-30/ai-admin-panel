import * as cheerio from 'cheerio';
import { pathToSlug, urlToPagePath } from './urlUtils.js';

export function extractMenuFromHtml(navHtml, siteOrigin, pagePathSet) {
  const $ = cheerio.load(navHtml, null, false);
  const items = [];

  $('a[href]').each((_, el) => {
    const $a = $(el);
    const label = $a.text().replace(/\s+/g, ' ').trim();
    const href = $a.attr('href') || '';
    if (!label || !href || href.startsWith('#') || href.startsWith('javascript:')) return;

    let linkType = 'url';
    let url = href;
    try {
      const u = new URL(href, siteOrigin);
      if (u.origin === siteOrigin) {
        const p = urlToPagePath(u.toString());
        if (pagePathSet.has(p)) {
          linkType = 'page';
          url = p;
        }
      }
    } catch {
      // keep raw url
    }

    items.push({
      id: `menu-${items.length + 1}`,
      label,
      linkType,
      url,
      openInNewTab: $a.attr('target') === '_blank',
      children: []
    });
  });

  return items;
}

export function extractCollectionItemsFromHtml(blockHtml, fields) {
  const $ = cheerio.load(blockHtml, null, false);
  const items = [];

  // Find repeating children container
  let bestKids = [];
  $('*').each((_, el) => {
    const kids = $(el).children().toArray().filter((c) => !['script', 'style'].includes(c.tagName));
    if (kids.length >= 3 && kids.every((k) => k.tagName === kids[0].tagName)) {
      if (kids.length > bestKids.length) bestKids = kids;
    }
  });

  bestKids.forEach((kid, idx) => {
    const $k = $(kid);
    const title = $k.find('h1,h2,h3,h4,h5,strong').first().text().trim() || `Item ${idx + 1}`;
    const description = $k.find('p').first().text().trim() || '';
    const imgEl = $k.find('img').first();
    const linkEl = $k.find('a[href]').first();

    const data = {
      title,
      description,
      image: imgEl.length ? { url: imgEl.attr('src') || '', alt: imgEl.attr('alt') || '' } : null,
      link: linkEl.length ? { url: linkEl.attr('href') || '#', label: linkEl.text().trim() || 'Read more' } : null
    };

    items.push({
      slug: `${pathToSlug(title).slice(0, 40)}-${idx + 1}`,
      data,
      order: idx
    });
  });

  return items;
}
