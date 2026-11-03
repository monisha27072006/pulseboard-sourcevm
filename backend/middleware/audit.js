const AuditLog = require('../models/AuditLog');

// Call this from any route after a sensitive action completes.
async function recordAudit(req, action, targetId = null, details = {}) {
  try {
    await AuditLog.create({
      action,
      actorEmail: req.user?.email || 'anonymous',
      actorRole: req.user?.role || 'unknown',
      targetId: targetId ? String(targetId) : undefined,
      details,
      ip: req.ip,
    });
  } catch (err) {
    console.error('AuditTrail write failed:', err.message);
  }
}

module.exports = { recordAudit };
