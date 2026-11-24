const mongoose = require('mongoose');
const Session = require('../models/Session');
const Call = require('../models/Call');

const SUCCESS_STATUSES = new Set(['success', 'successful', 'completed', 'complete', 'succeeded']);
const FAILED_STATUSES = new Set(['failed', 'failure', 'error', 'timeout', 'timed_out', 'rate_limited', 'rate limited']);
const RUNNING_STATUSES = new Set(['pending', 'running', 'in_progress', 'in progress']);

function executionStatus(value) {
  const status = String(value || '').trim().toLowerCase();
  if (SUCCESS_STATUSES.has(status)) return 'completed';
  if (FAILED_STATUSES.has(status)) return 'failed';
  if (RUNNING_STATUSES.has(status)) return 'running';
  return 'unknown';
}

function summarizeExecution(calls) {
  if (!calls.length) return 'unknown';
  const statuses = calls.map((call) => executionStatus(call.status));
  if (statuses.includes('running')) return 'running';
  if (statuses.includes('failed')) return 'failed';
  if (statuses.every((status) => status === 'completed')) return 'completed';
  return 'unknown';
}

function toDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

function getSessionTiming(calls) {
  const starts = calls.map((call) => toDate(call.startedAt)).filter(Boolean);
  const ends = calls.map((call) => toDate(call.completedAt || call.createdAt)).filter(Boolean);
  const startedAt = starts.length ? new Date(Math.min(...starts.map((date) => date.getTime()))) : null;
  const status = summarizeExecution(calls);
  const endedAt = status === 'running'
    ? null
    : ends.length ? new Date(Math.max(...ends.map((date) => date.getTime()))) : null;
  const durationMs = startedAt && (endedAt || status === 'running')
    ? Math.max(0, (endedAt || new Date()).getTime() - startedAt.getTime())
    : null;
  return { startedAt, endedAt, status, durationMs };
}

async function recordCallInSession(call, prompt) {
  const ownerId = call.userId ? String(call.userId) : undefined;
  const callQuery = { sessionId: call.sessionId };
  if (ownerId) callQuery.userId = ownerId;
  else callQuery.userId = { $exists: false };
  const calls = await Call.find(callQuery).lean();
  const timing = getSessionTiming(calls);
  const update = {
    $setOnInsert: {
      sessionId: call.sessionId,
      userId: ownerId,
      prompt,
    },
    $set: {
      status: timing.status,
      startedAt: timing.startedAt,
      endedAt: timing.endedAt,
      lastActivityAt: call.completedAt || call.createdAt,
    },
    $addToSet: { callIds: call._id },
  };
  try {
    return await Session.findOneAndUpdate(
      { sessionId: call.sessionId },
      update,
      { upsert: true, new: true, runValidators: true },
    );
  } catch (error) {
    if (error?.code !== 11000) throw error;
    return Session.findOneAndUpdate(
      { sessionId: call.sessionId },
      update,
      { new: true, runValidators: true },
    );
  }
}

function tokenTotals(calls) {
  function sumField(field) {
    const values = calls.map((call) => call[field]).filter((value) => Number.isFinite(value) && value >= 0);
    return {
      total: values.length ? values.reduce((sum, value) => sum + value, 0) : null,
      reportedCalls: values.length,
      complete: values.length === calls.length && calls.length > 0,
    };
  }

  const input = sumField('inputTokens');
  const output = sumField('outputTokens');
  const totals = calls.map((call) => {
    if (Number.isFinite(call.totalTokens) && call.totalTokens >= 0) return call.totalTokens;
    if (Number.isFinite(call.inputTokens) && Number.isFinite(call.outputTokens)) {
      return call.inputTokens + call.outputTokens;
    }
    return null;
  }).filter((value) => value !== null);

  return {
    input,
    output,
    total: {
      total: totals.length ? totals.reduce((sum, value) => sum + value, 0) : null,
      reportedCalls: totals.length,
      complete: totals.length === calls.length && calls.length > 0,
    },
  };
}

