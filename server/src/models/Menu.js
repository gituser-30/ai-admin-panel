import mongoose from 'mongoose';

const menuSchema = new mongoose.Schema(
  {
    siteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Site', required: true, index: true },
    name: { type: String, required: true, trim: true },
    items: [mongoose.Schema.Types.Mixed]
  },
  { timestamps: true }
);

menuSchema.index({ siteId: 1, name: 1 }, { unique: true });

export const Menu = mongoose.model('Menu', menuSchema);
