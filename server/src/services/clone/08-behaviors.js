import * as cheerio from 'cheerio';
import { FormDef } from '../../models/FormDef.js';

export async function processBehaviors(siteId, blockHtml, blockType) {
  const $ = cheerio.load(blockHtml, { decodeEntities: false }, false);
  const forms = $('form');

  if (forms.length > 0) {
    const formEl = forms.first();
    const fields = [];

    formEl.find('input, textarea, select').each((_, el) => {
      const $el = $(el);
      const tag = (el.tagName || '').toLowerCase();
      const type = $el.attr('type') || (tag === 'textarea' ? 'textarea' : tag === 'select' ? 'select' : 'text');
      if (['hidden', 'submit', 'button', 'reset'].includes(type)) return;

      const name = $el.attr('name') || $el.attr('id') || `field_${fields.length + 1}`;
      const id = $el.attr('id');
      let label = '';
      if (id) {
        label = formEl.find(`label[for="${id}"]`).text().trim();
      }
      if (!label) {
        label = $el.attr('placeholder') || name.replace(/[_-]/g, ' ');
      }

      const options = [];
      if (tag === 'select') {
        $el.find('option').each((__, opt) => {
          const val = $(opt).text().trim();
          if (val) options.push(val);
        });
      }

      fields.push({
        name,
        label: label.charAt(0).toUpperCase() + label.slice(1),
        type,
        required: $el.attr('required') !== undefined,
        options
      });
    });

    const formDef = await FormDef.create({
      siteId,
      name: blockType === 'form' ? 'Contact Form' : `Form (${fields.length} fields)`,
      fields,
      honeypot: true
    });

    // Wire form to our public form endpoint + inject invisible honeypot
    formEl.attr('action', `/api/public/forms/${formDef._id}/submit`);
    formEl.attr('method', 'POST');
    formEl.attr('data-aicms-form', formDef._id.toString());
    if (!formEl.find('input[name="_hp_field"]').length) {
      formEl.append('<input type="text" name="_hp_field" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px;opacity:0;" aria-hidden="true" />');
    }

    return { html: $.html(), formId: formDef._id };
  }

  return { html: blockHtml, formId: null };
}