function callSummary(call) {
  const status = executionStatus(call.status);
  const tools = Array.isArray(call.toolCalls) ? call.toolCalls : [];
  return {
    id: String(call._id),
    requestId: call.requestId || null,
    prompt: call.prompt,
    systemPrompt: call.systemPrompt || null,
    response: call.response || null,
    model: call.model,
    provider: call.provider || null,
    status,
    recordedStatus: call.status || null,
    errorMessage: call.errorMessage || null,
    latencyMs: Number.isFinite(call.latencyMs) ? call.latencyMs : null,
    inputTokens: Number.isFinite(call.inputTokens) ? call.inputTokens : null,
    outputTokens: Number.isFinite(call.outputTokens) ? call.outputTokens : null,
    totalTokens: Number.isFinite(call.totalTokens)
      ? call.totalTokens
      : Number.isFinite(call.inputTokens) && Number.isFinite(call.outputTokens)
        ? call.inputTokens + call.outputTokens
        : null,
    startedAt: toDate(call.startedAt)?.toISOString() || null,
    completedAt: toDate(call.completedAt || call.createdAt)?.toISOString() || null,
    toolCalls: tools.map((tool, index) => ({
      id: String(tool._id || `${call._id}-tool-${index}`),
      name: tool.name || tool.toolName || tool.function?.name || 'Tool execution',
      status: executionStatus(tool.status || (tool.error ? 'failed' : '')),
      detail: tool.error || tool.output || tool.result || tool.toolOutput || '',
      input: tool.input || tool.arguments || tool.toolInput || null,
      errorMessage: tool.error || tool.errorMessage || null,
      durationMs: Number.isFinite(tool.durationMs) ? tool.durationMs
        : Number.isFinite(tool.latencyMs) ? tool.latencyMs : null,
      at: toDate(tool.at || tool.timestamp || tool.createdAt)?.toISOString() || null,
    })),
  };
}

function sessionEvents(calls) {
  const events = [];
  calls.forEach((call, callIndex) => {
    const summary = callSummary(call);
    if (summary.prompt) {
      events.push({
        id: `${summary.id}-request`,
        type: 'user_request',
        label: 'User request',
        detail: summary.prompt,
        status: 'completed',
        at: summary.startedAt,
        order: callIndex * 100,
        requestId: summary.requestId,
      });
    }
    summary.toolCalls.forEach((tool, toolIndex) => {
      events.push({
        id: tool.id,
        type: 'tool_call',
        label: tool.name,
        detail: typeof tool.detail === 'string' ? tool.detail : tool.detail ? JSON.stringify(tool.detail) : '',
        input: tool.input,
        errorMessage: tool.errorMessage,
        status: tool.status,
        at: tool.at,
        order: callIndex * 100 + toolIndex + 1,
        requestId: summary.requestId,
        durationMs: tool.durationMs,
      });
    });
    events.push({
      id: `${summary.id}-llm`,
      type: 'llm_call',
      label: `${summary.provider || 'LLM'} · ${summary.model}`,
      detail: summary.errorMessage || '',
      errorMessage: summary.errorMessage,
      status: summary.status,
      at: summary.completedAt,
      order: callIndex * 100 + 90,
      requestId: summary.requestId,
      callId: summary.id,
      latencyMs: summary.latencyMs,
      inputTokens: summary.inputTokens,
      outputTokens: summary.outputTokens,
    });
    if (summary.response) {
      events.push({
        id: `${summary.id}-response`,
        type: 'final_response',
        label: 'Model response',
        detail: summary.response,
        status: summary.status,
        at: summary.completedAt,
        order: callIndex * 100 + 99,
        requestId: summary.requestId,
        callId: summary.id,
      });
    }
  });
  return events.sort((left, right) => {
    if (left.at && right.at) return new Date(left.at) - new Date(right.at) || left.order - right.order;
    if (left.at) return -1;
    if (right.at) return 1;
    return left.order - right.order;
  });
}

function sessionDetail(session, calls, user) {
  const timing = getSessionTiming(calls);
  const tokenUsage = tokenTotals(calls);
  return {
    sessionId: session.sessionId,
    createdAt: toDate(session.createdAt)?.toISOString() || null,
    user: user ? { id: String(user._id), name: user.name, email: user.email } : null,
    prompt: session.prompt || calls[0]?.prompt || null,
    status: timing.status,
    startedAt: timing.startedAt?.toISOString() || null,
    endedAt: timing.endedAt?.toISOString() || null,
    durationMs: timing.durationMs,
    lastActivityAt: calls.map((call) => toDate(call.completedAt || call.createdAt)).filter(Boolean)
      .sort((a, b) => b - a)[0]?.toISOString() || null,
    llmCallCount: calls.length,
    toolCallCount: calls.reduce((sum, call) => sum + (Array.isArray(call.toolCalls) ? call.toolCalls.length : 0), 0),
    tokenUsage,
    calls: calls.map(callSummary),
    events: sessionEvents(calls),
  };
}

function isValidOwnerId(userId) {
  return Boolean(userId && mongoose.Types.ObjectId.isValid(userId));
}

module.exports = {
  executionStatus,
  getSessionTiming,
  isValidOwnerId,
  recordCallInSession,
  sessionDetail,
  summarizeExecution,
  tokenTotals,
};
