import mongoose from 'mongoose';

const formDefSchema = new mongoose.Schema(
  {
    siteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Site', required: true, index: true },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', default: null, index: true },
    name: { type: String, required: true, trim: true },
    fields: [
      {
        name: { type: String, required: true },
        label: { type: String, required: true },
        type: { type: String, default: 'text' },
        required: { type: Boolean, default: false },
        options: [String]
      }
    ],
    emailTo: [String],
    successMessage: { type: String, default: 'Thank you! Your message has been sent.' },
    redirectUrl: { type: String, default: '' },
    honeypot: { type: Boolean, default: true }
  },
  { timestamps: true }
);

export const FormDef = mongoose.model('FormDef', formDefSchema);
