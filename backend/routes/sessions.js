const express = require('express');
const Session = require('../models/Session');
const Call = require('../models/Call');
const User = require('../models/User');
const { requireAuth } = require('../middleware/auth');
const { isValidOwnerId, sessionDetail } = require('../services/sessionTracking');

const router = express.Router();
router.use(requireAuth);

function sessionQueryForUser(req) {
  return req.user.role === 'admin' ? {} : { userId: String(req.user.id) };
}

async function getSessionUser(userId) {
  if (!isValidOwnerId(userId)) return null;
  return User.findById(userId).select('name email').lean();
}

router.get('/', async (req, res) => {
  try {
    const sessions = await Session.find(sessionQueryForUser(req))
      .sort({ startedAt: -1, createdAt: -1 })
      .limit(100)
      .lean();
    if (!sessions.length) return res.json({ data: [] });

    const callIds = sessions.flatMap((session) => session.callIds || []);
    const callQuery = { _id: { $in: callIds } };
    if (req.user.role !== 'admin') callQuery.userId = String(req.user.id);
    const [calls, users] = await Promise.all([
      Call.find(callQuery).sort({ createdAt: 1 }).lean(),
      User.find({
        _id: { $in: sessions.map((session) => session.userId).filter(isValidOwnerId) },
      }).select('name email').lean(),
    ]);
    const callsById = new Map(calls.map((call) => [String(call._id), call]));
    const usersById = new Map(users.map((user) => [String(user._id), user]));
    const data = sessions.map((session) => {
      const linkedCalls = (session.callIds || [])
        .map((id) => callsById.get(String(id)))
        .filter(Boolean);
      return sessionDetail(session, linkedCalls, usersById.get(String(session.userId)) || null);
    }).filter((session) => session.llmCallCount > 0);
    res.json({ data });
  } catch (error) {
    console.error('Unable to load sessions:', error.message);
    res.status(500).json({ error: 'Unable to load session records' });
  }
});

router.get('/:sessionId', async (req, res) => {
  try {
    if (typeof req.params.sessionId !== 'string' || req.params.sessionId.length > 160) {
      return res.status(400).json({ error: 'Invalid session ID' });
    }
    const session = await Session.findOne({
      sessionId: req.params.sessionId,
      ...sessionQueryForUser(req),
    }).lean();
    if (!session) return res.status(404).json({ error: 'Session not found or not accessible' });

    const callQuery = { _id: { $in: session.callIds || [] } };
    if (req.user.role !== 'admin') callQuery.userId = String(req.user.id);
    const [calls, user] = await Promise.all([
      Call.find(callQuery).sort({ createdAt: 1 }).lean(),
      getSessionUser(session.userId),
    ]);
    if (!calls.length) return res.status(404).json({ error: 'No linked LLM calls were found for this session' });
    res.json({ data: sessionDetail(session, calls, user) });
  } catch (error) {
    console.error('Unable to load session replay:', error.message);
    res.status(500).json({ error: 'Unable to load session replay' });
  }
});

module.exports = router;
