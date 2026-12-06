import mongoose from 'mongoose';

const cloneJobSchema = new mongoose.Schema(
  {
    siteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Site', required: true, index: true },
    sourceUrl: { type: String, required: true },
    options: {
      maxPages: { type: Number, default: 200 },
      depth: { type: Number, default: 5 },
      includeSubdomains: { type: Boolean, default: false },
      respectRobots: { type: Boolean, default: true },
      mode: { type: String, enum: ['full', 'incremental'], default: 'full' },
      targetUrls: { type: [String], default: [] }
    },
    status: {
      type: String,
      enum: ['queued', 'running', 'completed', 'failed', 'cancelled'],
      default: 'queued'
    },
    checkpointStep: { type: Number, default: 0 },
    progress: {
      step: { type: String, default: 'Queued' },
      percent: { type: Number, default: 0 },
      message: { type: String, default: 'Waiting to start...' }
    },
    stats: {
      pages: { type: Number, default: 0 },
      assets: { type: Number, default: 0 },
      blocks: { type: Number, default: 0 },
      collections: { type: Number, default: 0 }
    },
    logs: [
      {
        level: { type: String, default: 'info' },
        message: String,
        timestamp: { type: Date, default: Date.now }
      }
    ],
    diffReport: [
      {
        pageId: { type: mongoose.Schema.Types.ObjectId, ref: 'Page' },
        path: String,
        viewport: { type: Number, default: 1440 },
        similarity: Number,
        passed: Boolean,
        originalScreenshot: String,
        cloneScreenshot: String,
        diffImagePath: String,
        flaggedBlocks: [
          {
            blockId: String,
            blockName: String,
            reason: String
          }
        ]
      }
    ],
    averageSimilarity: { type: Number, default: null },
    error: { type: String, default: '' },
    startedAt: { type: Date, default: null },
    finishedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

export const CloneJob = mongoose.model('CloneJob', cloneJobSchema);
