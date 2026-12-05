import mongoose from 'mongoose';

const collectionSchema = new mongoose.Schema(
  {
    siteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Site', required: true, index: true },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', default: null, index: true },
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, trim: true },
    fields: [mongoose.Schema.Types.Mixed],
    listTemplateBlockId: { type: mongoose.Schema.Types.ObjectId, ref: 'Block', default: null },
    detailTemplateBlockId: { type: mongoose.Schema.Types.ObjectId, ref: 'Block', default: null },
    detailRoutePattern: { type: String, default: '/items/:slug' },
    sourcePages: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Page' }]
  },
  { timestamps: true }
);

collectionSchema.index({ siteId: 1, slug: 1 }, { unique: true });

export const Collection = mongoose.model('Collection', collectionSchema);
