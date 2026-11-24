const express = require('express');
const router = express.Router();
const Call = require('../models/Call');
const { CHAT_PROVIDERS } = require('../services/chatProviders');
const { callProvider } = require('../services/providers');
const { requireAuth } = require('../middleware/auth');

router.post('/compare', requireAuth, async (req, res) => {
  const { prompt } = req.body || {};
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 20000) {
    return res.status(400).json({ error: 'Provide a prompt between 1 and 20000 characters.' });
  }

  const providerFns = CHAT_PROVIDERS.map(({ name }) => ({
    fn: (value) => callProvider(name, value),
    name,
  }));

  const results = await Promise.allSettled(providerFns.map(p => p.fn(prompt.trim())));

  const saved = await Promise.all(results.map(async (result, i) => {
    const { name } = providerFns[i];
    const model = CHAT_PROVIDERS.find((provider) => provider.name === name)?.model || name;
    let callDoc;
    if (result.status === 'fulfilled') {
      const { inputTokens, outputTokens, costUsd, ...rest } = result.value;
      callDoc = new Call({
        ...rest,
        inputTokens,
        outputTokens,
        totalTokens: Number.isInteger(inputTokens) && Number.isInteger(outputTokens)
          ? inputTokens + outputTokens : undefined,
        costUsd,
        prompt: prompt.trim(),
        status: 'success',
        userId: String(req.user.id),
      });
    } else {
      callDoc = new Call({
        provider: name,
        model,
        prompt: prompt.trim(),
        status: 'error',
        errorMessage: result.reason?.message || 'Provider request failed.',
        userId: String(req.user.id),
      });
    }
    await callDoc.save();
    return callDoc;
  }));

  res.json(saved);
});

router.get('/history', requireAuth, async (req, res) => {
  try {
    const query = req.user.role === 'admin' ? {} : { userId: String(req.user.id) };
    const calls = await Call.find(query).sort({ createdAt: -1 }).limit(50).lean();
    res.json(calls);
  } catch (error) {
    console.error('Unable to load model comparison history:', error.message);
    res.status(500).json({ error: 'Unable to load model comparison history.' });
  }
});

module.exports = router;