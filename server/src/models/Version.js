import mongoose from 'mongoose';

const versionSchema = new mongoose.Schema(
  {
    siteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Site', required: true, index: true },
    entityType: {
      type: String,
      enum: ['page', 'block', 'collection-item', 'menu', 'theme', 'site-snapshot'],
      required: true
    },
    entityId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    snapshot: { type: mongoose.Schema.Types.Mixed, required: true },
    note: { type: String, default: '' },
    isOriginalClone: { type: Boolean, default: false },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
  },
  { timestamps: true }
);

export const Version = mongoose.model('Version', versionSchema);
