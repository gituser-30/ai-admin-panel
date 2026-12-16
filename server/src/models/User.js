import mongoose from 'mongoose';
import { ALL_ROLES } from '../config/permissions.js';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ALL_ROLES, default: 'editor' },
    siteIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Site' }],
    departmentIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Department' }],
    primaryDepartmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', default: null },
    permissionOverrides: {
      grant: { type: [String], default: [] },
      revoke: { type: [String], default: [] }
    },
    active: { type: Boolean, default: true },
    failedLoginAttempts: { type: Number, default: 0 },
    lockUntil: { type: Date, default: null },
    resetTokenHash: { type: String, default: null },
    resetTokenExpiresAt: { type: Date, default: null },
    // Bumped on logout, password change/reset, deactivation and role change: older tokens stop working
    tokenVersion: { type: Number, default: 0 },
    mustChangePassword: { type: Boolean, default: false }
  },
  { timestamps: true }
);

export const User = mongoose.model('User', userSchema);
