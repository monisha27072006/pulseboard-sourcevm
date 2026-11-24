const mongoose = require('mongoose');

const evidenceSchema = new mongoose.Schema({
  provider: { type: String, enum: ['Gemini', 'Groq', 'Qwen', 'OpenRouter'], required: true },
  model: { type: String, maxlength: 160 },
  excerpt: { type: String, required: true, maxlength: 500 },
  prompt: { type: String, maxlength: 12000 },
  conversationId: String,
  messageId: String,
  sessionId: String,
  responseReceivedAt: Date,
  extractedAt: { type: Date, required: true },
}, { _id: false });

const entitySchema = new mongoose.Schema({
  id: { type: String, required: true, maxlength: 120 },
  name: { type: String, required: true, maxlength: 120 },
  normalizedName: { type: String, required: true, maxlength: 120 },
  category: { type: String, enum: ['technology', 'person', 'organization', 'location', 'concept', 'other'], required: true },
  description: { type: String, maxlength: 500 },
  sources: { type: [evidenceSchema], default: [] },
}, { _id: false });

const relationshipSchema = new mongoose.Schema({
  id: { type: String, required: true, maxlength: 120 },
  sourceId: { type: String, required: true, maxlength: 120 },
  targetId: { type: String, required: true, maxlength: 120 },
  type: { type: String, enum: ['uses', 'depends on', 'belongs to', 'causes', 'supports', 'related to', 'includes', 'built with'], required: true },
  polarity: { type: String, enum: ['positive', 'negative'], default: 'positive' },
  evidence: { type: [evidenceSchema], default: [] },
}, { _id: false });

const conflictClaimSchema = new mongoose.Schema({
  polarity: { type: String, enum: ['positive', 'negative'], required: true },
  provider: { type: String, enum: ['Gemini', 'Groq', 'Qwen', 'OpenRouter'], required: true },
  model: String,
  excerpt: { type: String, required: true, maxlength: 500 },
  prompt: String,
  sessionId: String,
}, { _id: false });

const conflictSchema = new mongoose.Schema({
  id: { type: String, required: true },
  claimKey: { type: String, required: true },
  status: { type: String, enum: ['review'], default: 'review' },
  claims: { type: [conflictClaimSchema], validate: (claims) => claims.length === 2 },
}, { _id: false });

const knowledgeGraphSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  conversationId: { type: mongoose.Schema.Types.ObjectId, ref: 'ChatConversation', required: true, index: true },
  messageId: { type: mongoose.Schema.Types.ObjectId, ref: 'ChatMessage', required: true },
  sessionId: { type: String, required: true, index: true },
  prompt: { type: String, required: true, maxlength: 12000 },
  createdAt: { type: Date, required: true },
  extractedAt: { type: Date, required: true },
  extractionVersion: { type: Number, required: true },
  status: { type: String, enum: ['ready', 'empty'], required: true },
  entities: { type: [entitySchema], default: [] },
  relationships: { type: [relationshipSchema], default: [] },
  conflicts: { type: [conflictSchema], default: [] },
}, { timestamps: true });

knowledgeGraphSchema.index({ userId: 1, messageId: 1 }, { unique: true });
knowledgeGraphSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model('KnowledgeGraph', knowledgeGraphSchema);
