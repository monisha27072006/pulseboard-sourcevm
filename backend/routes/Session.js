const express = require('express');
const router = express.Router();
const Session = require('../models/Session');
const { callGemini, callGroq, callMistral, callCohere } = require('../services/providers');

const PROVIDERS = { gemini: callGemini, groq: callGroq, mistral: callMistral, cohere: callCohere };

// POST /api/sessions/run — group a real LLM call into a session with a step-by-step timeline
router.post('/run', async (req, res) => {
  const { prompt, provider = 'gemini' } = req.body;
  if (!prompt) return res.status(400).json({ error: 'prompt is required' });

  const callFn = PROVIDERS[provider];
  if (!callFn) return res.status(400).json({ error: `Unknown provider "${provider}"` });

  const sessionStart = Date.now();
  const steps = [
    {
      type: 'user_request',
      label: 'User Request',
      detail: prompt,
      durationMs: 0,
      status: 'success',
      at: new Date(sessionStart),
    },
  ];

  try {
    const result = await callFn(prompt);

    steps.push({
      type: 'llm_call',
      label: `LLM Call (${result.model})`,
      detail: result.response,
      durationMs: result.latencyMs,
      tokens: (result.inputTokens || 0) + (result.outputTokens || 0),
      status: 'success',
      at: new Date(),
    });

    steps.push({
      type: 'final_response',
      label: 'Final Response',
      detail: result.response,
      durationMs: 0,
      status: 'success',
      at: new Date(),
    });

    const session = await Session.create({
      prompt,
      provider,
      model: result.model,
      status: 'completed',
      durationMs: Date.now() - sessionStart,
      steps,
    });

    res.status(201).json(session);
  } catch (err) {
    steps.push({
      type: 'llm_call',
      label: `LLM Call (${provider})`,
      detail: err.message,
      durationMs: Date.now() - sessionStart,
      status: 'error',
      at: new Date(),
    });

    const session = await Session.create({
      prompt,
      provider,
      status: 'failed',
      durationMs: Date.now() - sessionStart,
      steps,
    });

    res.status(201).json(session);
  }
});

// GET /api/sessions — recent sessions, newest first
router.get('/', async (req, res) => {
  try {
    const sessions = await Session.find()
      .sort({ createdAt: -1 })
      .limit(50)
      .select('prompt provider model status durationMs createdAt steps');
    res.json(sessions.map((s) => ({
      id: s._id,
      prompt: s.prompt,
      provider: s.provider,
      model: s.model,
      status: s.status,
      durationMs: s.durationMs,
      stepCount: s.steps.length,
      createdAt: s.createdAt,
    })));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/sessions/:id — full detail with all steps
router.get('/:id', async (req, res) => {
  try {
    const session = await Session.findById(req.params.id);
    if (!session) return res.status(404).json({ error: 'Session not found' });
    res.json(session);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;