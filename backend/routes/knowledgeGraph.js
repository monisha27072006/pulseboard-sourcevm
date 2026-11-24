const express = require('express');
const mongoose = require('mongoose');
const KnowledgeGraph = require('../models/KnowledgeGraph');
const ChatMessage = require('../models/ChatMessage');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth);

function ownerId(req) {
  return req.user.id || req.user._id;
}

router.get('/', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const { conversationId, sessionId, messageId } = req.query;
  const limit = req.query.limit === undefined ? 250 : Number(req.query.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 250) {
    return res.status(400).json({ error: 'Limit must be an integer between 1 and 250' });
  }
  if (conversationId && !mongoose.isValidObjectId(conversationId)) {
    return res.status(400).json({ error: 'Invalid conversation ID' });
  }
  if (messageId && !mongoose.isValidObjectId(messageId)) {
    return res.status(400).json({ error: 'Invalid message ID' });
  }
  if (sessionId && (typeof sessionId !== 'string' || sessionId.length > 180)) {
    return res.status(400).json({ error: 'Invalid session ID' });
  }

  const query = { userId: ownerId(req) };
  if (conversationId) query.conversationId = conversationId;
  if (sessionId) query.sessionId = sessionId;
  if (messageId) query.messageId = messageId;

  try {
    const graphs = await KnowledgeGraph.find(query)
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
    const messages = await ChatMessage.find({
      _id: { $in: graphs.map((graph) => graph.messageId) },
      userId: ownerId(req),
    }).select('text status sessionId responses').lean();
    const messagesById = new Map(messages.map((message) => [String(message._id), {
      id: String(message._id),
      text: message.text,
      status: message.status,
      sessionId: message.sessionId,
      responses: message.responses,
    }]));
    return res.json({
      data: graphs.map((graph) => ({
        ...graph,
        message: messagesById.get(String(graph.messageId)) || null,
      })),
    });
  } catch (error) {
    console.error('Unable to load knowledge graphs:', error.message);
    return res.status(500).json({ error: 'Unable to load saved knowledge graphs' });
  }
});

module.exports = router;
