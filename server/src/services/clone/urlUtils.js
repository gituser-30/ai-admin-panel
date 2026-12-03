export function normalizeUrl(rawUrl, baseUrl = null) {
  try {
    const u = baseUrl ? new URL(rawUrl, baseUrl) : new URL(rawUrl);
    if (!['http:', 'https:'].includes(u.protocol)) return null;
    u.hash = '';
    // Strip common tracking query params
    for (const param of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'fbclid', 'gclid']) {
      u.searchParams.delete(param);
    }
    if (u.pathname !== '/' && u.pathname.endsWith('/')) {
      u.pathname = u.pathname.slice(0, -1);
    }
    return u.toString();
  } catch {
    return null;
  }
}

export function isSameSite(urlA, urlB, includeSubdomains = false) {
  try {
    const a = new URL(urlA);
    const b = new URL(urlB);
    if (a.hostname === b.hostname) return true;
    if (includeSubdomains) {
      const rootB = b.hostname.replace(/^www\./, '');
      return a.hostname === rootB || a.hostname.endsWith(`.${rootB}`);
    }
    return false;
  } catch {
    return false;
  }
}

export function urlToPagePath(rawUrl) {
  try {
    const u = new URL(rawUrl);
    let p = u.pathname || '/';
    if (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1);
    return p || '/';
  } catch {
    return '/';
  }
}

export function pathToSlug(pagePath) {
  if (!pagePath || pagePath === '/') return 'home';
  return pagePath
    .replace(/^\/+|\/+$/g, '')
    .replace(/[^a-zA-Z0-9/_-]/g, '-')
    .replace(/\//g, '-')
    .toLowerCase();
}
