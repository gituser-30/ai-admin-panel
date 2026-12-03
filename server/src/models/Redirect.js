import mongoose from 'mongoose';

const redirectSchema = new mongoose.Schema(
  {
    siteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Site', required: true, index: true },
    fromPath: { type: String, required: true, trim: true },
    toPath: { type: String, required: true, trim: true },
    statusCode: { type: Number, enum: [301, 302], default: 301 }
  },
  { timestamps: true }
);

redirectSchema.index({ siteId: 1, fromPath: 1 }, { unique: true });

export const Redirect = mongoose.model('Redirect', redirectSchema);
