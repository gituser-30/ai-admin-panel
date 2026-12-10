import mongoose from 'mongoose';

const mediaSchema = new mongoose.Schema(
  {
    siteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Site', required: true, index: true },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', default: null, index: true },
    filename: { type: String, required: true },
    originalFilename: { type: String, default: '' },
    url: { type: String, required: true },
    webpUrl: { type: String, default: '' },
    mimeType: { type: String, required: true },
    size: { type: Number, default: 0 },
    width: { type: Number, default: 0 },
    height: { type: Number, default: 0 },
    alt: { type: String, default: '' },
    originalUrl: { type: String, default: '' },
    usedIn: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Page' }]
  },
  { timestamps: true }
);

mediaSchema.index({ siteId: 1, originalUrl: 1 });

export const Media = mongoose.model('Media', mediaSchema);
