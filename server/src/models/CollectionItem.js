import mongoose from 'mongoose';

const collectionItemSchema = new mongoose.Schema(
  {
    collectionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Collection', required: true, index: true },
    siteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Site', required: true, index: true },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', default: null, index: true },
    data: { type: mongoose.Schema.Types.Mixed, default: {} },
    slug: { type: String, required: true, trim: true },
    status: { type: String, enum: ['draft', 'published', 'archived'], default: 'published' },
    pinned: { type: Boolean, default: false },
    scheduledPublishAt: { type: Date, default: null },
    scheduledExpireAt: { type: Date, default: null },
    publishedAt: { type: Date, default: Date.now },
    order: { type: Number, default: 0 },
    deletedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

collectionItemSchema.index({ collectionId: 1, slug: 1 }, { unique: true });

export const CollectionItem = mongoose.model('CollectionItem', collectionItemSchema);
