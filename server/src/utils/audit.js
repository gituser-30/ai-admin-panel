import { AuditLog } from '../models/AuditLog.js';

export async function logAudit({ userId, siteId = null, action, entityType = '', entityId = '', details = {}, ip = '' }) {
  try {
    await AuditLog.create({
      userId,
      siteId,
      action,
      entityType,
      entityId: entityId ? String(entityId) : '',
      details,
      ip
    });
  } catch {
    // Audit logging should never crash primary requests
  }
}
