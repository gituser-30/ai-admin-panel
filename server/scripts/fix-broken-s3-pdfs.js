import '../src/config/env.js';
import mongoose from 'mongoose';
import * as cheerio from 'cheerio';
import Handlebars from 'handlebars';
import { Site } from '../src/models/Site.js';
import { Page } from '../src/models/Page.js';
import { Block } from '../src/models/Block.js';

const S3_PDF_RX = /https?:\/\/nktt-media\.s3[^"'\s<>)]+\.(?:pdf|docx?|xlsx?|pptx?)/gi;

async function checkUrlOk(url) {
  try {
    const res = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(8000) });
    return res.ok;
  } catch {
    return false;
  }
}

function normLabel(str = '') {
  return String(str).replace(/\s+/g, ' ').trim().toLowerCase();
}

async function run() {
  await mongoose.connect(process.env.MONGO_URI, { family: 4, serverSelectionTimeoutMS: 20000 });
  const site = await Site.findOne({ domain: 'www.nktt.edu.in' }).lean();
  if (!site) {
    console.log('Site not found');
    await mongoose.disconnect();
    return;
  }

  const blocks = await Block.find({ siteId: site._id });
  const urlStatusCache = new Map();
  const brokenUrls = new Set();
  const blockUrlsMap = new Map();

  for (const b of blocks) {
    const str = `${b.template || ''} ${JSON.stringify(b.content || {})}`;
    const matches = str.match(S3_PDF_RX);
    if (!matches || matches.length === 0) continue;
    const unique = [...new Set(matches)];
    blockUrlsMap.set(String(b._id), unique);
    for (const u of unique) {
      if (!urlStatusCache.has(u)) {
        urlStatusCache.set(u, null);
      }
    }
  }

  console.log(`Found ${urlStatusCache.size} unique S3 document URLs across ${blockUrlsMap.size} blocks.`);

  // Check URLs in batches of 15
  const allUrls = [...urlStatusCache.keys()];
  for (let i = 0; i < allUrls.length; i += 15) {
    const batch = allUrls.slice(i, i + 15);
    const results = await Promise.all(batch.map(async (u) => [u, await checkUrlOk(u)]));
    for (const [u, ok] of results) {
      urlStatusCache.set(u, ok);
      if (!ok) brokenUrls.add(u);
    }
  }

  console.log(`Broken/403/404 S3 document URLs: ${brokenUrls.size}`);
  if (brokenUrls.size === 0) {
    await mongoose.disconnect();
    return;
  }

  // Map blockId -> pages using that block
  const pages = await Page.find({ siteId: site._id, deletedAt: null }).select('path blockIds').lean();
  const blockToPages = new Map();
  for (const pg of pages) {
    for (const bid of pg.blockIds || []) {
      const k = String(bid);
      if (!blockToPages.has(k)) blockToPages.set(k, []);
      blockToPages.get(k).push(pg.path);
    }
  }

  const livePageLinksCache = new Map();
  async function getLiveLinksForPath(pagePath) {
    if (livePageLinksCache.has(pagePath)) return livePageLinksCache.get(pagePath);
    const links = new Map(); // normText -> href
    try {
      const res = await fetch(`https://${site.domain}${pagePath}`, { signal: AbortSignal.timeout(12000) });
      if (res.ok) {
        const html = await res.text();
        const $ = cheerio.load(html);
        $('a[href]').each((_, el) => {
          const href = ($(el).attr('href') || '').trim();
          const txt = normLabel($(el).text());
          if (href && txt && /\.(pdf|docx?|xlsx?|pptx?)$/i.test(href)) {
            links.set(txt, href);
          }
        });
      }
    } catch {
      // ignore fetch error
    }
    livePageLinksCache.set(pagePath, links);
    return links;
  }

  let fixedLinks = 0;
  let updatedBlocks = 0;
  const unresolved = [];

  for (const b of blocks) {
    const urls = blockUrlsMap.get(String(b._id));
    if (!urls) continue;
    const blockBroken = urls.filter((u) => brokenUrls.has(u));
    if (blockBroken.length === 0) continue;

    // Build replacement map for this block by checking its pages on the live site
    const pagePaths = blockToPages.get(String(b._id)) || [];
    const replacements = new Map();

    // Extract link labels by rendering the block HTML with Handlebars
    const labelByHref = new Map();
    try {
      const rendered = Handlebars.compile(b.template || '', { noEscape: true })(b.content || {});
      const $t = cheerio.load(rendered, { decodeEntities: false }, false);
      $t('a[href]').each((_, el) => {
        const href = ($t(el).attr('href') || '').trim();
        if (brokenUrls.has(href)) {
          labelByHref.set(href, normLabel($t(el).text()));
        }
      });
    } catch {
      // fallback if template fails to compile
    }

    for (const pgPath of pagePaths) {
      const liveMap = await getLiveLinksForPath(pgPath);
      for (const oldUrl of blockBroken) {
        if (replacements.has(oldUrl)) continue;
        const lbl = labelByHref.get(oldUrl);
        if (lbl && liveMap.has(lbl)) {
          const newUrl = liveMap.get(lbl);
          if (newUrl && newUrl !== oldUrl && (await checkUrlOk(newUrl))) {
            replacements.set(oldUrl, newUrl);
          }
        }
      }
    }

    if (replacements.size === 0) {
      for (const u of blockBroken) unresolved.push({ url: u, pages: pagePaths });
      continue;
    }

    let changed = false;
    if (b.template) {
      let nextTpl = b.template;
      for (const [oldUrl, newUrl] of replacements.entries()) {
        if (nextTpl.includes(oldUrl)) {
          nextTpl = nextTpl.split(oldUrl).join(newUrl);
          changed = true;
          fixedLinks += 1;
        }
      }
      b.template = nextTpl;
    }
    if (b.content && typeof b.content === 'object') {
      const nextContent = { ...b.content };
      for (const [k, v] of Object.entries(nextContent)) {
        if (typeof v === 'string' && replacements.has(v)) {
          nextContent[k] = replacements.get(v);
          changed = true;
          fixedLinks += 1;
        } else if (v && typeof v === 'object' && v.href && replacements.has(v.href)) {
          nextContent[k] = { ...v, href: replacements.get(v.href) };
          changed = true;
          fixedLinks += 1;
        }
      }
      b.content = nextContent;
    }

    if (changed) {
      b.markModified('content');
      await b.save();
      updatedBlocks += 1;
    }
    for (const u of blockBroken) {
      if (!replacements.has(u)) unresolved.push({ url: u, pages: pagePaths });
    }
  }

  console.log(`Updated ${updatedBlocks} blocks, fixed ${fixedLinks} broken S3 document links.`);
  console.log(`Unresolved (also broken or removed on live site): ${unresolved.length}`);
  if (unresolved.length > 0) {
    console.log('Sample unresolved:', JSON.stringify(unresolved.slice(0, 10)));
  }

  await mongoose.disconnect();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
