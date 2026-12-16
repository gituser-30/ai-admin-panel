import { esc } from './head.js';

/** Small standalone page (404, maintenance, missing file) that names the college. */
export function messagePage(site, { title, heading, message, basePath = '' }) {
  const name = site?.name || 'Our website';
  return `<!doctype html>
<html lang="${esc(site?.headMeta?.lang || 'en')}"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} | ${esc(name)}</title><meta name="robots" content="noindex,nofollow"><link rel="icon" href="data:,">
<style>body{margin:0;font-family:system-ui,-apple-system,sans-serif;background:#f8fafc;color:#1e293b;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px;text-align:center}main{max-width:560px}h1{font-size:28px;margin:0 0 12px}p{line-height:1.6;margin:0 0 12px}a{color:#991b1b;font-weight:600}</style>
</head><body><main><p style="font-weight:600;letter-spacing:.04em;text-transform:uppercase;font-size:13px">${esc(name)}</p>
<h1>${esc(heading)}</h1><p>${esc(message)}</p><p><a href="${basePath}/">Go to the ${esc(name)} home page</a></p></main></body></html>`;
}

export const notFoundPage = (site, basePath) =>
  messagePage(site, { title: 'Page not found', heading: 'Page not found', message: 'The page you are looking for does not exist or has moved.', basePath });
export const maintenancePage = (site, basePath) =>
  messagePage(site, { title: 'Back soon', heading: 'We will be back shortly', message: 'This website is undergoing brief maintenance. Please check back soon.', basePath });
export const missingFilePage = (site, basePath) =>
  messagePage(site, { title: 'Document not available', heading: 'Document not available', message: 'This document is not available on our website yet. Please contact the college office if you need a copy.', basePath });
