const mongoose = require('mongoose');
const crypto = require('crypto');

/**
 * Security: KeyVault. Stores hashed API keys; the raw key is shown to the user only once, on creation.
 */
const apiKeySchema = new mongoose.Schema(
  {
    label: { type: String, required: true },
    keyHash: { type: String, required: true },
    keyPreview: { type: String, required: true }, // e.g. "pb_live_...ab12" for display
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    lastUsedAt: { type: Date },
    revoked: { type: Boolean, default: false },
  },
  { timestamps: true }
);

apiKeySchema.statics.generateRawKey = function () {
  const raw = 'pb_live_' + crypto.randomBytes(24).toString('hex');
  const hash = crypto.createHash('sha256').update(raw).digest('hex');
  const preview = raw.slice(0, 11) + '...' + raw.slice(-4);
  return { raw, hash, preview };
};

module.exports = mongoose.model('ApiKey', apiKeySchema);
