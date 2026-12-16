import { AppError } from '../../middleware/error.js';

const bad = (msg) => new AppError(msg, 400, 'VALIDATION_ERROR');

export function validateDomain(raw) {
  const d = String(raw ?? '').toLowerCase().trim();
  if (!/^[a-z0-9]([a-z0-9.-]{0,118}[a-z0-9])?$/.test(d)) throw bad('Domain may contain only letters, digits, dots and hyphens');
  return d;
}

// Same patterns as models/Site.js, so a bad value gives a clear 400 instead of a save error
export function validateAnalyticsId(raw) {
  const v = String(raw ?? '').trim();
  if (!/^(|G-[A-Z0-9]{4,}|UA-\d+-\d+|AW-\d+)$/.test(v)) throw bad('Google Analytics ID should look like G-XXXXXXXXXX');
  return v;
}

export function validateGtmId(raw) {
  const v = String(raw ?? '').trim();
  if (!/^(|GTM-[A-Z0-9]{4,10})$/.test(v)) throw bad('Google Tag Manager ID should look like GTM-XXXXXXX');
  return v;
}

export function validateSiteVerification(raw) {
  const v = String(raw ?? '').trim();
  if (!/^[A-Za-z0-9_-]{0,200}$/.test(v)) throw bad('Paste only the code from Google Search Console');
  return v;
}

const ADDRESS_KEYS = ['streetAddress', 'addressLocality', 'addressRegion', 'postalCode', 'addressCountry'];

/** College details that are published to Google as structured data. Unknown keys are dropped. */
export function validateOrganization(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw bad('organization must be an object');
  const out = {};
  for (const k of ['legalName', 'alternateName', 'telephone', 'email', 'foundingDate', 'description']) {
    if (raw[k] !== undefined) out[k] = cleanPlain(raw[k], 500).trim();
  }
  if (out.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out.email)) throw bad('Enter a valid email address');
  for (const k of ['logo', 'image']) {
    if (raw[k] === undefined) continue;
    const v = String(raw[k] ?? '').trim();
    if (v && !/^(https?:\/\/|\/(?!\/))[^\s"'<>]+$/i.test(v)) throw bad('The logo must be a picture address on this website');
    out[k] = v;
  }
  if (raw.sameAs !== undefined) {
    if (!Array.isArray(raw.sameAs)) throw bad('Social links must be a list');
    out.sameAs = raw.sameAs.slice(0, 20).map((l) => String(l ?? '').trim()).filter(Boolean);
    if (out.sameAs.some((l) => !/^https?:\/\/[^\s"'<>]+$/i.test(l))) throw bad('Social links must start with https://');
  }
  if (typeof raw.address === 'string') out.address = cleanPlain(raw.address, 500).trim();
  else if (raw.address && typeof raw.address === 'object') {
    out.address = {};
    for (const k of ADDRESS_KEYS) if (raw.address[k]) out.address[k] = cleanPlain(raw.address[k], 300).trim();
  }
  return out;
}

export function cleanPlain(raw, max = 500) {
  return String(raw ?? '').replace(/[<>]/g, '').slice(0, max);
}

const CSS_VALUE = /^[#\w\s.,%()+\-/'"]{1,100}$/;

function cssValueOk(v) {
  return typeof v === 'string' && CSS_VALUE.test(v) && !/url\s*\(|expression|@import|javascript|\/\*/i.test(v);
}

export function validateCssVariables(vars) {
  if (!vars || typeof vars !== 'object' || Array.isArray(vars)) throw bad('cssVariables must be an object');
  const out = {};
  for (const [k, v] of Object.entries(vars)) {
    if (!/^--[a-z0-9_-]{1,60}$/i.test(k)) throw bad(`Invalid CSS variable name: ${cleanPlain(k, 40)}`);
    if (!cssValueOk(String(v))) throw bad(`Invalid value for ${k}`);
    out[k] = String(v);
  }
  return out;
}

const COLOR = /^(#[0-9a-fA-F]{3,8}|rgba?\([\d\s.,%]+\)|[a-zA-Z]{3,20})$/;

export function validateDesign(design) {
  if (!design || typeof design !== 'object' || Array.isArray(design)) throw bad('design must be an object');
  const out = {};
  for (const [k, v] of Object.entries(design)) {
    const s = String(v ?? '');
    if (s === '') { out[k] = ''; continue; }
    if (['backgroundColor', 'textColor', 'accentColor', 'linkColor'].includes(k)) {
      if (!COLOR.test(s)) throw bad(`Invalid colour for ${k}`);
    } else if (k === 'fontFamily') {
      if (!/^[A-Za-z0-9 _-]{1,60}$/.test(s)) throw bad('Invalid font name');
    } else if (k === 'buttonRadius') {
      if (!/^\d{1,3}(\.\d+)?(px|rem|em|%)$/.test(s)) throw bad('Invalid button radius');
    } else {
      continue; // unknown design keys are dropped
    }
    out[k] = s;
  }
  return out;
}
