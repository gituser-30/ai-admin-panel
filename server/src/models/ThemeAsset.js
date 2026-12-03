import mongoose from 'mongoose';

const themeAssetSchema = new mongoose.Schema(
  {
    siteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Site', required: true, index: true },
    type: { type: String, enum: ['css', 'js', 'font'], required: true },
    url: { type: String, required: true },
    originalUrl: { type: String, default: '' },
    filename: { type: String, required: true },
    attributes: { type: mongoose.Schema.Types.Mixed, default: {} },
    order: { type: Number, default: 0 }
  },
  { timestamps: true }
);

export const ThemeAsset = mongoose.model('ThemeAsset', themeAssetSchema);
