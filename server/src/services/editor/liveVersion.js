import { Page } from '../../models/Page.js';
import { Block } from '../../models/Block.js';
import { Version } from '../../models/Version.js';
import { hasPermission, PERMISSIONS } from '../../config/permissions.js';

/**
 * Review before publishing: sections are edited in place, so before somebody without publish rights
 * changes a live page, the current state is saved and visitors keep seeing it (page.liveVersionId)
 * until a person with publish rights publishes the page again.
 * Call it BEFORE the change, with the page or with the section that is about to change.
 */
export async function holdLiveVersion(user, { pageId, blockId }) {
  if (hasPermission(user, PERMISSIONS.PAGES_PUBLISH)) return;
  const pages = await Page.find({
    ...(pageId ? { _id: pageId } : { blockIds: blockId }),
    status: 'published',
    deletedAt: null,
    liveVersionId: null
  }).lean();
  for (const page of pages) {
    const blocks = await Block.find({ _id: { $in: page.blockIds } }).lean();
    const version = await Version.create({
      siteId: page.siteId,
      entityType: 'page',
      entityId: page._id,
      snapshot: { page, blocks },
      note: 'Live version, kept while changes wait for review',
      createdBy: user._id
    });
    await Page.updateOne({ _id: page._id, liveVersionId: null }, { $set: { liveVersionId: version._id } });
  }
}

/** What visitors see: { page, blocks }. Shared sections (header, footer) are always current. */
export async function loadLiveVersion(page, currentBlocks) {
  if (!page.liveVersionId) return { page, blocks: currentBlocks };
  const version = await Version.findById(page.liveVersionId).lean();
  const snap = version?.snapshot;
  if (!snap?.page || !Array.isArray(snap.blocks)) return { page, blocks: currentBlocks };
  const shared = new Map(
    (await Block.find({ _id: { $in: snap.page.blockIds || [] }, isGlobal: true }).lean()).map((b) => [String(b._id), b])
  );
  return {
    page: { ...page, title: snap.page.title, seo: snap.page.seo, blockIds: snap.page.blockIds || [] },
    blocks: snap.blocks.map((b) => shared.get(String(b._id)) || b)
  };
}
