const {
  CHAT_PROVIDERS,
  generateChatResponse,
} = require('./chatProviders');

async function callProvider(name, prompt, options) {
  const provider = CHAT_PROVIDERS.find((item) => item.name === name);
  if (!provider) throw new Error(`Unsupported AI provider: ${name}`);
  const result = await generateChatResponse(provider, prompt, [], options);
  if (result.status !== 'completed') throw new Error(result.error || `${provider.name} did not return a response`);
  return {
    provider: provider.name,
    model: result.model,
    response: result.response,
    latencyMs: result.latencyMs,
    inputTokens: result.inputTokens ?? null,
    outputTokens: result.outputTokens ?? null,
    costUsd: result.costUsd,
    requestId: result.requestId,
    startedAt: result.startedAt,
    completedAt: result.completedAt,
  };
}

function getProviderAvailability() {
  return CHAT_PROVIDERS.map((provider) => ({
    id: provider.name.toLowerCase(),
    name: provider.name,
    model: provider.model,
    configured: Boolean(process.env[provider.key]),
  }));
}

module.exports = {
  callProvider,
  callGemini: (prompt, options) => callProvider('Gemini', prompt, options),
  callGroq: (prompt, options) => callProvider('Groq', prompt, options),
  callQwen: (prompt, options) => callProvider('Qwen', prompt, options),
  callOpenRouter: (prompt, options) => callProvider('OpenRouter', prompt, options),
  getProviderAvailability,
};
