const mongoose = require('mongoose');

/**
 * Security: AuditTrail. One row per sensitive action taken in the system.
 */
const auditLogSchema = new mongoose.Schema(
  {
    action: { type: String, required: true }, // e.g. "login", "api_key.created", "alert.acknowledged"
    actorEmail: { type: String },
    actorRole: { type: String },
    targetId: { type: String },
    details: { type: mongoose.Schema.Types.Mixed },
    ip: { type: String },
  },
  { timestamps: true }
);

auditLogSchema.index({ createdAt: -1 });

module.exports = mongoose.model('AuditLog', auditLogSchema);
