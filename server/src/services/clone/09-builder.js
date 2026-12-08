import { Site } from '../../models/Site.js';
import { Page } from '../../models/Page.js';
import { Block } from '../../models/Block.js';
import { Collection } from '../../models/Collection.js';
import { CollectionItem } from '../../models/CollectionItem.js';
import { Menu } from '../../models/Menu.js';
import { Version } from '../../models/Version.js';
import { templatizeBlock, enrichFieldLabels } from './06-templatizer.js';
import { extractCollectionItemsFromHtml, extractMenuFromHtml } from './07-contentExtractor.js';
import { processBehaviors } from './08-behaviors.js';

export async function buildSiteInDatabase({
  site,
  siteOrigin,
  assetResult,
  segmentedPages,
  globalHeaderSig,
  globalFooterSig,
  inferredCollections,
  ownerId,
  incremental = false,
  onLog = () => {}
}) {
  const pagePathSet = new Set(segmentedPages.map((p) => p.path));

  if (!incremental) {
    // Save theme & head meta on Site
    site.theme.cssAssetIds = assetResult.cssAssets.map((a) => a._id);
    site.theme.fontAssetIds = assetResult.fontAssets.map((a) => a._id);
    site.theme.cssVariables = assetResult.cssVariables || {};
    site.theme.originalCssVariables = assetResult.cssVariables || {};
    site.theme.globalCss = assetResult.inlineCss || '';
    site.theme.detectedFonts = assetResult.detectedFonts || [];
    site.settings.thirdPartyScripts = assetResult.thirdPartyScripts || [];

    const firstHead = segmentedPages[0]?.headInfo || {};
    site.headMeta = {
      lang: firstHead.lang || 'en',
      dir: firstHead.dir || 'ltr',
      preservedHeadTags: firstHead.preservedHeadTags || [],
      bodyClass: firstHead.bodyClass || ''
    };
  }

  let globalHeaderBlock = incremental && site.globalBlocks?.header
    ? await Block.findById(site.globalBlocks.header)
    : null;
  let globalFooterBlock = incremental && site.globalBlocks?.footer
    ? await Block.findById(site.globalBlocks.footer)
    : null;
  let totalBlocks = 0;
  let mainMenuExtracted = incremental;

  const createdPages = [];

  for (let pIdx = 0; pIdx < segmentedPages.length; pIdx++) {
    const segPage = segmentedPages[pIdx];
    const pageBlockIds = [];

    for (const rawBlock of segPage.blocks) {
      // Reuse global header/footer
      if (globalHeaderSig && rawBlock.signature === globalHeaderSig && rawBlock.type === 'navbar') {
        if (!globalHeaderBlock) {
          const { html: wiredHtml } = await processBehaviors(site._id, rawBlock.html, rawBlock.type);
          const { template, schema, content } = templatizeBlock(wiredHtml, rawBlock.name);
          const enrichedSchema = await enrichFieldLabels(schema, rawBlock.name);
          globalHeaderBlock = await Block.create({
            siteId: site._id,
            type: 'navbar',
            name: rawBlock.name || 'Top Navigation',
            template,
            schema: enrichedSchema,
            content,
            isGlobal: true
          });
          site.globalBlocks.header = globalHeaderBlock._id;
          totalBlocks++;

          if (!mainMenuExtracted) {
            const menuItems = extractMenuFromHtml(rawBlock.html, siteOrigin, pagePathSet);
            if (menuItems.length > 0) {
              await Menu.findOneAndUpdate(
                { siteId: site._id, name: 'main' },
                { siteId: site._id, name: 'main', items: menuItems },
                { upsert: true, new: true }
              );
              mainMenuExtracted = true;
            }
          }
        }
        pageBlockIds.push(globalHeaderBlock._id);
        continue;
      }

      if (globalFooterSig && rawBlock.signature === globalFooterSig && rawBlock.type === 'footer') {
        if (!globalFooterBlock) {
          const { html: wiredHtml } = await processBehaviors(site._id, rawBlock.html, rawBlock.type);
          const { template, schema, content } = templatizeBlock(wiredHtml, rawBlock.name);
          const enrichedSchema = await enrichFieldLabels(schema, rawBlock.name);
          globalFooterBlock = await Block.create({
            siteId: site._id,
            type: 'footer',
            name: rawBlock.name || 'Footer',
            template,
            schema: enrichedSchema,
            content,
            isGlobal: true
          });
          site.globalBlocks.footer = globalFooterBlock._id;
          totalBlocks++;
        }
        pageBlockIds.push(globalFooterBlock._id);
        continue;
      }

      const { html: wiredHtml } = await processBehaviors(site._id, rawBlock.html, rawBlock.type);
      const { template, schema, content } = templatizeBlock(wiredHtml, rawBlock.name);
      const enrichedSchema = await enrichFieldLabels(schema, rawBlock.name);

      const blockDoc = await Block.create({
        siteId: site._id,
        type: rawBlock.type || 'section',
        name: rawBlock.name || 'Section',
        template,
        schema: enrichedSchema,
        content,
        isGlobal: false
      });
      pageBlockIds.push(blockDoc._id);
      totalBlocks++;

      // Create Collection if repeating items were inferred
      if (rawBlock.inferredCollection) {
        const colSpec = rawBlock.inferredCollection;
        const existingCol = await Collection.findOne({ siteId: site._id, slug: colSpec.slug });
        if (!existingCol) {
          const col = await Collection.create({
            siteId: site._id,
            name: colSpec.collectionName,
            slug: colSpec.slug,
            fields: colSpec.fields,
            listTemplateBlockId: blockDoc._id,
            detailRoutePattern: colSpec.detailRoutePattern || '/items/:slug'
          });
          const items = extractCollectionItemsFromHtml(rawBlock.html, colSpec.fields);
          for (const item of items) {
            await CollectionItem.create({
              collectionId: col._id,
              siteId: site._id,
              slug: item.slug,
              data: item.data,
              order: item.order,
              status: 'published'
            });
          }
        }
      }
    }

    const pageDoc = await Page.findOneAndUpdate(
      { siteId: site._id, path: segPage.path },
      {
        siteId: site._id,
        title: segPage.title || segPage.path,
        slug: segPage.slug,
        path: segPage.path,
        originalUrl: segPage.url,
        status: 'published',
        deletedAt: null,
        order: pIdx,
        blockIds: pageBlockIds,
        seo: {
          metaTitle: segPage.headInfo?.title || segPage.title || '',
          metaDescription: segPage.headInfo?.metaDescription || '',
          canonical: segPage.headInfo?.canonical || '',
          schemaJsonLd: segPage.headInfo?.jsonLd || ''
        },
        updatedBy: ownerId
      },
      { upsert: true, new: true }
    );

    createdPages.push(pageDoc);
  }

  site.status = 'ready';
  await site.save();

  if (!incremental) {
    // Save Version 1 ("Restore original clone")
    await Version.create({
      siteId: site._id,
      entityType: 'site-snapshot',
      entityId: site._id,
      snapshot: {
        pages: createdPages.map((p) => p.toObject()),
        theme: site.theme
      },
      note: 'Original cloned website',
      isOriginalClone: true,
      createdBy: ownerId
    });
  }

  onLog(`Built ${createdPages.length} pages and ${totalBlocks} editable sections in database`);
  return { pages: createdPages, totalBlocks };
}
