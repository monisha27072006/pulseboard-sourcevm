const PROVIDERS = new Set(['Gemini', 'Groq', 'Qwen', 'OpenRouter']);
const RELATION_PATTERNS = [
  { pattern: /\b(uses?)\b/i, type: 'uses' },
  { pattern: /\b(depends on|dependent on|requires?)\b/i, type: 'depends on' },
  { pattern: /\b(belongs to|part of|member of)\b/i, type: 'belongs to' },
  { pattern: /\b(causes?|leads to|results in)\b/i, type: 'causes' },
  { pattern: /\b(supports?|enables?|helps)\b/i, type: 'supports' },
  { pattern: /\b(related to|associated with|connects? to)\b/i, type: 'related to' },
  { pattern: /\b(includes?|contains?|consists of)\b/i, type: 'includes' },
  { pattern: /\b(built with|based on|implemented with)\b/i, type: 'built with' },
];
const TECH_TERMS = /\b(?:AI|artificial intelligence|natural language processing|API|LLM|machine learning|deep learning|neural network|transformer|database|MongoDB|React|Node\.js|Python|JavaScript|TypeScript|HTTP|REST|GraphQL|vector database|embedding|cloud|GPU|CPU|RAG|OAuth|JWT|SQL|NoSQL|OpenAI|Google|Microsoft|Meta|Amazon|Anthropic|Gemini|Groq|Qwen|OpenRouter)\b/gi;
const CATEGORY_TERMS = {
  technology: /\b(?:AI|artificial intelligence|natural language processing|API|LLM|machine learning|deep learning|neural network|transformer|database|MongoDB|React|Node\.js|Python|JavaScript|TypeScript|HTTP|REST|GraphQL|embedding|GPU|CPU|RAG|OAuth|JWT|SQL|NoSQL|software|algorithm|framework|model|cloud)\b/i,
  organization: /\b(?:Inc\.?|Corp\.?|Corporation|Company|University|Foundation|OpenAI|Google|Microsoft|Meta|Amazon|Anthropic|OpenRouter)\b/i,
  location: /\b(?:United States|United Kingdom|New York|London|Paris|Tokyo|Canada|China|India|Europe|Asia)\b/i,
};
const STOP_ENTITY = new Set(['the', 'a', 'an', 'this', 'that', 'these', 'those', 'it', 'they', 'we', 'you', 'i', 'user', 'assistant', 'example', 'however']);

