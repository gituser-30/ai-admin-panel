/** Click-to-select / inline-edit script injected only in the admin editor preview. */
export const EDIT_OVERLAY_SCRIPT = `
<script>
(function() {
  if (window.__aicmsOverlayInit) return;
  window.__aicmsOverlayInit = true;
  var style = document.createElement('style');
  style.textContent = \`
    .aicms-blk-wrap { position: relative; outline: 2px solid transparent; transition: outline-color 0.15s; }
    .aicms-blk-wrap:hover { outline-color: rgba(59,130,246,0.35); }
    .aicms-blk-wrap.aicms-selected { outline: 2px solid rgba(37,99,235,0.45); }
    .aicms-el-hover { outline: 1.5px dashed #3b82f6 !important; outline-offset: 2px; cursor: pointer !important; }
    .aicms-el-selected { outline: 2px solid #2563eb !important; outline-offset: 2px; }
    [contenteditable="true"].aicms-inline-editing { outline: 2px solid #16a34a !important; background: rgba(220,252,231,0.25); }
  \`;
  document.head.appendChild(style);

  function getElementPath(blockEl, targetEl) {
    var path = [];
    var cur = targetEl;
    while (cur && cur !== blockEl) {
      var parent = cur.parentElement;
      if (!parent) break;
      var siblings = Array.prototype.slice.call(parent.children);
      var idx = siblings.indexOf(cur);
      if (idx === -1) break;
      path.unshift(idx);
      cur = parent;
    }
    return path;
  }

  function rgbToHex(rgb) {
    if (!rgb || rgb === 'transparent' || rgb === 'rgba(0, 0, 0, 0)') return '';
    var m = rgb.match(/^rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/);
    if (!m) return '';
    return '#' + [m[1], m[2], m[3]].map(function(x) {
      var h = parseInt(x, 10).toString(16);
      return h.length === 1 ? '0' + h : h;
    }).join('');
  }

  var lastHover = null;
  document.addEventListener('mouseover', function(e) {
    var blockEl = e.target.closest('[data-block-id]');
    if (!blockEl || e.target === blockEl) return;
    if (lastHover && lastHover !== e.target) lastHover.classList.remove('aicms-el-hover');
    e.target.classList.add('aicms-el-hover');
    lastHover = e.target;
  }, true);

  document.addEventListener('mouseout', function(e) {
    if (e.target && e.target.classList) e.target.classList.remove('aicms-el-hover');
  }, true);

  document.addEventListener('click', function(e) {
    if (e.target.isContentEditable) return;
    var isCloseBtn = e.target.closest('[data-dismiss="modal"], [data-bs-dismiss="modal"], .btn-close, .modal .close, [aria-label*="close" i]');
    if (isCloseBtn) return;
    var blockEl = e.target.closest('[data-block-id]');
    if (!blockEl) return;
    var link = e.target.closest('a');
    if (link) e.preventDefault();

    var target = e.target === blockEl ? blockEl.firstElementChild : e.target;
    if (!target) return;

    var blockId = blockEl.getAttribute('data-block-id');
    var elementPath = getElementPath(blockEl, target);
    document.querySelectorAll('.aicms-selected').forEach(function(el) { el.classList.remove('aicms-selected'); });
    document.querySelectorAll('.aicms-el-selected').forEach(function(el) { el.classList.remove('aicms-el-selected'); });
    blockEl.classList.add('aicms-selected');
    target.classList.add('aicms-el-selected');

    var cs = window.getComputedStyle(target);
    var tag = target.tagName.toLowerCase();
    var directText = '';
    for (var i = 0; i < target.childNodes.length; i++) {
      if (target.childNodes[i].nodeType === 3) directText += target.childNodes[i].nodeValue;
    }
    var textVal = target.children.length === 0 ? (target.textContent || '') : directText;
    var rawHref = tag === 'a' ? (target.getAttribute('href') || '') : '';
    if (rawHref.indexOf('/sites/') === 0) {
      rawHref = rawHref.replace(/^\\/sites\\/[^/]+/, '') || '/';
    }

    var parentChildren = target.parentElement ? Array.prototype.slice.call(target.parentElement.children) : [target];
    var indexInParent = Math.max(0, parentChildren.indexOf(target));

    var tableEl = target.closest('table');
    var trEl = target.closest('tr');
    var cellEl = target.closest('td, th');
    var tableInfo = null;
    if (tableEl) {
      var allRows = tableEl.querySelectorAll('tr');
      var refRow = trEl || allRows[0];
      var refCells = refRow ? refRow.querySelectorAll('td, th') : [];
      tableInfo = {
        rowCount: allRows.length,
        colCount: refCells.length,
        rowIndex: trEl ? Array.prototype.indexOf.call(allRows, trEl) : 0,
        colIndex: cellEl && refRow ? Array.prototype.indexOf.call(refCells, cellEl) : 0
      };
    }

    var slideEl = target.closest('.carousel-item, .swiper-slide, .slick-slide');
    var carouselRoot = target.closest('.carousel, .swiper, .slick-slider, [data-carousel], [style*="scroll-snap-type"]');
    if (!slideEl && carouselRoot) {
      var directSlide = target;
      while (directSlide && directSlide.parentElement && directSlide.parentElement !== carouselRoot) {
        directSlide = directSlide.parentElement;
      }
      if (directSlide && directSlide.parentElement === carouselRoot) slideEl = directSlide;
    }
    var carouselInfo = null;
    if (slideEl && slideEl.parentElement) {
      var slides = slideEl.parentElement.children;
      carouselInfo = {
        slideCount: slides.length,
        slideIndex: Array.prototype.indexOf.call(slides, slideEl)
      };
    }

    var formEl = target.closest('form');
    var formInfo = null;
    if (formEl) {
      var fieldWrap = target.closest('.form-group, .mb-3, .field, .form-field') || target;
      var ctrl = /^(input|select|textarea)$/i.test(tag) ? target : (fieldWrap.querySelector('input, select, textarea') || null);
      var lbl = tag === 'label' ? target : fieldWrap.querySelector('label');
      var opts = [];
      if (ctrl && ctrl.tagName.toLowerCase() === 'select') {
        opts = Array.prototype.map.call(ctrl.querySelectorAll('option'), function(o) { return (o.textContent || o.value || '').trim(); });
      }
      formInfo = {
        hasField: Boolean(ctrl),
        controlTag: ctrl ? ctrl.tagName.toLowerCase() : '',
        fieldType: ctrl ? (ctrl.getAttribute('type') || ctrl.tagName.toLowerCase()) : '',
        labelText: lbl ? (lbl.textContent || '').trim() : '',
        placeholder: ctrl ? (ctrl.getAttribute('placeholder') || '') : '',
        required: ctrl ? ctrl.hasAttribute('required') : false,
        options: opts
      };
    }

    var videoSrc = '';
    if (tag === 'iframe') videoSrc = target.getAttribute('src') || '';
    else if (tag === 'video') {
      var srcTag = target.querySelector('source');
      videoSrc = target.getAttribute('src') || (srcTag ? srcTag.getAttribute('src') || '' : '');
    }

    window.parent.postMessage({
      type: 'AICMS_SELECT_ELEMENT',
      blockId: blockId,
      elementPath: elementPath,
      info: {
        tagName: tag,
        text: textVal.trim(),
        hasChildren: target.children.length > 0,
        href: rawHref,
        src: tag === 'img' ? (target.getAttribute('src') || '') : '',
        alt: tag === 'img' ? (target.getAttribute('alt') || '') : '',
        videoSrc: videoSrc,
        inListItem: Boolean(target.closest('li')),
        insideTable: Boolean(tableEl),
        tableInfo: tableInfo,
        insideCarousel: Boolean(slideEl || carouselRoot),
        carouselInfo: carouselInfo,
        insideForm: Boolean(formEl),
        formInfo: formInfo,
        indexInParent: indexInParent,
        siblingCount: parentChildren.length,
        styles: {
          color: rgbToHex(cs.color),
          backgroundColor: rgbToHex(cs.backgroundColor),
          fontSize: cs.fontSize,
          textAlign: cs.textAlign,
          padding: target.style.padding || '',
          borderRadius: target.style.borderRadius || ''
        }
      }
    }, '*');
  }, true);

  document.addEventListener('dblclick', function(e) {
    var blockEl = e.target.closest('[data-block-id]');
    if (!blockEl || e.target === blockEl) return;
    var target = e.target;
    var tag = target.tagName.toLowerCase();
    if (!/^(h[1-6]|p|span|a|button|li|td|th|label|strong|em|div|summary)$/.test(tag)) return;
    if (target.children.length > 0 && tag === 'div') return;

    e.preventDefault();
    e.stopPropagation();
    var blockId = blockEl.getAttribute('data-block-id');
    var elementPath = getElementPath(blockEl, target);
    var origText = target.textContent;
    target.setAttribute('contenteditable', 'true');
    target.classList.add('aicms-inline-editing');
    target.focus();

    function finish(save) {
      target.removeAttribute('contenteditable');
      target.classList.remove('aicms-inline-editing');
      target.removeEventListener('blur', onBlur);
      target.removeEventListener('keydown', onKey);
      if (save && target.textContent !== origText) {
        window.parent.postMessage({
          type: 'AICMS_INLINE_TEXT',
          blockId: blockId,
          elementPath: elementPath,
          text: target.textContent
        }, '*');
      } else if (!save) {
        target.textContent = origText;
      }
    }
    function onBlur() { finish(true); }
    function onKey(ev) {
      if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); finish(true); }
      if (ev.key === 'Escape') { ev.preventDefault(); finish(false); }
    }
    target.addEventListener('blur', onBlur);
    target.addEventListener('keydown', onKey);
  }, true);
})();
</script>
`;
