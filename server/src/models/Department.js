import mongoose from 'mongoose';

const departmentSchema = new mongoose.Schema(
  {
    siteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Site', default: null, index: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    slug: { type: String, required: true, lowercase: true, trim: true },
    description: { type: String, default: '', trim: true },
    headUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    parentDepartmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', default: null },
    order: { type: Number, default: 0 },
    active: { type: Boolean, default: true },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} }
  },
  { timestamps: true }
);

departmentSchema.index({ siteId: 1, code: 1 }, { unique: true });
departmentSchema.index({ siteId: 1, slug: 1 }, { unique: true });

export const Department = mongoose.model('Department', departmentSchema);
