const test = require('node:test');
const assert = require('node:assert/strict');
const {
  CHAT_PROVIDERS, OPENROUTER_FALLBACK_MODELS, chatCompletionPayload,
} = require('../services/chatProviders');
const {
  classifyPrompt,
  finalizeRecommendation,
  rankedCandidates,
} = require('../services/modelRouter');

test('classifies representative prompt tasks without a fixed default model', () => {
  assert.equal(classifyPrompt('Debug this Python function').category, 'coding');
  assert.equal(classifyPrompt('Calculate 13 * 17').category, 'mathematics');
  assert.equal(classifyPrompt('Summarize these notes').category, 'summarization');
  assert.equal(classifyPrompt('Write a poem about rain').category, 'creative writing');
  assert.equal(classifyPrompt('Compare these two arguments').category, 'reasoning');
  assert.equal(classifyPrompt('What is the capital of Japan?').category, 'general knowledge');
});

test('ranks available code-capable models using task fit and recorded performance', () => {
  const originalEnvironment = Object.fromEntries(CHAT_PROVIDERS.map(({ key }) => [key, process.env[key]]));
  CHAT_PROVIDERS.forEach(({ key }) => { process.env[key] = 'configured-for-test'; });
  try {
    const ranked = rankedCandidates({
      prompt: 'Debug this function',
      calls: [
        { provider: 'groq', status: 'success', latencyMs: 900 },
        { provider: 'groq', status: 'success', latencyMs: 1100 },
        { provider: 'qwen', status: 'failed' },
      ],
    });
    assert.equal(ranked[0].provider.name, 'Groq');
    assert.equal(ranked[0].performance.sampleSize, 2);
    assert.equal(ranked[0].performance.successRate, 1);
    assert.notEqual(ranked[0].provider.name, 'Gemini');
  } finally {
    CHAT_PROVIDERS.forEach(({ key }) => {
      if (originalEnvironment[key] === undefined) delete process.env[key];
      else process.env[key] = originalEnvironment[key];
    });
  }
});

test('allows prompt category to change the recommendation', () => {
  const originalEnvironment = Object.fromEntries(CHAT_PROVIDERS.map(({ key }) => [key, process.env[key]]));
  CHAT_PROVIDERS.forEach(({ key }) => { process.env[key] = 'configured-for-test'; });
  try {
    const coding = rankedCandidates({ prompt: 'Write a JavaScript function' })[0].provider.name;
    const creative = rankedCandidates({ prompt: 'Write a poem about rain' })[0].provider.name;
    assert.notEqual(coding, creative);
  } finally {
    CHAT_PROVIDERS.forEach(({ key }) => {
      if (originalEnvironment[key] === undefined) delete process.env[key];
      else process.env[key] = originalEnvironment[key];
    });
  }
});

test('limits image prompts to providers whose configured profile supports images', () => {
  const originalEnvironment = Object.fromEntries(CHAT_PROVIDERS.map(({ key }) => [key, process.env[key]]));
  CHAT_PROVIDERS.forEach(({ key }) => { process.env[key] = 'configured-for-test'; });
  try {
    const ranked = rankedCandidates({ prompt: 'Describe this picture', hasImages: true });
    assert.equal(ranked.filter((candidate) => candidate.available).length, 1);
    assert.equal(ranked.find((candidate) => candidate.available).provider.name, 'Gemini');
  } finally {
    CHAT_PROVIDERS.forEach(({ key }) => {
      if (originalEnvironment[key] === undefined) delete process.env[key];
      else process.env[key] = originalEnvironment[key];
    });
  }
});

test('selects a successful participating fallback when the recommendation fails', () => {
  const recommendation = {
    taskCategory: 'Programming and code',
    recommendedProvider: 'Qwen',
    selectedProvider: 'Qwen',
    selectionStatus: 'recommended',
    performance: {
      Groq: { sampleSize: 4, successRate: 0.75, averageLatencyMs: 1200 },
      Qwen: { sampleSize: 4, successRate: 0.9, averageLatencyMs: 1400 },
    },
  };
  const finalized = finalizeRecommendation(recommendation, [
    { provider: 'Qwen', status: 'failed', error: 'HTTP 429 quota reached' },
    { provider: 'Groq', status: 'completed', response: 'Working response' },
    { provider: 'Gemini', status: 'failed', error: 'Unavailable' },
  ]);
  assert.equal(finalized.recommendedProvider, 'Qwen');
  assert.equal(finalized.selectedProvider, 'Groq');
  assert.equal(finalized.selectionStatus, 'fallback');
  assert.match(finalized.fallbackReason, /Qwen failed/);
});

test('retains the failed recommendation when no model returned a response', () => {
  const recommendation = { recommendedProvider: 'Groq', selectedProvider: 'Groq' };
  const finalized = finalizeRecommendation(recommendation, [
    { provider: 'Groq', status: 'failed', error: 'HTTP 429' },
  ]);
  assert.equal(finalized.selectedProvider, 'Groq');
  assert.equal(finalized.selectionStatus, 'failed');
  assert.match(finalized.fallbackReason, /no other participating model succeeded/);
});

test('uses a valid free OpenRouter model for the fourth provider', () => {
  const openRouter = CHAT_PROVIDERS.find(({ name }) => name === 'OpenRouter');
  assert.equal(openRouter.model, process.env.OPENROUTER_CHAT_MODEL === 'baidu/ernie-5.5-flash-preview:free'
    ? 'google/gemma-4-26b-a4b-it:free'
    : process.env.OPENROUTER_CHAT_MODEL || 'google/gemma-4-26b-a4b-it:free');
  assert.match(openRouter.model, /:free$/);
  assert.ok(OPENROUTER_FALLBACK_MODELS.length > 0);
  assert.ok(OPENROUTER_FALLBACK_MODELS.every((model) => model.endsWith(':free')));
  const payload = chatCompletionPayload(openRouter, 'Hello', 100);
  assert.deepEqual(payload.models, [openRouter.model, ...OPENROUTER_FALLBACK_MODELS]);
  assert.equal(chatCompletionPayload(CHAT_PROVIDERS[0], 'Hello', 100).models, undefined);
});
