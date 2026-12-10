import { connectDB } from '../src/config/db.js';
import { Site } from '../src/models/Site.js';
import { Page } from '../src/models/Page.js';
import { renderFullPage } from '../src/services/renderer/renderPage.js';
import mongoose from 'mongoose';

async function validateAllRoutes() {
  await connectDB();
  const domain = process.argv[2] || 'www.nktt.edu.in';
  const site = await Site.findOne({ domain }).lean();
  if (!site) {
    console.error(`Site not found: ${domain}`);
    process.exit(1);
  }

  const pages = await Page.find({ siteId: site._id, status: 'published', deletedAt: null })
    .select('path title blockIds seo')
    .lean();

  let okCount = 0;
  let emptyCount = 0;
  let errorCount = 0;

  for (const page of pages) {
    try {
      const html = await renderFullPage({ site, page });
      if (!html || html.length < 200) {
        emptyCount += 1;
      } else {
        okCount += 1;
      }
    } catch (err) {
      errorCount += 1;
      console.error(`Error rendering ${page.path}: ${err.message}`);
    }
  }

  console.log(
    JSON.stringify({
      domain,
      totalPublishedPages: pages.length,
      renderedOk: okCount,
      emptyOrMinimal: emptyCount,
      renderErrors: errorCount
    }, null, 2)
  );

  await mongoose.connection.close();
  process.exit(errorCount > 0 ? 1 : 0);
}

validateAllRoutes();
