export const squash = (s) => String(s || '').replace(/\s+/g, ' ').trim();
export const elText = ($el) => squash($el.text());

/** Cut at a word end, adding an ellipsis when something was dropped. */
export function trimAtWord(text, max) {
  const t = squash(text);
  if (t.length <= max) return t;
  const cut = t.slice(0, max + 1);
  const i = cut.lastIndexOf(' ');
  const base = (i > max * 0.6 ? cut.slice(0, i) : t.slice(0, max)).replace(/[\s,;:.\-–|]+$/, '');
  return `${base}…`;
}
