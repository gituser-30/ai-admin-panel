import * as cheerio from 'cheerio';
import { Page } from '../../models/Page.js';
import { Block } from '../../models/Block.js';
import { FormDef } from '../../models/FormDef.js';
import { deriveFormName } from './formName.js';

const SKIP_TYPES = new Set(['hidden', 'submit', 'button', 'reset', 'image']);
const SKIP_NAMES = /^(_token|csrf_token|_hp_field)$/;
const label = (key) => key.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

function fieldsOf($, form) {
  const out = new Map();
  $(form).find('input, textarea, select').each((i, el) => {
    const $el = $(el);
    const type = ($el.attr('type') || '').toLowerCase();
    if (SKIP_TYPES.has(type)) return;
    const key = $el.attr('name') || $el.attr('id') || $el.attr('placeholder') || `field_${i + 1}`;
    if (SKIP_NAMES.test(key) || out.has(key)) return;
    out.set(key, {
      name: key,
      label: label(key).slice(0, 80),
      type: /email/i.test(key) || type === 'email' ? 'email' : el.tagName === 'textarea' ? 'textarea' : 'text',
      required: $el.attr('required') !== undefined
    });
  });
  return [...out.values()];
}

/**
 * Creates (or extends) FormDefs for every form found on a site's pages, so the
 * public submit endpoint never has to create them. Run from an admin script.
 */
export async function ensureFormDefs(siteId, { dryRun = false } = {}) {
  const pages = await Page.find({ siteId, deletedAt: null }).select('title blockIds').lean();
  const defs = await FormDef.find({ siteId });
  const byName = new Map(defs.map((d) => [d.name, d]));
  const report = { created: 0, extended: 0, forms: 0 };
  for (const page of pages) {
    const blocks = await Block.find({ _id: { $in: page.blockIds } }).select('template').lean();
    for (const b of blocks) {
      if (!/<form\b/i.test(b.template)) continue;
      const $ = cheerio.load(b.template, null, false);
      for (const form of $('form').toArray()) {
        report.forms += 1;
        const name = deriveFormName($(form), page.title);
        const fields = fieldsOf($, form);
        if (!fields.length) continue;
        let def = byName.get(name);
        if (!def) {
          report.created += 1;
          if (!dryRun) def = await FormDef.create({ siteId, name, fields });
          if (def) byName.set(name, def);
          continue;
        }
        const have = new Set(def.fields.map((f) => f.name));
        const missing = fields.filter((f) => !have.has(f.name));
        if (missing.length) {
          report.extended += 1;
          if (!dryRun) {
            def.fields.push(...missing);
            await def.save();
          }
        }
      }
    }
  }
  return report;
}
