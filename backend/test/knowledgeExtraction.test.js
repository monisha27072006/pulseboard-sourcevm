const test = require('node:test');
const assert = require('node:assert/strict');
const { extractKnowledge } = require('../services/knowledgeExtraction');

function response(provider, text, status = 'completed') {
  return {
    provider,
    model: `${provider}-model`,
    status,
    response: text,
    responseReceivedAt: new Date('2026-11-12T10:00:00.000Z'),
  };
}

test('merges repeated entities across models and retains exact supporting evidence', () => {
  const graph = extractKnowledge({
    prompt: 'Explain React',
    conversationId: 'conversation-id',
    messageId: 'message-id',
    sessionId: 'session-id',
    createdAt: new Date('2026-11-12T09:00:00.000Z'),
    responses: [
      response('Gemini', 'React uses JavaScript to build interactive interfaces.'),
      response('Groq', 'React uses JavaScript for component-based user interfaces.'),
      response('Qwen', '', 'failed'),
      response('Unknown', 'React uses JavaScript.'),
    ],
  });

  const react = graph.entities.find((entity) => entity.normalizedName === 'react');
  const javascript = graph.entities.find((entity) => entity.normalizedName === 'javascript');
  assert.ok(react);
  assert.ok(javascript);
  assert.deepEqual(new Set(react.sources.map((source) => source.provider)), new Set(['Gemini', 'Groq']));
  assert.equal(graph.relationships.length, 2);
  assert.ok(graph.relationships.every((relationship) => relationship.type === 'uses'));
  assert.ok(react.sources.every((source) => source.excerpt.includes('React uses JavaScript')));
  assert.equal(graph.status, 'ready');
});

test('flags only explicit positive and negative versions of the same cross-model claim', () => {
  const graph = extractKnowledge({
    prompt: 'Does React use JavaScript?',
    conversationId: 'conversation-id',
    messageId: 'message-id',
    sessionId: 'session-id',
    responses: [
      response('Gemini', 'React uses JavaScript in the browser.'),
      response('Qwen', 'React does not use JavaScript in the browser.'),
      response('Groq', 'React uses Python for a server example.'),
    ],
  });

  assert.equal(graph.conflicts.length, 1);
  assert.equal(graph.conflicts[0].status, 'review');
  assert.deepEqual(new Set(graph.conflicts[0].claims.map((claim) => claim.provider)), new Set(['Gemini', 'Qwen']));
  assert.ok(graph.conflicts[0].claims.every((claim) => claim.excerpt));
});

test('returns a real empty snapshot when only failed or empty responses exist', () => {
  const graph = extractKnowledge({
    prompt: 'Explain a topic',
    conversationId: 'conversation-id',
    messageId: 'message-id',
    sessionId: 'session-id',
    responses: [
      response('Gemini', 'Provider failed.', 'failed'),
      response('Groq', '   '),
    ],
  });
  assert.equal(graph.status, 'empty');
  assert.deepEqual(graph.entities, []);
  assert.deepEqual(graph.relationships, []);
});
