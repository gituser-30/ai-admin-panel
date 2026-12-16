import mongoose from 'mongoose';

const siteSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    sourceUrl: { type: String, default: '' },
    domain: { type: String, required: true, unique: true, lowercase: true, trim: true },
    status: { type: String, enum: ['cloning', 'ready', 'failed'], default: 'ready' },
    settings: {
      logoMediaId: { type: mongoose.Schema.Types.ObjectId, ref: 'Media', default: null },
      faviconMediaId: { type: mongoose.Schema.Types.ObjectId, ref: 'Media', default: null },
      analyticsId: { type: String, default: '', match: [/^(|G-[A-Z0-9]{4,}|UA-\d+-\d+|AW-\d+)$/, 'Invalid analytics ID'] },
      gtmId: { type: String, default: '', match: [/^(|GTM-[A-Z0-9]{4,10})$/, 'Invalid GTM ID'] },
      googleSiteVerification: { type: String, default: '', maxlength: 200 },
      // legalName, telephone, email, address, sameAs, logo, foundingDate... (JSON-LD source)
      organization: { type: mongoose.Schema.Types.Mixed, default: {} },
      customHeadHtml: { type: String, default: '' },
      cookieBannerText: { type: String, default: '' },
      maintenanceMode: { type: Boolean, default: false },
      thirdPartyScripts: [
        {
          id: String,
          src: String,
          label: String,
          enabled: { type: Boolean, default: true }
        }
      ]
    },
    theme: {
      cssAssetIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'ThemeAsset' }],
      fontAssetIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'ThemeAsset' }],
      globalCss: { type: String, default: '' },
      cssVariables: { type: mongoose.Schema.Types.Mixed, default: {} },
      originalCssVariables: { type: mongoose.Schema.Types.Mixed, default: {} },
      design: { type: mongoose.Schema.Types.Mixed, default: {} },
      detectedFonts: [String]
    },
    globalBlocks: {
      header: { type: mongoose.Schema.Types.ObjectId, ref: 'Block', default: null },
      footer: { type: mongoose.Schema.Types.ObjectId, ref: 'Block', default: null }
    },
    headMeta: {
      lang: { type: String, default: 'en' },
      dir: { type: String, default: 'ltr' },
      preservedHeadTags: [String],
      bodyClass: { type: String, default: '' }
    },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    consentConfirmedAt: { type: Date, default: null },
    previewToken: { type: String, default: '' }
  },
  { timestamps: true }
);

export const Site = mongoose.model('Site', siteSchema);
