const mongoose = require('mongoose');

const callSchema = new mongoose.Schema({
  requestId: { type: String, unique: true, sparse: true, index: true },
  provider: { type: String, required: true }, // 'openai' | 'anthropic' | 'gemini' | 'groq'
  model: { type: String, required: true },
  prompt: { type: String, required: true },
  systemPrompt: { type: String },
  response: { type: String },
  latencyMs: { type: Number },
  inputTokens: { type: Number },
  outputTokens: { type: Number },
  totalTokens: { type: Number },
  costUsd: { type: Number },
  status: { type: String, default: 'success', index: true },
  errorMessage: { type: String },
  sessionId: { type: String },
  startedAt: { type: Date },
  completedAt: { type: Date },
  userId: { type: String, index: true },
  toolCalls: { type: [mongoose.Schema.Types.Mixed], default: [] },
  retrievedDocuments: { type: [mongoose.Schema.Types.Mixed], default: [] },
  metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  createdAt: { type: Date, default: Date.now }
});

callSchema.pre('validate', function assignRequestId(next) {
  if (!this.requestId) this.requestId = `req_${this._id}`;
  next();
});

module.exports = mongoose.model('Call', callSchema);