function cleanLabel(value) {
  return String(value || '')
    .replace(/^[\s:;,.'"`*_#-]+|[\s:;,.'"`*_#-]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

function normalizedName(value) {
  return cleanLabel(value).toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function entityCategory(name) {
  if (CATEGORY_TERMS.organization.test(name)) return 'organization';
  if (CATEGORY_TERMS.technology.test(name)) return 'technology';
  if (CATEGORY_TERMS.location.test(name)) return 'location';
  if (/^[A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2}$/.test(name)) return 'person';
  return 'concept';
}

function excerptText(text) {
  return text.replace(/[`*_#>|]/g, '').replace(/\s+/g, ' ').trim().slice(0, 500);
}

function sentenceList(text) {
  return String(text || '')
    .replace(/\r/g, '')
    .split(/(?<=[.!?])\s+|\n+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length >= 12 && sentence.length <= 1200);
}

function addEntity(entities, name, excerpt) {
  const label = cleanLabel(name);
  const key = normalizedName(label);
  if (!key || key.length < 2 || STOP_ENTITY.has(key) || label.length > 120) return '';
  if (!entities.has(key)) {
    entities.set(key, {
      id: key.replace(/\s+/g, '-').slice(0, 120),
      name: label,
      normalizedName: key,
      category: entityCategory(label),
      description: excerpt,
      sources: [],
    });
  }
  return key;
}

function findRelationship(sentence) {
  for (const { pattern, type } of RELATION_PATTERNS) {
    const match = pattern.exec(sentence);
    if (!match) continue;
    const subject = cleanLabel(sentence.slice(0, match.index)
      .replace(/\b(?:does not|do not|is not|are not|was not|were not|doesn't|don't|isn't|aren't|is|are|was|were|never|not)\s*$/i, ''));
    const object = cleanLabel(sentence.slice(match.index + match[0].length));
    if (!subject || !object || subject.length > 100 || object.length > 100) continue;
    if (/^(?:is|are|was|were|not|a|an|the|to)\b/i.test(object)) continue;
    const before = sentence.slice(Math.max(0, match.index - 32), match.index);
    const between = sentence.slice(match.index, match.index + match[0].length);
    const polarity = /\b(?:not|never|cannot|doesn't|don't|isn't|aren't)\b/i.test(`${before} ${between}`) ? 'negative' : 'positive';
    return { subject, object, type, polarity };
  }
  return null;
}

function addSource(sources, source) {
  const key = `${source.provider}:${source.excerpt}`;
  if (!sources.some((item) => `${item.provider}:${item.excerpt}` === key)) sources.push(source);
}

function detectConflicts(relationships) {
  const byClaim = new Map();
  for (const relation of relationships) {
    if (relation.polarity !== 'positive' && relation.polarity !== 'negative') continue;
    const key = `${relation.sourceId}|${relation.type}|${relation.targetId}`;
    const claims = byClaim.get(key) || [];
    for (const evidence of relation.evidence) {
      if (claims.some((claim) => claim.polarity !== relation.polarity && claim.provider !== evidence.provider)) {
        claims.push({ polarity: relation.polarity, provider: evidence.provider, evidence });
        continue;
      }
      claims.push({ polarity: relation.polarity, provider: evidence.provider, evidence });
    }
    byClaim.set(key, claims);
  }
  const conflicts = [];
  for (const [claimKey, claims] of byClaim) {
    const positive = claims.filter((claim) => claim.polarity === 'positive');
    const negative = claims.filter((claim) => claim.polarity === 'negative');
    if (!positive.length || !negative.length) continue;
    for (const positiveClaim of positive) {
      const opposing = negative.find((claim) => claim.provider !== positiveClaim.provider);
      if (!opposing) continue;
      conflicts.push({
        id: `conflict-${conflicts.length + 1}`,
        claimKey,
        status: 'review',
        claims: [positiveClaim, opposing].map(({ polarity, provider, evidence }) => ({
          polarity,
          provider: evidence.provider || provider,
          model: evidence.model,
          excerpt: evidence.excerpt,
          prompt: evidence.prompt,
          sessionId: evidence.sessionId,
        })),
      });
    }
  }
  return conflicts;
}

function extractKnowledge({ prompt, conversationId, messageId, sessionId, createdAt, responses }) {
  const entities = new Map();
  const relationships = new Map();
  const usableResponses = (Array.isArray(responses) ? responses : []).filter((response) => (
    PROVIDERS.has(response?.provider)
    && response?.status === 'completed'
    && typeof response.response === 'string'
    && response.response.trim()
  ));

  for (const response of usableResponses) {
    for (const sentence of sentenceList(response.response)) {
      const excerpt = excerptText(sentence);
      const evidence = {
        provider: response.provider,
        model: String(response.model || '').slice(0, 160),
        excerpt,
        prompt: String(prompt || '').slice(0, 12000),
        conversationId: String(conversationId || ''),
        messageId: String(messageId || ''),
        sessionId: String(sessionId || ''),
        responseReceivedAt: response.responseReceivedAt || response.completedAt || null,
        extractedAt: new Date(),
      };
      const relationship = findRelationship(sentence);
      const mentions = new Set();
      if (relationship) {
        mentions.add(addEntity(entities, relationship.subject, excerpt));
        mentions.add(addEntity(entities, relationship.object, excerpt));
      }
      const explicitCandidates = [
        ...sentence.matchAll(/\*\*([^*]{2,100})\*\*|`([^`]{2,100})`/g),
        ...sentence.matchAll(TECH_TERMS),
        ...sentence.matchAll(/\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2}\b/g),
      ];
      for (const match of explicitCandidates) {
        const candidate = match[1] || match[2] || match[0];
        const key = addEntity(entities, candidate, excerpt);
        if (key) mentions.add(key);
      }
      mentions.delete('');
      for (const key of mentions) addSource(entities.get(key).sources, evidence);
      if (!relationship || !mentions.has(normalizedName(relationship.subject)) || !mentions.has(normalizedName(relationship.object))) continue;
      const sourceId = normalizedName(relationship.subject).replace(/\s+/g, '-');
      const targetId = normalizedName(relationship.object).replace(/\s+/g, '-');
      const relationKey = `${sourceId}|${relationship.type}|${targetId}|${relationship.polarity}`;
      if (!relationships.has(relationKey)) {
        relationships.set(relationKey, {
          id: `rel-${relationships.size + 1}`,
          sourceId,
          targetId,
          type: relationship.type,
          polarity: relationship.polarity,
          evidence: [],
        });
      }
      addSource(relationships.get(relationKey).evidence, evidence);
    }
  }

  const entityList = [...entities.values()];
  const relationshipList = [...relationships.values()];
  return {
    conversationId: String(conversationId || ''),
    messageId: String(messageId || ''),
    sessionId: String(sessionId || ''),
    prompt: String(prompt || '').slice(0, 12000),
    createdAt: createdAt || new Date(),
    extractedAt: new Date(),
    extractionVersion: 1,
    status: entityList.length ? 'ready' : 'empty',
    entities: entityList,
    relationships: relationshipList,
    conflicts: detectConflicts(relationshipList),
  };
}

module.exports = { extractKnowledge, detectConflicts, entityCategory };
