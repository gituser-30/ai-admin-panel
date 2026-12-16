/**
 * Inline block scripts run while the HTML is parsed, before the deferred theme
 * scripts (jQuery, Bootstrap...) exist. A deferred data: script keeps document
 * order and global scope but runs after them. Scripts that use document.write,
 * modules, JSON data blocks and external scripts are left alone.
 */
export function deferInlineScripts($) {
  $('script').each((_, el) => {
    const $el = $(el);
    if ($el.attr('src') !== undefined) return;
    const type = ($el.attr('type') || '').toLowerCase();
    if (type && !/^(text|application)\/(x-)?(javascript|ecmascript)$/.test(type)) return;
    const code = $el.text();
    if (!code.trim() || /document\.write/.test(code)) return;
    const b64 = Buffer.from(code, 'utf8').toString('base64');
    $el.empty();
    $el.attr('src', `data:text/javascript;base64,${b64}`);
    $el.attr('defer', '');
  });
}
