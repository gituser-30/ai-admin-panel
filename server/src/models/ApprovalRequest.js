import mongoose from 'mongoose';

const approvalRequestSchema = new mongoose.Schema(
  {
    siteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Site', required: true, index: true },
    departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', default: null, index: true },
    entityType: { type: String, enum: ['page'], default: 'page' },
    entityId: { type: mongoose.Schema.Types.ObjectId, ref: 'Page', required: true, index: true },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'cancelled'],
      default: 'pending',
      index: true
    },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    requestNote: { type: String, default: '' },
    reviewNote: { type: String, default: '' },
    reviewedAt: { type: Date, default: null },
    publishedOnApprove: { type: Boolean, default: false }
  },
  { timestamps: true }
);

export const ApprovalRequest = mongoose.model('ApprovalRequest', approvalRequestSchema);
