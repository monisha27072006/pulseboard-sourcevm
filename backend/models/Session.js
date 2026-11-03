const mongoose = require('mongoose');

const sessionSchema = new mongoose.Schema({
  sessionId: { type: String, required: true, unique: true, index: true },
  userId: { type: String, index: true },
  prompt: { type: String, required: true },
  status: { type: String, enum: ['running', 'completed', 'failed', 'unknown'], default: 'running' },
  startedAt: { type: Date },
  endedAt: { type: Date },
  lastActivityAt: { type: Date },
  callIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Call' }],
}, { timestamps: true });

sessionSchema.index({ userId: 1, startedAt: -1 });

module.exports = mongoose.model('Session', sessionSchema);
