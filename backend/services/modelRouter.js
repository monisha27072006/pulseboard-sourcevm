const Call = require('../models/Call');
const { CHAT_PROVIDERS } = require('./chatProviders');

const HISTORY_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const RATE_LIMIT_COOLDOWN_MS = 60 * 1000;

const TASKS = [
  {
    category: 'coding',
    patterns: [/\b(code|coding|program|programming|debug|bug|function|algorithm|api|sql|javascript|typescript|python|html|css|react|node\.?js|compile|stack trace)\b/i],
  },
  {
    category: 'mathematics',
    patterns: [/\b(math|mathematics|calculate|calculation|equation|solve|algebra|geometry|integral|derivative|probability|statistics|prove that)\b/i, /(?:\d+\s*[+\-*/=]\s*\d+)/],
  },
  {
    category: 'summarization',
    patterns: [/\b(summarize|summarise|summary|key points|tl;dr|condense|in brief|main ideas)\b/i],
  },
  {
    category: 'creative writing',
    patterns: [/\b(write a (story|poem|song|script)|creative writing|brainstorm|imagine|fiction|poem|storytelling)\b/i],
  },
  {
    category: 'reasoning',
    patterns: [/\b(reason|reasoning|analy[sz]e|analysis|compare|evaluate|trade-?offs|deduce|logic|step by step|why does|how would)\b/i],
  },
];

const TASK_LABELS = {
  coding: 'Programming and code',
  mathematics: 'Mathematics',
  summarization: 'Summarization',
  'creative writing': 'Creative writing',
  reasoning: 'Reasoning and analysis',
  'general knowledge': 'General knowledge',
};

const CAPABILITY_PROFILES = {
  Gemini: {
    categories: ['general knowledge', 'reasoning', 'summarization', 'creative writing'],
    supportsImages: true,
    description: 'General-purpose text generation and image-input support',
  },
  Groq: {
    categories: ['coding', 'mathematics', 'reasoning', 'general knowledge', 'summarization'],
    supportsImages: false,
    description: 'GPT-OSS text model; routing profile covers code, math, and reasoning prompts',
  },
  Qwen: {
    categories: ['coding', 'mathematics', 'reasoning', 'general knowledge'],
    supportsImages: false,
    description: 'Qwen text model; routing profile covers code, math, and reasoning prompts',
  },
  OpenRouter: {
    categories: ['general knowledge', 'summarization', 'creative writing', 'reasoning'],
    supportsImages: false,
    description: 'Configured OpenRouter free text model',
  },
};

function classifyPrompt(prompt) {
  for (const task of TASKS) {
    if (task.patterns.some((pattern) => pattern.test(prompt))) {
      return { category: task.category, label: TASK_LABELS[task.category] };
    }
  }
  return { category: 'general knowledge', label: TASK_LABELS['general knowledge'] };
}

function capabilitiesFor(provider, taskCategory) {
  const profile = CAPABILITY_PROFILES[provider.name];
  const matches = profile?.categories.includes(taskCategory) || false;
  return {
    description: profile?.description || 'General-purpose text generation',
    taskFit: matches ? 1 : 0,
    supportsImages: profile?.supportsImages || false,
  };
}

function derivePerformance(calls, providerName) {
  const matching = calls.filter((call) => call.provider.toLowerCase() === providerName.toLowerCase());
  const successful = matching.filter((call) => call.status === 'success' && Number.isFinite(call.latencyMs));
  const successCount = matching.filter((call) => call.status === 'success').length;
  return {
    sampleSize: matching.length,
    successRate: matching.length ? successCount / matching.length : null,
    averageLatencyMs: successful.length
      ? successful.reduce((total, call) => total + call.latencyMs, 0) / successful.length
      : null,
  };
}

function performanceScore(performance) {
  if (!performance.sampleSize) return 0;
  const successScore = performance.successRate ?? 0;
  const latencyScore = Number.isFinite(performance.averageLatencyMs)
    ? 1 / (1 + performance.averageLatencyMs / 5000)
    : 0;
  return (successScore * 0.7) + (latencyScore * 0.3);
}

function reasonFor(providerName, task, capability, performance, fallbackReason) {
  const taskReason = capability.taskFit
    ? `${providerName}'s routing profile covers ${task.label.toLowerCase()} tasks`
    : `${providerName} is a general text model available for ${task.label.toLowerCase()} tasks`;
  const historyReason = performance.sampleSize
    ? `; recent history: ${Math.round((performance.successRate || 0) * 100)}% success across ${performance.sampleSize} call${performance.sampleSize === 1 ? '' : 's'}${Number.isFinite(performance.averageLatencyMs) ? `, ${Math.round(performance.averageLatencyMs)} ms average successful latency` : ''}`
    : '; no prior call history is available, so no historical-performance advantage was assumed';
  return `${fallbackReason ? `${fallbackReason} ` : ''}${taskReason}${historyReason}.`;
}

