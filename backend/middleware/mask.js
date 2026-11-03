/**
 * MaskShield: redacts sensitive data (emails, phone numbers, API keys, card numbers)
 * before a prompt/response is persisted to the log.
 */
const PATTERNS = [
  { name: 'email', regex: /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, replacement: '[MASKED_EMAIL]' },
  { name: 'phone', regex: /\b\d{10}\b|\b\+\d{1,3}[- ]?\d{9,10}\b/g, replacement: '[MASKED_PHONE]' },
  { name: 'api_key', regex: /\b(?:sk|pk|key)-[a-zA-Z0-9_-]{16,}\b|\bAIza[A-Za-z0-9_-]{20,}\b/gi, replacement: '[MASKED_API_KEY]' },
  { name: 'bearer', regex: /\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, replacement: '[MASKED_TOKEN]' },
  { name: 'credential', regex: /\b(?:password|api[_ -]?key|access[_ -]?token)\s*[:=]\s*[^\s,;]+/gi, replacement: '[MASKED_CREDENTIAL]' },
  { name: 'card', regex: /\b(?:\d[ -]*?){13,16}\b/g, replacement: '[MASKED_CARD]' },
];

function maskText(text = '') {
  let masked = text;
  for (const p of PATTERNS) {
    masked = masked.replace(p.regex, p.replacement);
  }
  return masked;
}

// Express middleware: expects req.body.prompt / req.body.response, adds masked versions
function maskShield(req, res, next) {
  if (req.body?.prompt) req.body.maskedPrompt = maskText(req.body.prompt);
  if (req.body?.response) req.body.maskedResponse = maskText(req.body.response);
  next();
}

module.exports = { maskShield, maskText };
