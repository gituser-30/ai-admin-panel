#!/usr/bin/env node
// Redirects for old URLs that have no page in the database (the live site 404s or 302s them as well).
// Idempotent: upserts Redirect rows (301) keyed on (siteId, fromPath); never overwrites a row someone else changed.
// Every target is checked against the published, non-deleted pages of the site; unknown targets are skipped and reported.
// Also soft-deletes the copies of the home page that sit at these paths (they are only the home page repeated).
// Flags: --dry-run  --allow-remote
import { parseArgs, connect, getSite } from './lib.js';

const flags = parseArgs();
const dryRun = !!flags['dry-run'];

// from -> [to, confidence]. "exact": same thing under the new path. "guess": nearest equivalent, needs a human look.
export const MAP = {
  '/student-council': ['/student-corner/student-council', 'exact'],
  '/student-code-of-conduct': ['/student-corner/code-of-conduct', 'exact'],
  '/student-career-guidance': ['/student-corner/career-guidance', 'exact'],
  '/student-download-forms': ['/student-corner/download-forms', 'exact'],
  '/student-sample-questions': ['/student-corner/sample-questions', 'exact'],
  '/student-awards-and-rewards': ['/student-corner/awards-and-rewards', 'exact'],
  '/student-mock-test': ['/student-corner/sample-questions', 'guess: page is titled "Sample Questions & Mock Tests"'],
  '/student-archives': ['/student-corner/monthly-bulletin', 'guess: no archive page exists, the bulletin is the nearest'],
  '/student-welfare': ['/student-corner/student-council', 'guess: no welfare page; no /student-corner landing page exists'],
  '/SSR-feedback-form': ['/iqac/feedback', 'exact: the live site redirects here too'],
  '/about-rti': ['/about-college', 'guess: the live site sends this to the home page and no RTI page exists; /about-college is the About section'],
  '/about-news-letter': ['/about-college-magazine', 'guess: live sends this to the home page; the magazine is the nearest publication page'],
  '/non-statutory-committees/dept-of-lifelong-learning-and-extension-(dlle)': ['/non-statutory-committees/dlle', 'exact: same committee, real page'],
  '/non-statutory-committees/student-attendance': ['/non-statutory-committees/attendance', 'exact: Attendance & Discipline Committee'],
  '/non-statutory-committees/research-development-cell': ['/non-statutory-committees/rdca', 'exact: Research Development Cell & Avishkar'],
  '/non-statutory-committees/incubation-center': ['/non-statutory-committees/edc', 'guess: no incubation page; Entrepreneurship Development Cell is the nearest'],
  '/https://www.nktt.edu.in/about-socio-economic-inclusion': ['/about-socio-economic-inclusion', 'exact: malformed path from the clone']
};
const RESEARCH = {
  avishkar: ['/research/avishkar', 'exact'],
  'research-guide': ['/research/research-guide', 'exact'],
  'research-project': ['/research/research-project', 'exact'],
  coursework: ['/research/research-guide', 'guess: PhD course work is explained under Research Guide'],
  'faculty-publication': ['/research/research-project', 'guess: faculty research projects page'],
  'research-policy': ['/research/research-guide', 'guess: no policy page'],
  'student-conferences': ['/research/avishkar', 'guess: Avishkar is the student research convention']
};
for (const dept of ['commerce', 'economics']) for (const [k, v] of Object.entries(RESEARCH)) MAP[`/${dept}/research/${k}`] = v;

// Paths whose page is only the home page repeated (the live site sends them to the home page).
export const HOME_COPY_PATHS = [
  '/about-rti', '/about-news-letter', '/non-statutory-committees/student-attendance',
  '/non-statutory-committees/research-development-cell', '/non-statutory-committees/incubation-center',
  '/non-statutory-committees/dept-of-lifelong-learning-and-extension-(dlle)'
];

async function main() {
  const { client, db } = await connect(flags);
  try {
    const site = await getSite(db);
    const pages = db.collection('pages');
    const redirects = db.collection('redirects');
    const published = new Set((await pages.find({ siteId: site._id, status: 'published', deletedAt: null }).project({ path: 1 }).toArray()).map((p) => p.path));
    const home = await pages.findOne({ siteId: site._id, path: '/', deletedAt: null });
    const homeSet = new Set((home?.blockIds || []).map(String));

    const out = { created: 0, unchanged: 0, skippedNoTarget: [], softDeletedHomeCopies: [], review: [] };
    for (const [from, [to, note]] of Object.entries(MAP)) {
      if (!published.has(to)) { out.skippedNoTarget.push(`${from} -> ${to}`); continue; }
      // home-copy pages are retired, any other existing live page at `from` wins over a redirect
      const page = await pages.findOne({ siteId: site._id, path: from, deletedAt: null });
      if (page) {
        const isHomeCopy = HOME_COPY_PATHS.includes(from) && /NAAC Accredited/.test(page.title) && (page.blockIds || []).length === (home?.blockIds || []).length;
        // /SSR-feedback-form keeps its page (the redirect row is checked first by the renderer, and the live site redirects it too)
        if (!isHomeCopy && from !== '/SSR-feedback-form') { out.skippedNoTarget.push(`${from}: a real page exists, no redirect written`); continue; }
        if (isHomeCopy) {
          if (!dryRun) await pages.updateOne({ _id: page._id }, { $set: { deletedAt: new Date(), status: 'draft' } });
          out.softDeletedHomeCopies.push(from);
        }
      }
      const existing = await redirects.findOne({ siteId: site._id, fromPath: from });
      if (existing) { out.unchanged++; }
      else {
        if (!dryRun) await redirects.insertOne({ siteId: site._id, fromPath: from, toPath: to, statusCode: 301, createdAt: new Date(), updatedAt: new Date(), __v: 0 });
        out.created++;
      }
      if (note.startsWith('guess')) out.review.push(`${from} -> ${to} (${note})`);
    }
    void homeSet;
    console.log('[redirects] review these guesses:'); out.review.forEach((r) => console.log('  ', r));
    if (out.skippedNoTarget.length) console.log('[redirects] skipped:', out.skippedNoTarget);
    console.log('[redirects] summary', JSON.stringify({ dryRun, created: out.created, unchanged: out.unchanged, skipped: out.skippedNoTarget.length, softDeletedHomeCopies: out.softDeletedHomeCopies.length, guesses: out.review.length }));
  } finally {
    await client.close();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => { console.error('[redirects] failed:', e.message); process.exit(1); });
}
