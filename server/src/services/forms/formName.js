/** Name the page script sends for a form; also what ensureFormDefs registers. */
export function deriveFormName($form, pageTitle) {
  const explicit = ($form.attr('data-form-name') || '').trim();
  if (explicit) return explicit.slice(0, 120);
  const heading = $form.find('h1,h2,h3,h4').first().text().replace(/\s+/g, ' ').trim();
  if (heading) return heading.slice(0, 120);
  return (String(pageTitle || '').split('|')[0].trim() || 'Website Form').slice(0, 120);
}
