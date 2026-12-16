#!/usr/bin/env node
// Applies the site name, analytics ids, Search Console verification and organisation facts to the Site document.
// Written with the raw collection so it works whether or not models/Site.js knows the keys yet.
// Organisation facts are read ONLY from the site's own pages (header, footer, contact-us, about-college);
// anything that cannot be found is left out. Each value's origin is listed in settings.organizationSources.
// Flags: --dry-run  --live-home=<file>  --keep-gtm-script  --allow-remote
import fs from 'fs/promises';
import path from 'path';
import { parseArgs, connect, getSite, walkStrings, TMP_DIR } from './lib.js';

const flags = parseArgs();
const dryRun = !!flags['dry-run'];

export const ANALYTICS_ID = 'G-L9VLQNK5MV';
export const GTM_ID = 'GTM-TR2FCMC7';

const squash = (s) => String(s || '').replace(/\s+/g, ' ').trim();

export function titleCaseName(upper) {
  return squash(upper).split(' ').map((w) => {
    if (w.includes('.') || w === '&') return w.toUpperCase();
    if (/^of$/i.test(w)) return 'of';
    const m = w.match(/^(\(?)(.*?)(\)?)$/);
    return m[1] + m[2].charAt(0).toUpperCase() + m[2].slice(1).toLowerCase() + m[3];
  }).join(' ');
}

export function findName(strings) {
  for (const s of strings) {
    const t = squash(s);
    const m = t.match(/SHETH N\.K\.T\.T\.? COLLEGE OF COMMERCE & SHETH J\.T\.T\.? COLLEGE OF ARTS \(AUTONOMOUS\)/i);
    if (m) return titleCaseName(m[0].replace(/N\.K\.T\.T(?!\.)/i, 'N.K.T.T.').replace(/J\.T\.T(?!\.)/i, 'J.T.T.'));
  }
  return '';
}

export function findAddress(strings) {
  for (const s of strings) {
    const t = squash(s);
    if (/^Ganpat Jairam Kharkar Alley Marg,.*400601$/i.test(t)) return t;
  }
  return '';
}

export function findEmail(strings) {
  for (const s of strings) {
    const m = squash(s).match(/^(?:mailto:\s*)?([A-Za-z0-9._-]+@nktt\.edu\.in)\b/i);
    if (m && /^admin@/i.test(m[1])) return m[1].toLowerCase();
  }
  return '';
}

export function findPhone(strings) {
  for (const s of strings) {
    const m = squash(s).match(/^DEGREE COLLEGE \((0\d{2})-?(\d{8})\)$/i);
    if (m) return `+91-${m[1].slice(1)}-${m[2]}`;
  }
  return '';
}

export function findFounding(strings) {
  const months = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  for (const s of strings) {
    const m = squash(s.replace(/<[^>]+>/g, ' ')).match(/established in ([A-Za-z]+) (\d{4})/i);
    if (m) {
      const mi = months.indexOf(m[1].toLowerCase());
      return mi >= 0 ? `${m[2]}-${String(mi + 1).padStart(2, '0')}` : m[2];
    }
  }
  return '';
}

