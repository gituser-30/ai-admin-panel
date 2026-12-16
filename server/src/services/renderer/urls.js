const FILE_EXT_RE = /\.(pdf|docx?|xlsx?|pptx?|zip|rar|csv|mp4|mp3)$/i;

export function sourceHosts(site) {
  try {
    const u = new URL(site.sourceUrl);
    return { bare: u.hostname.toLowerCase().replace(/^www\./, ''), origin: u.origin };
  } catch {
    const d = (site.domain || '').toLowerCase();
    return { bare: d.replace(/^www\./, ''), origin: d ? `https://${d}` : '' };
  }
}

const trimSlash = (p) => (p.length > 1 && p.endsWith('/') ? p.slice(0, -1) : p);

/** Links to a path that redirects point straight at the final target. */
function followRedirects(redirects, p) {
  let path = p;
  for (let i = 0; i < 3 && redirects.has(path); i += 1) path = redirects.get(path).toPath || path;
  return path;
}

/**
 * Points internal links at basePath ('' at root, /sites/<domain> in the old mode).
 * In the old mode downloads still point at the source site; at the root they are
 * served from our own storage.
 */
export function rewriteInternalLinks($, site, basePath, redirects = new Map()) {
  const { bare, origin } = sourceHosts(site);
  const legacy = `/sites/${site.domain}`;
  const keepDownloadsOnSource = basePath !== '';
  const finalPath = (p) => {
    const to = followRedirects(redirects, p);
    return /^https?:\/\//i.test(to) ? to : `${basePath}${trimSlash(to.startsWith('/') ? to : `/${to}`)}`;
  };

  $('a[href]').each((_, el) => {
    const $el = $(el);
    const raw = ($el.attr('href') || '').trim();
    if (!raw || /^(#|mailto:|tel:|javascript:|data:|\/\/)/i.test(raw)) return;

    if (/^https?:\/\//i.test(raw)) {
      let u;
      try {
        u = new URL(raw);
      } catch {
        return;
      }
      if (!bare || u.hostname.toLowerCase().replace(/^www\./, '') !== bare) return;
      if (FILE_EXT_RE.test(u.pathname) && keepDownloadsOnSource) return;
      $el.attr('href', `${finalPath(trimSlash(u.pathname))}${u.search}${u.hash}`);
      return;
    }

    if (raw.startsWith('/')) {
      if (raw.startsWith('/assets/') || raw.startsWith('/api/')) return;
      if (raw.startsWith('/sites/')) {
        const sub = raw.replace(/^\/sites\/[^/]+/, '');
        const subPath = sub.split(/[?#]/)[0];
        if (basePath === '' && raw.startsWith(`${legacy}/`) || raw === legacy) {
          $el.attr('href', trimSlash(sub.split(/(?=[?#])/)[0] || '/') + (sub.slice(subPath.length)) || '/');
        } else if (FILE_EXT_RE.test(subPath) && origin) {
          $el.attr('href', `${origin}${sub}`);
        }
        return;
      }
      const [pathPart, rest = ''] = raw.split(/(?=[?#])/);
      if (FILE_EXT_RE.test(pathPart) && keepDownloadsOnSource && origin) {
        $el.attr('href', `${origin}${pathPart}${rest}`);
        return;
      }
      $el.attr('href', `${finalPath(trimSlash(pathPart))}${rest}` || '/');
      return;
    }

    if (!raw.includes(':')) {
      const rel = raw.replace(/^\.\//, '');
      if (FILE_EXT_RE.test(rel.split(/[?#]/)[0]) && keepDownloadsOnSource && origin) {
        $el.attr('href', `${origin}/${rel}`);
        return;
      }
      $el.attr('href', `${finalPath(trimSlash(`/${rel.split(/[?#]/)[0]}`))}${rel.slice(rel.split(/[?#]/)[0].length)}`);
    }
  });

  $('a[target="_blank"]').each((_, el) => {
    const rel = new Set(($(el).attr('rel') || '').split(/\s+/).filter(Boolean));
    rel.add('noopener');
    $(el).attr('rel', [...rel].join(' '));
  });
}
