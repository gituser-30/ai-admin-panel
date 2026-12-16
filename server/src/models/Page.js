import mongoose from 'mongoose';

const pageSchema = new mongoose.Schema(
  {
    siteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Site', required: true, index: true },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', default: null, index: true },
    title: { type: String, required: true, trim: true },
    slug: { type: String, required: true, trim: true },
    path: { type: String, required: true, trim: true },
    originalUrl: { type: String, default: '' },
    status: { type: String, enum: ['draft', 'published'], default: 'draft' },
    approvalStatus: {
      type: String,
      enum: ['none', 'pending_review', 'approved', 'rejected'],
      default: 'none',
      index: true
    },
    submittedForReviewBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    submittedForReviewAt: { type: Date, default: null },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
    reviewNote: { type: String, default: '' },
    seo: {
      metaTitle: { type: String, default: '' },
      metaDescription: { type: String, default: '' },
      ogImageId: { type: mongoose.Schema.Types.ObjectId, ref: 'Media', default: null },
      canonical: { type: String, default: '' },
      noindex: { type: Boolean, default: false },
      schemaJsonLd: { type: String, default: '' }
    },
    blockIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Block' }],
    layout: { type: String, default: 'default' },
    order: { type: Number, default: 0 },
    parentPageId: { type: mongoose.Schema.Types.ObjectId, ref: 'Page', default: null },
    publishedVersionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Version', default: null },
    // Set while unreviewed changes wait: visitors see this saved version (services/editor/liveVersion.js)
    liveVersionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Version', default: null },
    scheduledPublishAt: { type: Date, default: null },
    likesById: { type: Map, of: Number, default: {} },
    is404: { type: Boolean, default: false },
    deletedAt: { type: Date, default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
  },
  { timestamps: true }
);

pageSchema.index({ siteId: 1, path: 1 }, { unique: true });
pageSchema.index({ siteId: 1, deletedAt: 1, status: 1 });
pageSchema.index({ siteId: 1, updatedAt: -1 });
pageSchema.index({ title: 'text', 'seo.metaDescription': 'text' });

export const Page = mongoose.model('Page', pageSchema);
