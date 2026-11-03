const mongoose = require('mongoose');

const chatConversationSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  title: { type: String, required: true, maxlength: 120, default: 'New Chat' },
  lastPreview: { type: String, default: '' },
  lastMessageAt: { type: Date, default: Date.now, index: true },
}, { timestamps: true });

chatConversationSchema.index({ userId: 1, lastMessageAt: -1 });

module.exports = mongoose.model('ChatConversation', chatConversationSchema);
