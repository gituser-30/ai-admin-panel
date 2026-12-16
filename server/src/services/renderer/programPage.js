import { pageUrl } from '../site/config.js';
import { safeUrl } from './contentSafety.js';
import { trimAtWord } from './text.js';
import { esc } from './head.js';

/** Page for a Program record that has no cloned page of its own. */
export function renderProgramPage(site, program, basePath) {
  const description = trimAtWord(program.description || `${program.name} offered under ${program.stream}.`, 155);
  const url = esc(safeUrl(program.syllabusUrl));
  const img = program.imageUrl ? esc(safeUrl(program.imageUrl, { allowDataImage: false })) : '';
  const highlights = (program.highlights || []).length
    ? `<div style="margin-top:24px;"><h2 style="font-size:20px;font-weight:700;color:#0f172a;margin-bottom:12px;">Program Highlights</h2><ul style="padding-left:20px;line-height:1.8;color:#334155;">${program.highlights.map((h) => `<li>${esc(h)}</li>`).join('')}</ul></div>`
    : '';
  const card = (label, value) =>
    `<div style="background:#fff;padding:16px;border-radius:12px;border:1px solid #e2e8f0;"><div style="font-size:12px;color:#475569;">${label}</div><div style="font-size:16px;font-weight:700;margin-top:4px;">${esc(value)}</div></div>`;
  return `<!DOCTYPE html><html lang="${esc(site.headMeta?.lang || 'en')}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(trimAtWord(`${program.name} | ${site.name}`, 70))}</title><meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(pageUrl(site, `/programs/${program.slug}`))}"><link rel="icon" href="data:,"></head>
<body style="margin:0;font-family:system-ui,-apple-system,sans-serif;background:#f8fafc;color:#1e293b;">
<div style="background:#991b1b;color:#fff;padding:42px 24px;"><div style="max-width:960px;margin:0 auto;">
<a href="${basePath}/" style="color:#fecaca;text-decoration:none;font-size:13px;">&larr; Back to Home</a>
<div style="margin-top:12px;font-size:13px;font-weight:600;text-transform:uppercase;letter-spacing:.05em;color:#fde68a;">${esc(program.level)} &bull; ${esc(program.stream)}</div>
<h1 style="margin:8px 0 0;font-size:34px;font-weight:800;">${esc(program.name)}</h1></div></div>
<main style="max-width:960px;margin:32px auto;padding:0 24px 48px;">
<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:16px;margin-bottom:28px;">
${card('Duration', program.duration || 'As per University norms')}${card('Intake Capacity', program.intake || 'As per norms')}${card('Fee Structure', program.fees || 'As per College / University norms')}</div>
<div style="background:#fff;padding:28px;border-radius:16px;border:1px solid #e2e8f0;">
${img ? `<img src="${img}" alt="${esc(program.name)}" width="960" height="360" style="width:100%;height:auto;max-height:360px;object-fit:cover;border-radius:12px;margin-bottom:20px;">` : ''}
<h2 style="font-size:20px;font-weight:700;color:#0f172a;margin:0 0 10px;">About the Program</h2>
<p style="line-height:1.7;color:#334155;margin:0 0 20px;">${esc(program.description || `${program.name} offered under ${program.stream}.`)}</p>
${program.eligibility ? `<div style="padding:14px 16px;background:#f8fafc;border-left:4px solid #991b1b;border-radius:6px;margin-bottom:20px;"><strong>Eligibility:</strong> ${esc(program.eligibility)}</div>` : ''}
${highlights}
<div style="margin-top:28px;padding-top:20px;border-top:1px solid #e2e8f0;">
${url ? `<a href="${url}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:11px 22px;background:#991b1b;color:#fff;font-weight:600;border-radius:8px;text-decoration:none;margin-right:12px;">Download Syllabus (PDF)</a>` : ''}
<a href="${basePath}/contact" style="display:inline-block;padding:11px 22px;background:#0f172a;color:#fff;font-weight:600;border-radius:8px;text-decoration:none;">Admission Inquiry</a>
</div></div></main></body></html>`;
}
