/* Interactive behaviour for rendered pages. Config comes from window.__AICMS
   ({ siteId, pageId, basePath, sourceBareHost }). Loaded deferred; served as a static, cached file. */
(function () {
  var cfg = window.__AICMS || {};
  var siteId = cfg.siteId;
  var pageId = cfg.pageId;
  var basePath = cfg.basePath || '';
  var sourceBareHost = cfg.sourceBareHost || '';
  var fileExtRe = /\.(pdf|docx?|xlsx?|pptx?|zip|rar|csv|mp4|mp3)$/i;

  // ---- Links injected later by widgets: only needed when pages live under /sites/<domain> ----
  if (basePath) {
    var rewriteDynamicHref = function (raw) {
      if (!raw) return raw;
      var t = raw.trim();
      if (!t || t[0] === '#' || /^(mailto:|tel:|javascript:|data:)/i.test(t)) return raw;
      if (t.indexOf('/sites/') === 0 || t.indexOf('/assets/') === 0 || t.indexOf('/api/') === 0) return raw;
      if (/^https?:\/\//i.test(t)) {
        try {
          var u = new URL(t);
          var host = u.hostname.toLowerCase().replace(/^www\./, '');
          if (sourceBareHost && host === sourceBareHost && !fileExtRe.test(u.pathname)) {
            var p = u.pathname.length > 1 && u.pathname.slice(-1) === '/' ? u.pathname.slice(0, -1) : u.pathname;
            return basePath + p + u.search + u.hash;
          }
        } catch (_e) {}
        return raw;
      }
      if (t[0] === '/') return fileExtRe.test(t.split(/[?#]/)[0]) ? raw : basePath + t;
      return raw;
    };
    var fixAnchor = function (a) {
      var orig = a.getAttribute('href');
      var next = rewriteDynamicHref(orig);
      if (next && next !== orig) {
        a.setAttribute('href', next);
        if (a.getAttribute('target') === '_blank') a.removeAttribute('target');
      }
    };
    if (window.MutationObserver && document.body) {
      new MutationObserver(function (muts) {
        for (var i = 0; i < muts.length; i++) {
          var added = muts[i].addedNodes;
          for (var j = 0; j < added.length; j++) {
            var n = added[j];
            if (n.nodeType !== 1) continue;
            if (n.tagName === 'A') fixAnchor(n);
            else if (n.querySelectorAll) n.querySelectorAll('a[href]').forEach(fixAnchor);
          }
        }
      }).observe(document.body, { childList: true, subtree: true });
    }
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[href]');
      if (a) fixAnchor(a);
    }, true);
  }

  // ---- Dropdown fallback when Bootstrap JS is absent ----
  document.addEventListener('click', function (e) {
    var toggle = e.target.closest('.dropdown-toggle, [data-bs-toggle="dropdown"]');
    if (!toggle) {
      if (!e.target.closest('.dropdown-menu')) {
        document.querySelectorAll('.dropdown-menu.show').forEach(function (m) {
          m.classList.remove('show');
          if (m.parentElement) m.parentElement.classList.remove('show');
        });
      }
      return;
    }
    if (window.bootstrap && window.bootstrap.Dropdown) return;
    e.preventDefault();
    var parent = toggle.closest('.dropdown, .nav-item');
    var menu = parent ? parent.querySelector('.dropdown-menu') : null;
    if (!menu) return;
    var isOpen = menu.classList.contains('show');
    document.querySelectorAll('.dropdown-menu.show').forEach(function (m) {
      m.classList.remove('show');
      if (m.parentElement) m.parentElement.classList.remove('show');
    });
    if (!isOpen) {
      menu.classList.add('show');
      if (parent) parent.classList.add('show');
    }
  });

  // ---- Gallery filter buttons ----
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-filter]');
    if (!btn) return;
    var val = btn.getAttribute('data-filter');
    if (!val) return;
    e.preventDefault();
    document.querySelectorAll('[data-filter]').forEach(function (b) { b.classList.remove('active'); });
    btn.classList.add('active');
    document.querySelectorAll('.filtr-item').forEach(function (item) {
      var cats = (item.getAttribute('data-category') || '').split(',').map(function (s) { return s.trim(); });
      item.style.display = val === 'all' || cats.indexOf(val) !== -1 ? '' : 'none';
    });
  });

  // ---- Modal close fallback ----
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-dismiss="modal"], [data-bs-dismiss="modal"], .btn-close, .close, [aria-label*="close" i], button, a, span');
    if (!btn) return;
    var modal = btn.closest('.modal, [role="dialog"], [aria-modal="true"], .popup, .fancybox-container');
    if (!modal) {
      var cur = btn.parentElement;
      while (cur && cur !== document.body) {
        var cs = window.getComputedStyle(cur);
        if (cs.position === 'fixed' && parseInt(cs.zIndex || '0', 10) >= 50) { modal = cur; break; }
        cur = cur.parentElement;
      }
    }
    if (!modal) return;
    var txt = (btn.textContent || '').trim();
    var cls = typeof btn.className === 'string' ? btn.className.toLowerCase() : '';
    var svgClose = btn.matches('button, a') && txt === '' && btn.querySelector('svg') &&
      (cls.indexOf('close') !== -1 || (btn.getAttribute('title') || '').toLowerCase().indexOf('close') !== -1 || modal.querySelector('button, a') === btn);
    var isClose = btn.matches('[data-dismiss="modal"], [data-bs-dismiss="modal"], .btn-close, .close, [aria-label*="close" i]') ||
      svgClose || txt === '×' || txt === '✕' || txt === '✖' || txt === 'X' || txt.toLowerCase() === 'close';
    if (!isClose) return;
    e.preventDefault();
    modal.classList.remove('show', 'in', 'open', 'active');
    modal.style.display = 'none';
    modal.setAttribute('aria-hidden', 'true');
    document.querySelectorAll('.modal-backdrop').forEach(function (b) { b.remove(); });
    document.body.classList.remove('modal-open');
    document.body.style.overflow = '';
  });

  // ---- Program search / autocomplete (#search-input + #suggestions) ----
  var searchInput = document.getElementById('search-input');
  var suggestionsEl = document.getElementById('suggestions');
  if (searchInput) {
    var lastResults = [];
    var debounce = null;
    var parentForm = searchInput.closest('form');
    var render = function (results, hadQuery) {
      lastResults = results || [];
      if (!suggestionsEl) return;
      suggestionsEl.innerHTML = '';
      if (!lastResults.length) {
        if (hadQuery) {
          suggestionsEl.style.display = 'block';
          suggestionsEl.style.zIndex = '1050';
          var li0 = document.createElement('li');
          li0.className = 'list-group-item text-muted';
          li0.textContent = 'No matching programs found';
          suggestionsEl.appendChild(li0);
        } else suggestionsEl.style.display = 'none';
        return;
      }
      suggestionsEl.style.display = 'block';
      suggestionsEl.style.zIndex = '1050';
      suggestionsEl.style.maxHeight = '320px';
      suggestionsEl.style.overflowY = 'auto';
      lastResults.forEach(function (item) {
        var li = document.createElement('li');
        li.className = 'list-group-item list-group-item-action';
        var a = document.createElement('a');
        a.href = basePath + item.url;
        a.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:8px;text-decoration:none;color:inherit';
        var t = document.createElement('span');
        t.textContent = item.title;
        t.style.fontWeight = '600';
        a.appendChild(t);
        if (item.subtitle) {
          var s = document.createElement('span');
          s.textContent = item.subtitle;
          s.style.cssText = 'font-size:11px;opacity:.75;white-space:nowrap';
          a.appendChild(s);
        }
        li.appendChild(a);
        suggestionsEl.appendChild(li);
      });
    };
    var runSearch = function (q) {
      var trimmed = (q || '').trim();
      return fetch('/api/public/search?siteId=' + encodeURIComponent(siteId) + '&q=' + encodeURIComponent(trimmed))
        .then(function (r) { return r.json(); })
        .then(function (d) { render(d.results || [], Boolean(trimmed)); return d.results || []; })
        .catch(function () { return []; });
    };
    searchInput.addEventListener('focus', function () { runSearch(searchInput.value); });
    searchInput.addEventListener('input', function () {
      clearTimeout(debounce);
      var q = searchInput.value;
      debounce = setTimeout(function () { runSearch(q); }, 250);
    });
    if (parentForm) {
      parentForm.addEventListener('submit', function (e) {
        e.preventDefault();
        e.stopPropagation();
        Promise.resolve(lastResults.length ? lastResults : runSearch(searchInput.value)).then(function (results) {
          if (results.length > 0) window.location.href = basePath + results[0].url;
        });
      }, true);
    }
    document.addEventListener('click', function (e) {
      if (suggestionsEl && !e.target.closest('#search-input') && !e.target.closest('#suggestions')) suggestionsEl.style.display = 'none';
    });
  }

  // ---- Persisted like buttons ----
  var likeButtons = document.querySelectorAll('.like-btn');
  if (likeButtons.length > 0) {
    fetch('/api/public/pages/' + encodeURIComponent(pageId) + '/likes')
      .then(function (r) { return r.json(); })
      .then(function (data) {
        var counts = (data && data.likesById) || {};
        likeButtons.forEach(function (btn) {
          var key = btn.getAttribute('data-id') || 'default';
          var countEl = btn.querySelector('.like-count');
          if (counts[key] !== undefined && countEl) countEl.textContent = String(counts[key]);
          if (localStorage.getItem('aicms_liked_' + pageId + '_' + key) === '1') btn.classList.add('liked');
        });
      })
      .catch(function () {});
    document.addEventListener('click', function (e) {
      var btn = e.target.closest('.like-btn');
      if (!btn) return;
      e.preventDefault();
      var key = btn.getAttribute('data-id') || 'default';
      var storageKey = 'aicms_liked_' + pageId + '_' + key;
      var countEl = btn.querySelector('.like-count');
      var current = parseInt((countEl && countEl.textContent) || '0', 10) || 0;
      var action = localStorage.getItem(storageKey) === '1' ? 'unlike' : 'like';
      if (countEl) countEl.textContent = String(action === 'unlike' ? Math.max(0, current - 1) : current + 1);
      if (action === 'like') { btn.classList.add('liked'); localStorage.setItem(storageKey, '1'); }
      else { btn.classList.remove('liked'); localStorage.removeItem(storageKey); }
      fetch('/api/public/pages/' + encodeURIComponent(pageId) + '/like', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ itemId: key, action: action })
      })
        .then(function (r) { return r.json(); })
        .then(function (res) { if (res && typeof res.likes === 'number' && countEl) countEl.textContent = String(res.likes); })
        .catch(function () {});
    });
  }

  // ---- Page forms (Contact, Inquiry, Feedback...) ----
  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form || form.tagName !== 'FORM') return;
    if (form.querySelector('#search-input') || form.closest('#aicms-chatbot-panel') || form.hasAttribute('data-no-aicms')) return;
    e.preventDefault();
    e.stopPropagation();

    var data = {};
    new FormData(form).forEach(function (val, key) {
      if (key === '_token' || key === 'csrf_token' || key === '_hp_field') return;
      if (typeof File !== 'undefined' && val instanceof File) { if (val.name) data[key] = val.name; }
      else data[key] = String(val);
    });
    form.querySelectorAll('input, textarea, select').forEach(function (el, idx) {
      var type = (el.getAttribute('type') || '').toLowerCase();
      if (type === 'submit' || type === 'button' || type === 'hidden' || el.name) return;
      if (type === 'checkbox' && !el.checked) return;
      var key = el.id || el.getAttribute('placeholder') || 'field_' + (idx + 1);
      if (el.value) data[key] = el.value;
    });

    var submitBtn = form.querySelector('button[type="submit"], input[type="submit"]');
    var origText = submitBtn ? (submitBtn.tagName === 'INPUT' ? submitBtn.value : submitBtn.textContent) : '';
    var setBtn = function (text, disabled) {
      if (!submitBtn) return;
      submitBtn.disabled = disabled;
      if (submitBtn.tagName === 'INPUT') submitBtn.value = text; else submitBtn.textContent = text;
    };
    setBtn('Sending...', true);

    var box = form.querySelector('.aicms-form-status');
    if (!box) {
      box = document.createElement('div');
      box.className = 'aicms-form-status';
      box.setAttribute('role', 'status');
      box.style.cssText = 'margin-top:12px;padding:10px 14px;border-radius:8px;font-size:14px;font-weight:600';
      form.appendChild(box);
    }
    var show = function (ok, msg) {
      box.style.backgroundColor = ok ? '#ecfdf5' : '#fef2f2';
      box.style.color = ok ? '#065f46' : '#991b1b';
      box.style.border = '1px solid ' + (ok ? '#a7f3d0' : '#fecaca');
      box.textContent = msg;
    };

    var idMatch = (form.getAttribute('action') || '').match(/\/forms\/([a-f0-9]{24})\/submit/i);
    var heading = form.querySelector('h1, h2, h3, h4');
    var formName = form.getAttribute('data-form-name') || (heading ? heading.textContent.trim() : '') || document.title.split('|')[0].trim() || 'Website Form';
    var pagePath = window.location.pathname.replace(/^\/sites\/[^/]+/, '') || '/';

    fetch('/api/public/sites/' + encodeURIComponent(siteId) + '/forms/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ formId: idMatch ? idMatch[1] : undefined, formName: formName, pagePath: pagePath, data: data })
    })
      .then(function (resp) {
        return resp.json().catch(function () { return {}; }).then(function (json) {
          if (!resp.ok) throw new Error((json.error && json.error.message) || json.message || 'Could not submit form');
          show(true, json.message || 'Thank you! Your message has been sent.');
          form.reset();
        });
      })
      .catch(function (err) { show(false, err.message || 'Submission failed. Please try again.'); })
      .then(function () { setBtn(origText, false); });
  }, true);
})();
