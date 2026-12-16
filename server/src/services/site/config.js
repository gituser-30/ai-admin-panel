import { env } from '../../config/env.js';

export const isProduction = () => env.NODE_ENV === 'production';

/** True when this site is the one served at "/". */
export function isRootSite(site) {
  return Boolean(env.SITE_DOMAIN) && site?.domain === env.SITE_DOMAIN;
}

/** Prefix of every internal URL: '' at root, /sites/<domain> in the old mode. */
export function legacyBase(site) {
  return `/sites/${site.domain}`;
}

/** Public origin + prefix used for canonical URLs of a site. */
export function canonicalBase(site) {
  return isRootSite(site) ? env.SITE_URL : `${env.PUBLIC_BASE_URL.replace(/\/+$/, '')}${legacyBase(site)}`;
}

export function absoluteUrl(site, urlOrPath) {
  if (!urlOrPath) return '';
  if (/^https?:\/\//i.test(urlOrPath)) return urlOrPath;
  if (urlOrPath.startsWith('//')) return '';
  const p = urlOrPath.startsWith('/') ? urlOrPath : `/${urlOrPath}`;
  const origin = isRootSite(site) ? env.SITE_URL : env.PUBLIC_BASE_URL.replace(/\/+$/, '');
  return `${origin}${p}`;
}

export function pageUrl(site, storedPath) {
  return `${canonicalBase(site)}${storedPath === '/' ? '/' : storedPath}`;
}
