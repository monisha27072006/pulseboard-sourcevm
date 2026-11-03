const express = require('express');
const router = express.Router();
const Call = require('../models/Call');
const Session = require('../models/Session');
const ErrorLog = require('../models/ErrorLog');
const Alert = require('../models/Alert');
const { maskShield, maskText } = require('../middleware/mask');
const { optionalAuth, requireAuth } = require('../middleware/auth');
const { recordCallInSession } = require('../services/sessionTracking');
const { randomUUID } = require('crypto');

// Simple per-model pricing table for CostLens (USD per 1K tokens). Extend as needed.
const PRICING = {
  'gpt-4o': { prompt: 0.005, completion: 0.015 },
  'gpt-4o-mini': { prompt: 0.00015, completion: 0.0006 },
  'claude-sonnet-4-6': { prompt: 0.003, completion: 0.015 },
  'claude-opus-4': { prompt: 0.015, completion: 0.075 },
  default: { prompt: 0.001, completion: 0.002 },
};

function computeCost(model, promptTokens, completionTokens) {
  const rate = PRICING[model] || PRICING.default;
  return (promptTokens / 1000) * rate.prompt + (completionTokens / 1000) * rate.completion;
}

// POST /api/calls  - log a new LLM call (CallTrace)
router.post('/', optionalAuth, maskShield, async (req, res) => {
  let call;
  let sessionRecorded = false;
  try {
    const {
      prompt, response, model, provider, promptTokens, completionTokens, totalTokens,
      latencyMs, status = 'success', agentId, retryCount = 0, tags = [],
    } = req.body;
    const receivedAt = new Date();
    const ownerId = req.user ? String(req.user.id) : undefined;
    const requestedSessionId = req.body.sessionId;
    if (requestedSessionId != null
      && (typeof requestedSessionId !== 'string' || !requestedSessionId.trim() || requestedSessionId.length > 160)) {
      return res.status(400).json({ error: 'sessionId must be a non-empty string no longer than 160 characters' });
    }
    const sessionId = requestedSessionId?.trim() || `sess_${randomUUID()}`;

    if (typeof prompt !== 'string' || !prompt.trim() || typeof model !== 'string' || !model.trim()) {
      return res.status(400).json({ error: 'prompt and model are required' });
    }
    if (typeof status !== 'string' || !status.trim() || status.length > 40) {
      return res.status(400).json({ error: 'status must be a non-empty string no longer than 40 characters' });
    }
    for (const [field, value] of Object.entries({ promptTokens, completionTokens, totalTokens, latencyMs })) {
      if (value != null && (!Number.isFinite(value) || value < 0)) {
        return res.status(400).json({ error: `${field} must be a finite non-negative number` });
      }
    }

    const existingSession = await Session.findOne({ sessionId }).select('userId').lean();
    if (existingSession && String(existingSession.userId || '') !== String(ownerId || '')) {
      return res.status(403).json({ error: 'This session belongs to another user' });
    }

    const isRunning = ['pending', 'running', 'in_progress', 'in progress'].includes(status.trim().toLowerCase());
    const suppliedStartedAt = req.body.startedAt == null ? null : new Date(req.body.startedAt);
    if (req.body.startedAt != null && !Number.isFinite(suppliedStartedAt.getTime())) {
      return res.status(400).json({ error: 'startedAt must be a valid date' });
    }

    const computedTotalTokens = Number.isFinite(totalTokens)
      ? totalTokens
      : Number.isFinite(promptTokens) && Number.isFinite(completionTokens)
        ? promptTokens + completionTokens
        : undefined;
    const costUsd = Number.isFinite(promptTokens) && Number.isFinite(completionTokens)
      ? computeCost(model, promptTokens, completionTokens)
      : undefined;
    call = await Call.create({
      prompt: maskText(prompt), response: response == null ? response : maskText(response),
      errorMessage: req.body.errorMessage ? maskText(req.body.errorMessage) : undefined,
      model: model.trim(), provider, inputTokens: promptTokens, outputTokens: completionTokens,
      totalTokens: computedTotalTokens, latencyMs, costUsd, status: status.trim(), agentId, sessionId,
      userId: ownerId,
      startedAt: suppliedStartedAt || undefined,
      completedAt: isRunning ? undefined : receivedAt,
      retryCount, tags,
      requestId: req.body.requestId,
      systemPrompt: req.body.systemPrompt ? maskText(req.body.systemPrompt) : undefined,
      toolCalls: req.body.toolCalls,
      retrievedDocuments: req.body.retrievedDocuments,
      metadata: req.body.metadata,
    });
    await recordCallInSession(call, maskText(prompt));
    sessionRecorded = true;

    // TokenAlert: fire if a single call blows past a high threshold
    if (computedTotalTokens > 8000) {
      await Alert.create({
        type: 'token_alert', severity: 'warning',
        title: 'High token usage detected',
        message: `Call ${call._id} used ${computedTotalTokens} tokens (model: ${model})`,
        threshold: 8000, currentValue: computedTotalTokens, relatedModel: model,
      });
    }

    res.status(201).json(call);
  } catch (err) {
    console.error('Unable to record LLM call and session:', err.message);
    if (call && !sessionRecorded) {
      return res.status(500).json({ error: 'The LLM call was recorded but its session could not be updated' });
    }
    if (call) return res.status(500).json({ error: 'The LLM call and session were recorded, but a related alert could not be saved' });
    res.status(500).json({ error: err.message });
  }
});

// GET /api/calls - list with filters + pagination (CallTrace table view)
router.get('/', requireAuth, async (req, res) => {
  try {
    const { model, status, sessionId, page = 1, limit = 25, from, to } = req.query;
    const query = {};
    if (model) query.model = model;
    if (status) query.status = status;
    if (sessionId) query.sessionId = sessionId;
    if (from || to) {
      query.createdAt = {};
      if (from) query.createdAt.$gte = new Date(from);
      if (to) query.createdAt.$lte = new Date(to);
    }
    if (req.user.role !== 'admin') query.userId = String(req.user.id);

    const skip = (Number(page) - 1) * Number(limit);
    const [calls, total] = await Promise.all([
      Call.find(query).sort({ createdAt: -1 }).skip(skip).limit(Number(limit)),
      Call.countDocuments(query),
    ]);

    res.json({ data: calls, total, page: Number(page), pages: Math.ceil(total / limit) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/calls/:id - single call detail (ReplayCast source data)
router.get('/:id', requireAuth, async (req, res) => {
  try {
    const query = { _id: req.params.id };
    if (req.user.role !== 'admin') query.userId = String(req.user.id);
    const call = await Call.findOne(query);
    if (!call) return res.status(404).json({ error: 'Call not found' });
    res.json(call);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/calls/:id/retry - RetryLoop: re-attempt a failed call (bumps retryCount)
router.post('/:id/retry', async (req, res) => {
  try {
    const call = await Call.findById(req.params.id);
    if (!call) return res.status(404).json({ error: 'Call not found' });

    call.retryCount += 1;
    call.status = req.body.status || 'success';
    await call.save();

    res.json(call);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
