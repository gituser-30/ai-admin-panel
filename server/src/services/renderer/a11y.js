import { elText, squash } from './text.js';

const BAD_LINK_TEXT = new Set([
  'click here', 'click this', 'here', 'this', 'go', 'start', 'right here', 'more', 'learn more',
  'read more', 'view more', 'view all', 'know more', 'details', 'more details', 'read more »', 'continue', 'link'
]);

const humanize = (s) => squash(decodeURIComponent(s).replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[-_+]+/g, ' ')).replace(/\b\w/g, (c) => c.toUpperCase());

function labelFromHref(href) {
  try {
    if (/^https?:\/\//i.test(href)) {
      const u = new URL(href);
      const last = u.pathname.split('/').filter(Boolean).pop();
      return last ? humanize(last) : u.hostname.replace(/^www\./, '');
    }
    const last = href.split(/[?#]/)[0].split('/').filter(Boolean).pop();
    return last ? humanize(last) : '';
  } catch {
    return '';
  }
}

function socialLabel(cls) {
  const map = [['home', 'Home'], ['house', 'Home'], ['facebook', 'Facebook'], ['instagram', 'Instagram'], ['linkedin', 'LinkedIn'], ['youtube', 'YouTube'], ['twitter', 'Twitter'], ['x-twitter', 'X'], ['whatsapp', 'WhatsApp']];
  return map.find(([k]) => cls.includes(k))?.[1] || '';
}

/** Nearest heading text around an element (own container, then one level up). */
export function nearbyHeading($, el) {
  let cur = $(el).parent();
  for (let i = 0; i < 3 && cur.length; i += 1, cur = cur.parent()) {
    const h = cur.find('h1,h2,h3,h4,h5,h6,figcaption,.card-title,.title').first();
    const t = h.length ? elText(h) : '';
    if (t && t.length <= 120) return t;
  }
  return '';
}

/**
 * Names for links, buttons, form controls; valid lists; descriptive link text.
 * `structural` additions (extra elements) are skipped in the editor overlay,
 * where child indexes must match the stored block.
 */
export function fixAccessibility($, { structural = true } = {}) {
  $('a').each((_, el) => {
    const $el = $(el);
    const href = ($el.attr('href') || '').trim();
    const text = elText($el);
    const hasName = text || $el.attr('aria-label') || $el.attr('aria-labelledby') || $el.find('img[alt]').toArray().some((i) => squash($(i).attr('alt')));
    if (!hasName) {
      const cls = ($el.find('i,svg,span').attr('class') || '').toLowerCase();
      const label = $el.attr('title') || socialLabel(cls) || labelFromHref(href) || 'Link';
      $el.attr('aria-label', label);
    }
    if (structural && text && BAD_LINK_TEXT.has(text.toLowerCase().replace(/[»›>→\s]+$/g, '').trim())) {
      const ctx = $el.attr('title') || nearbyHeading($, el);
      if (ctx) $el.append(`<span class="aicms-sr-only"> - ${ctx.replace(/[<>&]/g, ' ')}</span>`);
    }
  });

  $('button').each((_, el) => {
    const $el = $(el);
    if (elText($el) || $el.attr('aria-label') || $el.attr('aria-labelledby')) return;
    const cls = ($el.attr('class') || '').toLowerCase();
    $el.attr(
      'aria-label',
      $el.attr('title') ||
        (cls.includes('prev') ? 'Previous slide' : cls.includes('next') ? 'Next slide' : cls.includes('close') ? 'Close' : cls.includes('toggler') ? 'Toggle navigation' : cls.includes('search') ? 'Search' : 'Button')
    );
  });

  $('input, select, textarea').each((_, el) => {
    const $el = $(el);
    const type = ($el.attr('type') || '').toLowerCase();
    if (['hidden', 'submit', 'button', 'reset', 'image'].includes(type)) return;
    if ($el.attr('aria-label') || $el.attr('aria-labelledby') || $el.closest('label').length) return;
    const id = $el.attr('id');
    if (id && $(`label[for="${id.replace(/"/g, '')}"]`).length) return;
    const label = $el.attr('placeholder') || $el.attr('title') || $el.attr('name');
    if (label) $el.attr('aria-label', squash(label.replace(/[_-]+/g, ' ')));
  });

  $('[role="dialog"], [role="alertdialog"], .modal').each((_, el) => {
    const $el = $(el);
    if (!$el.attr('aria-label') && !$el.attr('aria-labelledby')) $el.attr('aria-label', 'Dialog');
  });

  $('iframe').each((_, el) => {
    const $el = $(el);
    if ($el.attr('title')) return;
    const src = $el.attr('src') || '';
    $el.attr('title', /youtube|youtu\.be/.test(src) ? 'YouTube video' : /google\.[a-z.]+\/maps|maps/.test(src) ? 'Map' : 'Embedded content');
  });

  if (structural) {
    // A stray <title> in the body would be read as a second page title.
    $('title').filter((_, el) => !$(el).closest('svg').length).remove();
    // ul/ol may only contain li: wrap strays in a transparent li.
    $('ul, ol').each((_, el) => {
      for (const child of $(el).children().toArray()) {
        if (!/^(li|script|template)$/i.test(child.tagName)) {
          $(child).wrap('<li style="display:contents;list-style:none"></li>');
        }
      }
    });
  }
}
