require('dotenv').config();
const mongoose = require('mongoose');
const Call = require('../models/Call');
const ErrorLog = require('../models/ErrorLog');
const Agent = require('../models/Agent');
const Alert = require('../models/Alert');
const User = require('../models/User');

const MODELS = ['gpt-4o', 'gpt-4o-mini', 'claude-sonnet-4-6', 'claude-opus-4'];
const STATUSES = ['success', 'success', 'success', 'success', 'failed', 'timeout', 'rate_limited'];
const ERROR_TYPES = ['timeout', 'rate_limit', 'exception', 'api_error'];

function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}
function randDate(daysBack) {
  return new Date(Date.now() - randInt(0, daysBack) * 24 * 60 * 60 * 1000 - randInt(0, 86400000));
}

const PRICING = {
  'gpt-4o': { prompt: 0.005, completion: 0.015 },
  'gpt-4o-mini': { prompt: 0.00015, completion: 0.0006 },
  'claude-sonnet-4-6': { prompt: 0.003, completion: 0.015 },
  'claude-opus-4': { prompt: 0.015, completion: 0.075 },
};

async function seed() {
  await mongoose.connect(process.env.MONGO_URI);
  console.log('Connected. Clearing existing demo collections...');
  await Promise.all([Call.deleteMany({}), ErrorLog.deleteMany({}), Agent.deleteMany({}), Alert.deleteMany({})]);

  const existingAdmin = await User.findOne({ email: 'admin@pulseboard.dev' });
  if (!existingAdmin) {
    await User.create({ name: 'Admin', email: 'admin@pulseboard.dev', password: 'admin123', role: 'admin' });
    console.log('Created default admin user -> admin@pulseboard.dev / admin123 (change this password)');
  }

  const calls = [];
  for (let i = 0; i < 400; i++) {
    const model = MODELS[randInt(0, MODELS.length - 1)];
    const status = STATUSES[randInt(0, STATUSES.length - 1)];
    const promptTokens = randInt(50, 2000);
    const completionTokens = randInt(50, 1500);
    const rate = PRICING[model];
    const costUsd = (promptTokens / 1000) * rate.prompt + (completionTokens / 1000) * rate.completion;

    calls.push({
      prompt: `Sample prompt #${i} for ${model}`,
      response: status === 'success' ? `Sample response #${i}` : '',
      model,
      provider: model.startsWith('gpt') ? 'openai' : 'anthropic',
      promptTokens,
      completionTokens,
      totalTokens: promptTokens + completionTokens,
      latencyMs: randInt(150, 4000),
      costUsd,
      status,
      sessionId: `session-${randInt(1, 40)}`,
      retryCount: status === 'success' ? 0 : randInt(0, 2),
      createdAt: randDate(30),
    });
  }
  await Call.insertMany(calls);
  console.log(`Inserted ${calls.length} calls`);

  const errors = [];
  for (let i = 0; i < 60; i++) {
    errors.push({
      errorType: ERROR_TYPES[randInt(0, ERROR_TYPES.length - 1)],
      message: `Simulated error #${i}`,
      model: MODELS[randInt(0, MODELS.length - 1)],
      statusCode: [408, 429, 500, 502][randInt(0, 3)],
      resolved: Math.random() > 0.6,
      createdAt: randDate(30),
    });
  }
  await ErrorLog.insertMany(errors);
  console.log(`Inserted ${errors.length} error logs`);

  const agents = [];
  for (let i = 0; i < 15; i++) {
    agents.push({
      name: `Research Agent ${i + 1}`,
      goal: 'Summarize recent papers and draft a report',
      status: ['completed', 'completed', 'running', 'failed'][randInt(0, 3)],
      steps: [
        { type: 'thought', content: 'Planning the research approach', order: 0 },
        { type: 'tool_call', content: 'Calling web search', toolName: 'web_search', order: 1, durationMs: randInt(200, 900) },
        { type: 'observation', content: 'Reviewed search results', order: 2 },
        { type: 'final', content: 'Draft complete', order: 3 },
      ],
      totalTokens: randInt(1000, 8000),
      totalCostUsd: Number((Math.random() * 0.5).toFixed(4)),
      durationMs: randInt(2000, 20000),
      sessionId: `session-${randInt(1, 40)}`,
      createdAt: randDate(30),
    });
  }
  await Agent.insertMany(agents);
  console.log(`Inserted ${agents.length} agent runs`);

  await Alert.insertMany([
    { type: 'budget_alert', severity: 'critical', title: 'Monthly budget threshold reached', message: 'Total spend has crossed 80% of the configured monthly budget', threshold: 80, currentValue: 84 },
    { type: 'uptime_alert', severity: 'warning', title: 'Elevated latency on claude-opus-4', message: 'Average latency is 40% above the 7-day baseline', threshold: 40, currentValue: 52, relatedModel: 'claude-opus-4' },
    { type: 'fail_watch', severity: 'critical', title: 'Repeated failures detected', message: '6 errors for model "gpt-4o" in the last 10 minutes', threshold: 5, currentValue: 6, relatedModel: 'gpt-4o' },
  ]);
  console.log('Inserted demo alerts');

  console.log('Seed complete.');
  process.exit(0);
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
