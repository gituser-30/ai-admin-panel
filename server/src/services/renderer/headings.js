import { elText, squash } from './text.js';

const TITLE_CLASS = '[class*="page-title"],[class*="entry-title"],[class*="hero-title"],[class*="banner-title"],[class*="pageTitle"]';

const inChrome = (u, el) => u.global || u.$(el).closest('nav,footer,.modal,.dropdown-menu').length > 0;
const norm = (s) => squash(s).toLowerCase().replace(/[^a-z0-9 ]/g, '');

function demote(u, el) {
  el.tagName = 'div';
  u.$(el).attr({ role: 'heading', 'aria-level': '2', 'data-aicms-tag': '1' });
}

function promote(u, el, fromLevel) {
  el.tagName = 'h1';
  if (fromLevel) u.$(el).attr('data-aicms-tag', String(fromLevel));
}

/**
 * Exactly one h1 per page without changing the look: spare h1s become
 * role=heading divs styled by the same rules (see aliasHeadingSelectors),
 * a missing h1 is taken from the best existing heading.
 * Returns the text of the page's h1.
 */
export function normalizeHeadings(units, { pageTitle = '', structural = true } = {}) {
  const all = units.flatMap((u) => u.$('h1').toArray().map((el) => ({ u, el })));
  let keep = all.find(({ u, el }) => !inChrome(u, el) && elText(u.$(el)));
  const content = units.filter((u) => !u.global);

  if (!keep) {
    const want = norm(pageTitle);
    let best = null;
    for (const u of content) {
      for (const el of u.$('h2,h3,h4,h5,h6').toArray()) {
        if (inChrome(u, el)) continue;
        const text = elText(u.$(el));
        if (!text || text.length > 200) continue;
        const level = Number(el.tagName[1]);
        const match = want && (norm(text) === want || want.includes(norm(text)) || norm(text).includes(want));
        const score = (match ? 100 : 0) - level * 5;
        if (!best || score > best.score) best = { u, el, level, score };
      }
    }
    if (!best) {
      for (const u of content) {
        const el = u.$(TITLE_CLASS).toArray().find((e) => !/^h[1-6]$/.test(e.tagName) && elText(u.$(e)) && !inChrome(u, e));
        if (el) {
          best = { u, el, level: 0 };
          break;
        }
      }
    }
    if (best) {
      promote(best.u, best.el, best.level);
      keep = { u: best.u, el: best.el };
    } else if (structural && pageTitle) {
      const target = content[0] || units[0];
      if (target) {
        target.$.root().prepend(`<h1 class="aicms-sr-only"></h1>`);
        const h = target.$('h1.aicms-sr-only').first();
        h.text(squash(pageTitle));
        keep = { u: target, el: h[0] };
      }
    }
  }

  for (const x of all) if (!keep || x.el !== keep.el) demote(x.u, x.el);
  return keep ? elText(keep.u.$(keep.el)) : '';
}
