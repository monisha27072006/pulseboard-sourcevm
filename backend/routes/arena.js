const express = require('express');
const router = express.Router();
const Call = require('../models/Call');
const { callGemini, callGroq, callMistral, callCohere } = require('../services/providers');

// Rough per-1M-token USD pricing for CostLens — extend this with real provider rates as needed.
// All 4 current providers are on free tiers, so this is $0 across the board for now.
const PRICING = {
  gemini: { in: 0, out: 0 },
  groq: { in: 0, out: 0 },
  mistral: { in: 0, out: 0 },
  cohere: { in: 0, out: 0 },
};

function computeCost(provider, inputTokens = 0, outputTokens = 0) {
  const rate = PRICING[provider] || { in: 0, out: 0 };
  return (inputTokens / 1_000_000) * rate.in + (outputTokens / 1_000_000) * rate.out;
}

router.post('/compare', async (req, res) => {
  const { prompt } = req.body;
  if (!prompt) return res.status(400).json({ error: 'prompt is required' });

  const providerFns = [
    { fn: callGemini, name: 'gemini', model: 'gemini-3.6-flash' },
    { fn: callGroq, name: 'groq', model: 'openai/gpt-oss-120b' },
    { fn: callMistral, name: 'mistral', model: 'mistral-small-latest' },
    { fn: callCohere, name: 'cohere', model: 'command-a-03-2025' }
  ];

  const results = await Promise.allSettled(providerFns.map(p => p.fn(prompt)));

  const saved = await Promise.all(results.map(async (result, i) => {
    const { name, model } = providerFns[i];
    let callDoc;
    if (result.status === 'fulfilled') {
      const { inputTokens = 0, outputTokens = 0, ...rest } = result.value;
      callDoc = new Call({
        ...rest,
        inputTokens,
        outputTokens,
        totalTokens: inputTokens + outputTokens,
        costUsd: computeCost(name, inputTokens, outputTokens),
        prompt,
        status: 'success'
      });
    } else {
      callDoc = new Call({
        provider: name,
        model,
        prompt,
        status: 'error',
        errorMessage: result.reason?.message || 'Unknown error'
      });
    }
    await callDoc.save();
    return callDoc;
  }));

  res.json(saved);
});

router.get('/history', async (req, res) => {
  const calls = await Call.find().sort({ createdAt: -1 }).limit(50);
  res.json(calls);
});

module.exports = router;