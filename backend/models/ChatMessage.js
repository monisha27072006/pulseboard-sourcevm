const mongoose = require('mongoose');

const attachmentSchema = new mongoose.Schema({
  id: { type: String, required: true },
  name: { type: String, required: true, maxlength: 180 },
  mimeType: { type: String, required: true, maxlength: 100 },
  kind: { type: String, enum: ['image', 'document', 'audio'], required: true },
  size: { type: Number, required: true, min: 0 },
  data: Buffer,
  extractedText: { type: String, maxlength: 50000 },
  transcript: { type: String, maxlength: 50000 },
}, { _id: false });

const responseSchema = new mongoose.Schema({
  provider: { type: String, enum: ['GPT', 'Claude', 'Gemini', 'Llama', 'Groq', 'Mistral', 'Cerebras', 'OpenRouter', 'Gemma', 'Qwen'], required: true },
  model: { type: String, required: true },
  route: String,
  status: { type: String, enum: ['pending', 'running', 'completed', 'failed'], default: 'pending' },
  response: { type: String, maxlength: 18000 },
  error: { type: String, maxlength: 500 },
  requestId: String,
  callId: { type: mongoose.Schema.Types.ObjectId, ref: 'Call' },
  trackingError: { type: String, maxlength: 300 },
  startedAt: Date,
  responseReceivedAt: Date,
  processingStartedAt: Date,
  firstTokenAt: Date,
  streaming: Boolean,
  errorAt: Date,
  completedAt: Date,
  latencyMs: Number,
  processingDurationMs: Number,
  inputTokens: Number,
  outputTokens: Number,
  costUsd: Number,
}, { _id: false });

const chatMessageSchema = new mongoose.Schema({
  conversationId: { type: mongoose.Schema.Types.ObjectId, ref: 'ChatConversation', required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  sessionId: { type: String, required: true, index: true },
  text: { type: String, required: true, maxlength: 12000 },
  attachments: { type: [attachmentSchema], default: [] },
  status: { type: String, enum: ['pending', 'running', 'completed', 'partially_completed', 'failed'], default: 'pending' },
  completedAt: Date,
  recommendation: { type: mongoose.Schema.Types.Mixed, default: null },
  responses: { type: [responseSchema], default: [] },
}, { timestamps: true });

chatMessageSchema.index({ conversationId: 1, userId: 1, createdAt: 1 });
chatMessageSchema.index({ userId: 1, text: 'text' });

module.exports = mongoose.model('ChatMessage', chatMessageSchema);
