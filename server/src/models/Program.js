import mongoose from 'mongoose';

const programSchema = new mongoose.Schema(
  {
    siteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Site', required: true, index: true },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', default: null, index: true },
    name: { type: String, required: true, trim: true },
    shortName: { type: String, default: '', trim: true },
    slug: { type: String, required: true, trim: true },
    level: {
      type: String,
      enum: [
        'Undergraduate (UG)',
        'Postgraduate (PG)',
        'Junior College',
        'Diploma / Certificate',
        'Ph.D. / Research'
      ],
      default: 'Undergraduate (UG)'
    },
    stream: { type: String, default: 'Commerce', trim: true },
    duration: { type: String, default: '3 Years', trim: true },
    intake: { type: String, default: '', trim: true },
    eligibility: { type: String, default: '', trim: true },
    fees: { type: String, default: '', trim: true },
    description: { type: String, default: '' },
    highlights: { type: [String], default: [] },
    targetUrl: { type: String, default: '', trim: true },
    syllabusUrl: { type: String, default: '', trim: true },
    imageUrl: { type: String, default: '', trim: true },
    featured: { type: Boolean, default: false },
    order: { type: Number, default: 0 },
    status: { type: String, enum: ['published', 'draft'], default: 'published', index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
  },
  { timestamps: true }
);

programSchema.index({ siteId: 1, slug: 1 }, { unique: true });
programSchema.index({ siteId: 1, status: 1, order: 1, name: 1 });

export const Program = mongoose.model('Program', programSchema);