export function findSameAs(strings) {
  const out = new Set();
  for (const s of strings) {
    const t = s.trim();
    if (!/^https?:\/\//i.test(t)) continue;
    let u;
    try { u = new URL(t); } catch { continue; }
    const h = u.hostname.replace(/^www\./, '');
    if (h === 'facebook.com' && u.pathname === '/profile.php' && u.searchParams.get('id')) out.add(`https://www.facebook.com/profile.php?id=${u.searchParams.get('id')}`);
    else if (/^(youtube\.com|linkedin\.com|twitter\.com|x\.com)$/.test(h) && u.pathname.length > 1) out.add(`${u.origin}${u.pathname}`);
    else if (h === 'instagram.com' && !/^\/(invites|p|reel)\b/.test(u.pathname) && u.pathname.length > 1) out.add(`${u.origin}${u.pathname}`);
  }
  return [...out].sort();
}

async function pageStrings(db, siteId, pagePath) {
  const page = await db.collection('pages').findOne({ siteId, path: pagePath, deletedAt: null });
  if (!page) return [];
  const blocks = await db.collection('blocks').find({ _id: { $in: page.blockIds || [] } }).toArray();
  return [...walkStrings(blocks.map((b) => b.content))];
}

async function main() {
  const { client, db } = await connect(flags);
  try {
    const site = await getSite(db);
    const header = site.globalBlocks?.header ? await db.collection('blocks').findOne({ _id: site.globalBlocks.header }) : null;
    const headerS = header ? [...walkStrings(header.content)] : [];
    const contactS = await pageStrings(db, site._id, '/contact-us');
    const aboutS = await pageStrings(db, site._id, '/about-college');
    const homeS = await pageStrings(db, site._id, '/');
    const aboutBlocks = await db.collection('blocks').find({ _id: { $in: (await db.collection('pages').findOne({ siteId: site._id, path: '/about-college', deletedAt: null }))?.blockIds || [] } }).toArray();
    const aboutHtml = aboutBlocks.flatMap((b) => [b.template || '', ...walkStrings(b.content)]);

    const name = findName([...headerS, ...contactS, ...homeS]);
    const org = {};
    const src = {};
    const put = (k, v, from) => { if (v && (!Array.isArray(v) || v.length)) { org[k] = v; src[k] = from; } };
    put('legalName', name, "header block (global navbar) text: college name line 'SHETH N.K.T.T COLLEGE OF COMMERCE & SHETH J.T.T COLLEGE OF ARTS (AUTONOMOUS)'");
    put('telephone', findPhone(contactS), "/contact-us form block: 'DEGREE COLLEGE (022-25431119)' (jr. college lines were left out)");
    put('email', findEmail(contactS), "/contact-us form block: 'Admin@nktt.edu.in (Office)'");
    put('address', findAddress(contactS), '/contact-us form block address line');
    put('sameAs', findSameAs([...contactS, ...headerS, ...homeS]), 'social links in /contact-us, header and home blocks (the Instagram invite link is not a profile and was left out)');
    const cpage = await db.collection('pages').findOne({ siteId: site._id, path: '/contact-us', deletedAt: null });
    const cblocks = await db.collection('blocks').find({ _id: { $in: cpage?.blockIds || [] } }).toArray();
    const logoImg = [header, ...cblocks].filter(Boolean).flatMap((b) => Object.values(b.content || {})).find((v) => v && typeof v === 'object' && v.url && /logo/i.test(v.alt || '') && /^\/assets\//.test(v.url));
    put('logo', logoImg?.url || '', "header block image_1 (alt 'NKTT Logo'), site-relative URL");
    // foundingDate is left out on purpose: /about-college gives August 1990 for only one of the two colleges.

    // Search Console token: the cloned head tags first, then the saved live home page
    let verification = '';
    const tagRe = /name=["']google-site-verification["']\s+content=["']([^"']+)["']/i;
    for (const t of site.headMeta?.preservedHeadTags || []) { const m = t.match(tagRe); if (m) { verification = m[1]; break; } }
    if (!verification) {
      const f = typeof flags['live-home'] === 'string' ? flags['live-home'] : path.join(TMP_DIR, 'live-home.html');
      try { const m = (await fs.readFile(f, 'utf8')).match(tagRe); if (m) verification = m[1]; } catch { /* none */ }
    }

    const set = {
      'settings.analyticsId': ANALYTICS_ID,
      'settings.gtmId': GTM_ID,
      'settings.organization': org,
      'settings.organizationSources': src
    };
    if (verification) set['settings.googleSiteVerification'] = verification;
    if (name) set.name = name;

    // The clone captured Google's tags as third-party scripts; with gtmId/analyticsId set the page emits them itself.
    let disabledScripts = 0;
    const scripts = (site.settings?.thirdPartyScripts || []).map((s) => {
      if (!flags['keep-gtm-script'] && /googletagmanager\.com/.test(s.src || '') && s.enabled !== false) { disabledScripts++; return { ...s, enabled: false }; }
      return s;
    });
    if (disabledScripts) set['settings.thirdPartyScripts'] = scripts;

    const changed = Object.entries(set).filter(([k, v]) => JSON.stringify(k.split('.').reduce((o, p) => o?.[p], site)) !== JSON.stringify(v));
    if (!dryRun && changed.length) await db.collection('sites').updateOne({ _id: site._id }, { $set: Object.fromEntries(changed) });
    console.log('[apply-site-settings] organisation:', JSON.stringify(org, null, 1));
    console.log('[apply-site-settings] summary', JSON.stringify({ dryRun, name, fieldsChanged: changed.map(([k]) => k), verificationFound: !!verification, gtmScriptsDisabled: disabledScripts, orgKeys: Object.keys(org), missing: ['legalName', 'telephone', 'email', 'address', 'sameAs', 'logo'].filter((k) => !org[k]) }));
  } finally {
    await client.close();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => { console.error('[apply-site-settings] failed:', e.message); process.exit(1); });
}
