import mongoose from 'mongoose';

const fieldSchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    label: { type: String, required: true },
    type: {
      type: String,
      enum: [
        'text',
        'textarea',
        'richtext',
        'image',
        'gallery',
        'link',
        'button',
        'number',
        'boolean',
        'toggle',
        'select',
        'color',
        'date',
        'embed',
        'repeater',
        'collectionRef'
      ],
      required: true
    },
    helpText: { type: String, default: '' },
    required: { type: Boolean, default: false },
    options: [String],
    fields: [mongoose.Schema.Types.Mixed]
  },
  { _id: false }
);

const blockSchema = new mongoose.Schema(
  {
    siteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Site', required: true, index: true },
    type: { type: String, default: 'section' },
    name: { type: String, required: true, trim: true },
    template: { type: String, required: true },
    css: { type: String, default: '' },
    js: { type: String, default: '' },
    schema: [fieldSchema],
    content: { type: mongoose.Schema.Types.Mixed, default: {} },
    isGlobal: { type: Boolean, default: false },
    hidden: { type: Boolean, default: false },
    locked: { type: Boolean, default: false },
    thumbnailUrl: { type: String, default: '' },
    version: { type: Number, default: 1 }
  },
  { timestamps: true }
);

blockSchema.index({ siteId: 1, type: 1 });

export const Block = mongoose.model('Block', blockSchema);