function rankedCandidates({
  prompt, providers = CHAT_PROVIDERS, calls = [], hasImages = false, excludedProviders = [],
}) {
  const task = classifyPrompt(prompt);
  const excluded = new Set(excludedProviders.map((name) => name.toLowerCase()));
  return providers.map((provider) => {
    const profile = capabilitiesFor(provider, task.category);
    const configured = Boolean(process.env[provider.key]);
    const recentlyLimited = excluded.has(provider.name.toLowerCase());
    const available = configured && (!hasImages || profile.supportsImages) && !recentlyLimited;
    const performance = derivePerformance(calls, provider.name);
    const score = (profile.taskFit * 10) + performanceScore(performance);
    return {
      provider,
      task,
      profile,
      performance,
      score,
      available,
      availability: recentlyLimited
        ? 'Temporarily unavailable: recent rate-limit response'
        : !configured
        ? 'Unavailable: API key is not configured'
        : hasImages && !profile.supportsImages
          ? 'Unavailable: image input is not supported'
          : 'Configured',
    };
  }).sort((left, right) => (
    Number(right.available) - Number(left.available)
    || right.score - left.score
    || (right.performance.successRate ?? -1) - (left.performance.successRate ?? -1)
    || (left.performance.averageLatencyMs ?? Number.MAX_SAFE_INTEGER)
      - (right.performance.averageLatencyMs ?? Number.MAX_SAFE_INTEGER)
    || left.provider.name.localeCompare(right.provider.name)
  ));
}

async function loadRecentCalls(userId) {
  return Call.find({
    userId: String(userId),
    createdAt: { $gte: new Date(Date.now() - HISTORY_WINDOW_MS) },
    provider: { $in: CHAT_PROVIDERS.map((provider) => provider.name.toLowerCase()) },
  })
    .select('provider status latencyMs errorMessage createdAt')
    .sort({ createdAt: -1 })
    .limit(1000)
    .lean();
}

async function recommendModel({ prompt, userId, hasImages = false }) {
  let calls = [];
  let performanceDataStatus = 'Performance uses recorded calls from the last 30 days.';
  try {
    calls = await loadRecentCalls(userId);
  } catch (error) {
    console.error('Unable to load model-routing performance history:', error.message);
    performanceDataStatus = 'Historical performance is unavailable; recommendation uses task suitability and provider availability.';
  }
  const rateLimitedProviders = [...new Set(calls
    .filter((call) => (
      /http 429|rate limit|quota reached/i.test(call.errorMessage || '')
      && Date.now() - new Date(call.createdAt).getTime() <= RATE_LIMIT_COOLDOWN_MS
    ))
    .map((call) => CHAT_PROVIDERS.find(
      (provider) => provider.name.toLowerCase() === call.provider.toLowerCase(),
    )?.name)
    .filter(Boolean))];
  const ranked = rankedCandidates({ prompt, calls, hasImages, excludedProviders: rateLimitedProviders });
  const selected = ranked.find((candidate) => candidate.available) || ranked[0];
  const availability = ranked.map((candidate) => ({
    provider: candidate.provider.name,
    status: candidate.availability,
  }));
  const candidatePerformance = Object.fromEntries(ranked.map((candidate) => [
    candidate.provider.name,
    candidate.performance,
  ]));
  return {
    taskCategory: selected.task.label,
    recommendedProvider: selected.provider.name,
    selectedProvider: selected.provider.name,
    reason: reasonFor(
      selected.provider.name,
      selected.task,
      selected.profile,
      selected.performance,
      selected.availability === 'Configured' ? '' : `${selected.availability};`,
    ),
    capabilityConsidered: selected.profile.description,
    availability,
    performance: candidatePerformance,
    performanceDataStatus,
    selectionStatus: 'recommended',
    fallbackReason: '',
    selectedAt: new Date(),
  };
}

function finalizeRecommendation(recommendation, responses) {
  if (!recommendation?.recommendedProvider) return recommendation;
  const resultByProvider = new Map((responses || []).map((response) => [
    String(response.provider || '').toLowerCase(),
    response,
  ]));
  const recommendedResponse = resultByProvider.get(recommendation.recommendedProvider.toLowerCase());
  const isSuccessful = (response) => response?.status === 'completed'
    && typeof response.response === 'string' && response.response.trim();
  if (isSuccessful(recommendedResponse)) {
    return {
      ...recommendation,
      selectedProvider: recommendation.recommendedProvider,
      selectionStatus: 'recommended',
      fallbackReason: '',
    };
  }

  const task = Object.values(TASK_LABELS).includes(recommendation.taskCategory)
    ? { label: recommendation.taskCategory }
    : { label: TASK_LABELS['general knowledge'] };
  const candidates = CHAT_PROVIDERS.map((provider) => {
    const response = resultByProvider.get(provider.name.toLowerCase());
    const performance = recommendation.performance?.[provider.name] || {};
    const fit = capabilitiesFor(provider, Object.keys(TASK_LABELS).find(
      (key) => TASK_LABELS[key] === task.label,
    ) || 'general knowledge');
    return { provider, response, performance, fit };
  }).filter(({ response }) => isSuccessful(response))
    .sort((left, right) => (
      Number(right.fit.taskFit) - Number(left.fit.taskFit)
      || performanceScore(right.performance) - performanceScore(left.performance)
      || left.provider.name.localeCompare(right.provider.name)
    ));
  if (!candidates.length) {
    return {
      ...recommendation,
      selectionStatus: 'failed',
      fallbackReason: `${recommendation.recommendedProvider} did not return a usable response, and no other participating model succeeded.`,
    };
  }

  const fallback = candidates[0];
  const failureDetail = recommendedResponse?.error || 'No response was returned';
  return {
    ...recommendation,
    selectedProvider: fallback.provider.name,
    selectionStatus: 'fallback',
    fallbackReason: `${recommendation.recommendedProvider} failed (${failureDetail}); ${fallback.provider.name} was selected from the successful participating models.`,
  };
}

module.exports = {
  classifyPrompt,
  derivePerformance,
  finalizeRecommendation,
  rankedCandidates,
  recommendModel,
};
