const PROVIDER_IDS = ['Gemini', 'Groq', 'Qwen', 'OpenRouter'];

export function normalizeProviderId(value) {
  const normalized = String(value || '').trim().toLowerCase();
  return PROVIDER_IDS.find((provider) => provider.toLowerCase() === normalized) || '';
}

export function getResponseText(value) {
  return typeof value === 'string' ? value : '';
}

export function isSuccessfulResponse(response) {
  return response?.status === 'completed' && Boolean(getResponseText(response.response).trim());
}

function responsePriority(response) {
  if (isSuccessfulResponse(response)) return 4;
  if (response?.status === 'failed' || response?.status === 'completed') return 3;
  if (response?.status === 'running') return 2;
  return 1;
}

export function getProviderResponseMap(responses = []) {
  const byProvider = new Map();
  responses.forEach((response) => {
    const provider = normalizeProviderId(response?.provider);
    if (!provider) return;
    const current = byProvider.get(provider);
    if (!current || responsePriority(response) >= responsePriority(current)) {
      byProvider.set(provider, response);
    }
  });
  return byProvider;
}

export function countSuccessfulProviders(responses = []) {
  return [...getProviderResponseMap(responses).values()].filter(isSuccessfulResponse).length;
}
