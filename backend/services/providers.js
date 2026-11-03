const { GoogleGenerativeAI } = require('@google/generative-ai');
const Groq = require('groq-sdk');
const axios = require('axios');

// Lazily-created clients — only instantiated when actually used, and only if the
// corresponding key is present. A missing key never crashes the whole server.
let _genAI, _groq;

function getGemini() {
  if (!process.env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY is not set');
  if (!_genAI) _genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  return _genAI;
}

function getGroq() {
  if (!process.env.GROQ_API_KEY) throw new Error('GROQ_API_KEY is not set');
  if (!_groq) _groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
  return _groq;
}

async function callGemini(prompt) {
  const start = Date.now();
  const model = getGemini().getGenerativeModel({ model: 'gemini-3.6-flash' });
  const res = await model.generateContent(prompt);
  const usage = res.response.usageMetadata || {};
  return {
    provider: 'gemini',
    model: 'gemini-3.6-flash',
    response: res.response.text(),
    latencyMs: Date.now() - start,
    inputTokens: usage.promptTokenCount || 0,
    outputTokens: usage.candidatesTokenCount || 0
  };
}

async function callGroq(prompt) {
  const start = Date.now();
  const res = await getGroq().chat.completions.create({
    model: 'openai/gpt-oss-120b',
    messages: [{ role: 'user', content: prompt }]
  });
  return {
    provider: 'groq',
    model: 'openai/gpt-oss-120b',
    response: res.choices[0].message.content,
    latencyMs: Date.now() - start,
    inputTokens: res.usage.prompt_tokens,
    outputTokens: res.usage.completion_tokens
  };
}

async function callMistral(prompt) {
  if (!process.env.MISTRAL_API_KEY) throw new Error('MISTRAL_API_KEY is not set');
  const start = Date.now();
  const res = await axios.post(
    'https://api.mistral.ai/v1/chat/completions',
    {
      model: 'mistral-small-latest',
      messages: [{ role: 'user', content: prompt }]
    },
    {
      headers: {
        Authorization: `Bearer ${process.env.MISTRAL_API_KEY}`,
        'Content-Type': 'application/json'
      }
    }
  );
  const data = res.data;
  return {
    provider: 'mistral',
    model: 'mistral-small-latest',
    response: data.choices[0].message.content,
    latencyMs: Date.now() - start,
    inputTokens: data.usage?.prompt_tokens || 0,
    outputTokens: data.usage?.completion_tokens || 0
  };
}

async function callCohere(prompt) {
  if (!process.env.COHERE_API_KEY) throw new Error('COHERE_API_KEY is not set');
  const start = Date.now();
  const res = await axios.post(
    'https://api.cohere.com/v2/chat',
    {
      model: 'command-a-03-2025',
      messages: [{ role: 'user', content: prompt }]
    },
    {
      headers: {
        Authorization: `Bearer ${process.env.COHERE_API_KEY}`,
        'Content-Type': 'application/json'
      }
    }
  );
  const data = res.data;
  // Cohere v2 chat returns content as an array of blocks; text lives in content[0].text
  const text = data.message?.content?.[0]?.text || '';
  return {
    provider: 'cohere',
    model: 'command-a-03-2025',
    response: text,
    latencyMs: Date.now() - start,
    inputTokens: data.usage?.billed_units?.input_tokens || 0,
    outputTokens: data.usage?.billed_units?.output_tokens || 0
  };
}

module.exports = { callGemini, callGroq, callMistral, callCohere };