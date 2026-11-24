const express = require('express');
const mongoose = require('mongoose');
const { randomUUID } = require('crypto');
const OpenAI = require('openai');
const ChatConversation = require('../models/ChatConversation');
const ChatMessage = require('../models/ChatMessage');
const KnowledgeGraph = require('../models/KnowledgeGraph');
const Call = require('../models/Call');
const { requireAuth } = require('../middleware/auth');
const { recordCallInSession } = require('../services/sessionTracking');
const { cleanText } = require('../services/evaluators');
const { finalizeRecommendation, recommendModel } = require('../services/modelRouter');
const { extractKnowledge } = require('../services/knowledgeExtraction');
const {
  CHAT_PROVIDERS: PROVIDERS,
  generateChatResponse,
} = require('../services/chatProviders');

const router = express.Router();
router.use(requireAuth);
const knowledgePersistenceQueue = new Map();

const MAX_CHAT_FILE_BYTES = 4 * 1024 * 1024;
const MAX_DOCUMENT_BYTES = 1024 * 1024;
const MAX_AUDIO_BYTES = 8 * 1024 * 1024;
const MAX_DOCUMENT_TEXT_LENGTH = 50000;
const ALLOWED_ATTACHMENTS = {
  '.jpg': { kind: 'image', types: ['image/jpeg'] },
  '.jpeg': { kind: 'image', types: ['image/jpeg'] },
  '.png': { kind: 'image', types: ['image/png'] },
  '.webp': { kind: 'image', types: ['image/webp'] },
  '.txt': { kind: 'document', types: ['text/plain'] },
  '.md': { kind: 'document', types: ['text/markdown', 'text/plain', 'text/x-markdown'] },
  '.csv': { kind: 'document', types: ['text/csv'] },
  '.json': { kind: 'document', types: ['application/json', 'text/plain'] },
};
const AUDIO_TYPES = {
  '.wav': ['audio/wav', 'audio/x-wav'],
  '.mp3': ['audio/mpeg'],
  '.m4a': ['audio/mp4', 'audio/x-m4a'],
  '.mp4': ['audio/mp4'],
  '.webm': ['audio/webm'],
  '.mpeg': ['audio/mpeg'],
  '.mpga': ['audio/mpeg'],
};

function ownerId(req) {
  return new mongoose.Types.ObjectId(req.user.id);
}

function safeFileName(value) {
  return String(value || 'attachment')
    .replace(/[\\/]/g, '_')
    .replace(/[^\w .()-]/g, '_')
    .slice(0, 180);
}

function decodeBase64(value) {
  if (typeof value !== 'string' || !value || value.length % 4 === 1 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) {
    throw new Error('Attachment data must be valid base64.');
  }
  const data = Buffer.from(value, 'base64');
  if (!data.length || data.toString('base64').replace(/=+$/, '') !== value.replace(/=+$/, '')) {
    throw new Error('Attachment data must be valid base64.');
  }
  return data;
}

function hasImageSignature(data, mimeType) {
  if (mimeType === 'image/jpeg') return data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
  if (mimeType === 'image/png') return data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (mimeType === 'image/webp') return data.length >= 12 && data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP';
  return false;
}

function hasAudioSignature(data, extension) {
  if (extension === '.wav') return data.length >= 12 && data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WAVE';
  if (extension === '.m4a' || extension === '.mp4') return data.length >= 12 && data.toString('ascii', 4, 8) === 'ftyp';
  if (extension === '.webm') return data.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
  return data.length >= 3 && (data.toString('ascii', 0, 3) === 'ID3' || (data[0] === 0xff && (data[1] & 0xe0) === 0xe0));
}

function attachmentBuffer(data) {
  if (Buffer.isBuffer(data)) return data;
  if (data && typeof data.value === 'function') return Buffer.from(data.value(true));
  if (data?.buffer instanceof Uint8Array) {
    const buffer = Buffer.from(data.buffer);
    return buffer.subarray(0, Number.isInteger(data.position) ? data.position : buffer.length);
  }
  return Buffer.from(data);
}

function parseChatAttachments(input) {
  if (input == null) return [];
  if (!Array.isArray(input) || input.length > 5) {
    throw new Error('Attach no more than five files to one message.');
  }
  let totalBytes = 0;
  return input.map((attachment) => {
    const name = safeFileName(attachment?.name);
    const extension = name.slice(name.lastIndexOf('.')).toLowerCase();
    if (attachment?.kind === 'audio' && attachment.data == null) {
      if (!AUDIO_TYPES[extension] || !AUDIO_TYPES[extension].includes(attachment?.mimeType)
        || typeof attachment.transcript !== 'string' || !attachment.transcript.trim()
        || !Number.isFinite(attachment.size) || attachment.size < 0 || attachment.size > MAX_AUDIO_BYTES) {
        throw new Error(`${name}: audio must be transcribed before it can be attached to chat.`);
      }
      return {
        id: randomUUID(),
        name,
        mimeType: attachment.mimeType,
        kind: 'audio',
        size: attachment.size,
        transcript: cleanText(attachment.transcript, MAX_DOCUMENT_TEXT_LENGTH),
      };
    }
    const rule = ALLOWED_ATTACHMENTS[extension];
    if (!rule || !rule.types.includes(attachment?.mimeType)) {
      throw new Error('Supported chat attachments are PNG, JPG, WEBP images and TXT, MD, CSV, or JSON text documents. PDF, DOCX, and other formats are not supported.');
    }
    const data = decodeBase64(attachment.data);
    if (data.length !== attachment.size) throw new Error(`${name}: declared file size does not match the uploaded data.`);
    if (data.length > (rule.kind === 'document' ? MAX_DOCUMENT_BYTES : MAX_CHAT_FILE_BYTES)) {
      throw new Error(`${name}: ${rule.kind === 'image' ? 'Images' : 'Text documents'} must be no larger than ${rule.kind === 'image' ? '4 MB' : '1 MB'}.`);
    }
    totalBytes += data.length;
    if (totalBytes > MAX_CHAT_FILE_BYTES) throw new Error('The combined attachment size must not exceed 4 MB.');
    if (rule.kind === 'image' && !hasImageSignature(data, attachment.mimeType)) {
      throw new Error(`${name}: the file content does not match its declared image type.`);
    }

    const parsed = {
      id: randomUUID(),
      name,
      mimeType: attachment.mimeType,
      kind: rule.kind,
      size: data.length,
    };
    if (rule.kind === 'image') {
      parsed.data = data;
    } else {
      let text;
      try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(data);
      } catch {
        throw new Error(`${name}: text documents must use valid UTF-8 encoding.`);
      }
      parsed.extractedText = text.slice(0, MAX_DOCUMENT_TEXT_LENGTH);
    }
    return parsed;
  });
}

function publicConversation(conversation) {
  return {
    id: String(conversation._id),
    title: conversation.title,
    lastPreview: conversation.lastPreview || '',
    createdAt: conversation.createdAt,
    updatedAt: conversation.updatedAt,
    lastMessageAt: conversation.lastMessageAt || conversation.updatedAt,
  };
}

function publicMessage(message) {
  const value = typeof message.toObject === 'function' ? message.toObject() : message;
  return {
    id: String(value._id),
    conversationId: String(value.conversationId),
    sessionId: value.sessionId,
    text: value.text,
    attachments: (value.attachments || []).map(({ id, name, mimeType, kind, size, transcript }) => ({
      id, name, mimeType, kind, size, transcript,
    })),
    status: value.status,
    completedAt: value.completedAt || null,
    recommendation: value.recommendation || null,
    responses: value.responses || [],
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  };
}

function conversationPrompt(message, history, providerName) {
  const exchanges = history.slice(-8).map((previous) => {
    const ownResponse = (previous.responses || []).find((response) => (
      response.provider === providerName && response.status === 'completed'
    ));
    const documents = (previous.attachments || [])
      .filter((attachment) => attachment.extractedText)
      .map((attachment) => `[Attached document: ${attachment.name}]\n${attachment.extractedText}`)
      .join('\n\n');
    return [
      `User: ${previous.text}`,
      documents,
      `${providerName}: ${ownResponse?.response || '[No response was recorded for this provider]'}`,
    ].filter(Boolean).join('\n');
  });
  const currentDocuments = (message.attachments || [])
    .filter((attachment) => attachment.extractedText)
    .map((attachment) => `[Attached document: ${attachment.name}]\n${attachment.extractedText}`)
    .join('\n\n');
  const currentImages = (message.attachments || []).filter((attachment) => attachment.kind === 'image').length;
  const imageNote = currentImages ? `\n[${currentImages} image attachment(s) are included with this message.]` : '';
  return [
    exchanges.length ? `Conversation context:\n${exchanges.join('\n\n')}` : '',
    `Latest user message:\n${message.text}`,
    currentDocuments,
    imageNote,
  ].filter(Boolean).join('\n\n').slice(-50000);
}

function providerImages(message, history) {
  const currentImages = (message.attachments || [])
    .filter((attachment) => attachment.kind === 'image' && attachment.data)
    .map((attachment) => ({ mimeType: attachment.mimeType, data: attachmentBuffer(attachment.data) }));
  if (currentImages.length) return currentImages;
  const priorImage = history.slice().reverse()
    .flatMap((item) => item.attachments || [])
    .find((attachment) => attachment.kind === 'image' && attachment.data);
  return priorImage
    ? [{ mimeType: priorImage.mimeType, data: attachmentBuffer(priorImage.data) }]
    : [];
}

async function saveCallAndSession(message, conversation, provider, result, prompt) {
  if (!result.startedAt) return null;
  const call = await Call.create({
    requestId: result.requestId,
    prompt: cleanText(prompt, 12000),
    response: result.response,
    errorMessage: result.error,
    model: result.model || provider.model,
    provider: provider.name.toLowerCase(),
    inputTokens: result.inputTokens,
    outputTokens: result.outputTokens,
    totalTokens: Number.isFinite(result.inputTokens) && Number.isFinite(result.outputTokens)
      ? result.inputTokens + result.outputTokens : undefined,
    costUsd: result.costUsd,
    latencyMs: result.latencyMs,
    status: result.status === 'completed' ? 'success' : 'failed',
    sessionId: message.sessionId,
    startedAt: result.startedAt,
    completedAt: result.completedAt,
    userId: String(message.userId),
    metadata: {
      requestType: 'multi_ai_chat',
      conversationId: String(conversation._id),
      messageId: String(message._id),
      route: result.route || null,
    },
  });
  await recordCallInSession(call, message.text);
  return call;
}

async function updateConversationPreview(conversationId, response) {
  const preview = response?.response || response?.error || '';
  try {
    await ChatConversation.updateOne({ _id: conversationId }, {
      $set: {
        ...(preview ? { lastPreview: cleanText(preview, 240) } : {}),
        lastMessageAt: new Date(),
      },
    });
  } catch (error) {
    console.error('Unable to update chat history preview:', cleanText(error?.message || 'unknown error', 240));
  }
}

async function runProviderForMessage(message, conversation, history, provider) {
  const prompt = conversationPrompt(message, history, provider.name);
  const providerNamePattern = new RegExp(`^${provider.name}$`, 'i');
  const images = (message.attachments || []).some((attachment) => attachment.kind === 'image')
    ? providerImages(message, history)
    : [];
  const canStartRequest = Boolean(process.env[provider.key])
    && (!images.length || provider.supportsImages);
  const providerStartedAt = canStartRequest ? new Date() : null;
  if (providerStartedAt) {
    const startedUpdate = await ChatMessage.updateOne(
      { _id: message._id, userId: message.userId, 'responses.provider': providerNamePattern },
      {
        $set: {
          status: 'running',
          'responses.$.status': 'running',
          'responses.$.startedAt': providerStartedAt,
          'responses.$.completedAt': null,
          'responses.$.latencyMs': null,
        },
      },
    );
    if (!startedUpdate.matchedCount) {
      await ChatMessage.updateOne(
        { _id: message._id, userId: message.userId },
        {
          $push: {
            responses: {
              provider: provider.name,
              model: provider.model,
              status: 'running',
              startedAt: providerStartedAt,
            },
          },
        },
      );
    }
  }
  const result = await generateChatResponse(provider, prompt, images, { maxTokens: 700 });
  const providerCompletedAt = result.completedAt || new Date();
  const responseText = typeof result.response === 'string' ? result.response : '';
  const responseStatus = result.status === 'completed' && responseText.trim() ? 'completed' : 'failed';
  const responseError = responseStatus === 'failed'
    ? result.error || 'The provider did not return a valid, non-empty text response.'
    : '';
  let call = null;
  let trackingError = '';
  try {
    call = await saveCallAndSession(message, conversation, provider, result, prompt);
  } catch (error) {
    trackingError = cleanText(error?.message || 'Call tracing could not be updated', 240);
    console.error(`Chat call tracking failed for ${provider.name}:`, trackingError);
  }

  const responseRecord = {
    provider: provider.name,
    model: result.model || provider.model,
    route: result.route || '',
    status: responseStatus,
    response: responseText,
    error: responseError,
    requestId: result.requestId || '',
    callId: call?._id || null,
    trackingError,
    startedAt: result.startedAt || providerStartedAt,
    responseReceivedAt: result.responseReceivedAt || null,
    processingStartedAt: result.processingStartedAt || null,
    firstTokenAt: result.firstTokenAt || null,
    streaming: result.streaming === true,
    errorAt: result.errorAt || null,
    completedAt: providerCompletedAt,
    latencyMs: result.latencyMs ?? (providerStartedAt
      ? Math.max(0, providerCompletedAt.getTime() - providerStartedAt.getTime())
      : null),
    processingDurationMs: result.processingDurationMs ?? null,
    inputTokens: result.inputTokens ?? null,
    outputTokens: result.outputTokens ?? null,
    costUsd: result.costUsd ?? null,
  };
  const responseUpdate = await ChatMessage.updateOne(
    { _id: message._id, userId: message.userId, 'responses.provider': providerNamePattern },
    { $set: Object.fromEntries(Object.entries(responseRecord).map(([key, value]) => [`responses.$.${key}`, value])) },
  );
  if (!responseUpdate.matchedCount) {
    await ChatMessage.updateOne(
      { _id: message._id, userId: message.userId },
      { $push: { responses: responseRecord } },
    );
  }
  await persistKnowledgeGraph(message._id);
  await updateConversationPreview(conversation._id, result);
  return result;
}

async function persistProviderFailure(messageId, provider, error) {
  const message = cleanText(error || 'Provider processing failed', 280);
  const providerNamePattern = new RegExp(`^${provider.name}$`, 'i');
  const errorAt = new Date();
  const responseUpdate = await ChatMessage.updateOne(
    { _id: messageId, 'responses.provider': providerNamePattern },
    {
      $set: {
        'responses.$.provider': provider.name,
        'responses.$.model': provider.model,
        'responses.$.status': 'failed',
        'responses.$.response': '',
        'responses.$.error': message,
        'responses.$.completedAt': errorAt,
        'responses.$.errorAt': errorAt,
      },
    },
  );
  if (!responseUpdate.matchedCount) {
    await ChatMessage.updateOne(
      { _id: messageId },
      {
        $push: {
          responses: {
            provider: provider.name,
            model: provider.model,
            status: 'failed',
            response: '',
            error: message,
            completedAt: errorAt,
            errorAt,
          },
        },
      },
    );
  }
  await persistKnowledgeGraph(messageId);
}

async function finishMessage(messageId) {
  const message = await ChatMessage.findById(messageId).lean();
  if (!message) return;
  const responsesByProvider = new Map((message.responses || []).map((response) => [
    String(response.provider || '').toLowerCase(),
    response,
  ]));
  const providerResponses = PROVIDERS.map((provider) => responsesByProvider.get(provider.name.toLowerCase()));
  const succeeded = providerResponses.filter((response) => (
    response?.status === 'completed'
    && typeof response.response === 'string'
    && Boolean(response.response.trim())
  )).length;
  const failed = providerResponses.filter((response) => (
    !response
    || response.status === 'failed'
    || (response.status === 'completed' && !(typeof response.response === 'string' && response.response.trim()))
  )).length;
  const status = succeeded === PROVIDERS.length
    ? 'completed'
    : failed === PROVIDERS.length
      ? 'failed' : 'partially_completed';
  const recommendation = finalizeRecommendation(message.recommendation, message.responses || []);
  await ChatMessage.updateOne(
    { _id: messageId },
    { $set: { status, completedAt: new Date(), ...(recommendation ? { recommendation } : {}) } },
  );
  await persistKnowledgeGraph(messageId);
}

async function persistKnowledgeGraph(messageId) {
  const key = String(messageId);
  const previous = knowledgePersistenceQueue.get(key) || Promise.resolve();
  const persistence = previous.catch(() => {}).then(async () => {
    const message = await ChatMessage.findById(messageId).lean();
    if (!message) return;
    const graph = extractKnowledge({
      prompt: message.text,
      conversationId: message.conversationId,
      messageId: message._id,
      sessionId: message.sessionId,
      createdAt: message.createdAt,
      responses: message.responses,
    });
    await KnowledgeGraph.findOneAndUpdate(
      { userId: message.userId, messageId: message._id },
      { $set: { ...graph, userId: message.userId } },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
    );
  });
  knowledgePersistenceQueue.set(key, persistence);
  try {
    await persistence;
  } catch (error) {
    console.error('Unable to extract or persist chat knowledge:', cleanText(error?.message || 'unknown error', 240));
  } finally {
    if (knowledgePersistenceQueue.get(key) === persistence) knowledgePersistenceQueue.delete(key);
  }
}

async function processMessage(messageId) {
  try {
    const message = await ChatMessage.findById(messageId);
    if (!message) return;
    const conversation = await ChatConversation.findOne({
      _id: message.conversationId,
      userId: message.userId,
    });
    if (!conversation) return;
    await ChatMessage.updateOne({ _id: message._id }, { $set: { status: 'running' } });
    const history = await ChatMessage.find({
      conversationId: conversation._id,
      userId: message.userId,
      _id: { $ne: message._id },
    }).sort({ createdAt: 1 }).limit(8).lean();
    await Promise.all(PROVIDERS.map(async (provider) => {
      const existingResponse = message.responses.find((response) => response.provider === provider.name);
      if (['completed', 'failed'].includes(existingResponse?.status)) return;
      try {
        await runProviderForMessage(message, conversation, history, provider);
      } catch (error) {
        const safeError = cleanText(error?.message || 'Provider processing failed', 280);
        console.error(`Chat response failed for ${provider.name}:`, safeError);
        await persistProviderFailure(message._id, provider, safeError);
      }
    }));
    await finishMessage(message._id);
  } catch (error) {
    const safeError = cleanText(error?.message || 'Chat processing failed', 280);
    console.error('Chat message processing failed:', safeError);
    await ChatMessage.updateOne(
      { _id: messageId, status: { $in: ['pending', 'running'] } },
      {
        $set: {
          status: 'failed',
          completedAt: new Date(),
          'responses.$[response].status': 'failed',
          'responses.$[response].error': `Chat processing failed: ${safeError}`,
          'responses.$[response].completedAt': new Date(),
        },
      },
      { arrayFilters: [{ 'response.status': { $in: ['pending', 'running'] } }] },
    ).catch((persistError) => console.error('Could not persist chat failure:', persistError.message));
  }
}

async function processSingleRetry(messageId, provider) {
  try {
    const message = await ChatMessage.findById(messageId);
    if (!message) return;
    const conversation = await ChatConversation.findOne({ _id: message.conversationId, userId: message.userId });
    if (!conversation) return;
    const history = await ChatMessage.find({
      conversationId: conversation._id,
      userId: message.userId,
      _id: { $ne: message._id },
    }).sort({ createdAt: 1 }).limit(8).lean();
    await runProviderForMessage(message, conversation, history, provider);
    await finishMessage(message._id);
  } catch (error) {
    const safeError = cleanText(error?.message || 'Provider retry failed', 280);
    await persistProviderFailure(messageId, provider, safeError)
      .catch((persistError) => console.error('Could not persist chat retry failure:', persistError.message));
    await finishMessage(messageId)
      .catch((finishError) => console.error('Could not finalize chat after retry failure:', finishError.message));
  }
}

router.get('/conversations', async (req, res) => {
  try {
    const query = { userId: ownerId(req) };
    const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';
    if (search) {
      const regex = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      const matchingMessageIds = await ChatMessage.distinct('conversationId', {
        userId: query.userId,
        text: regex,
      });
      query.$or = [{ title: regex }, { _id: { $in: matchingMessageIds } }];
    }
    const conversations = await ChatConversation.find(query)
      .sort({ lastMessageAt: -1, updatedAt: -1 })
      .limit(100)
      .lean();
    res.json({ data: conversations.map(publicConversation) });
  } catch (error) {
    console.error('Unable to load chat history:', cleanText(error?.message || 'unknown error', 240));
    res.status(500).json({ error: 'Unable to load chat history' });
  }
});

router.post('/conversations', async (req, res) => {
  try {
    const conversation = await ChatConversation.create({
      userId: ownerId(req),
      title: 'New Chat',
      lastMessageAt: new Date(),
    });
    res.status(201).json({ data: publicConversation(conversation) });
  } catch (error) {
    console.error('Unable to create chat conversation:', cleanText(error?.message || 'unknown error', 240));
    res.status(500).json({ error: 'Unable to create a new chat' });
  }
});

router.get('/conversations/:conversationId', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.conversationId)) return res.status(400).json({ error: 'Invalid conversation ID' });
  try {
    const conversation = await ChatConversation.findOne({ _id: req.params.conversationId, userId: ownerId(req) }).lean();
    if (!conversation) return res.status(404).json({ error: 'Conversation not found' });
    const messages = await ChatMessage.find({
      conversationId: conversation._id,
      userId: ownerId(req),
    }).select('-attachments.data -attachments.extractedText')
      .sort({ createdAt: 1 }).limit(500).lean();
    res.json({ data: { conversation: publicConversation(conversation), messages: messages.map(publicMessage) } });
  } catch (error) {
    console.error('Unable to load chat conversation:', cleanText(error?.message || 'unknown error', 240));
    res.status(500).json({ error: 'Unable to load conversation' });
  }
});

router.get('/conversations/:conversationId/messages/:messageId', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.conversationId) || !mongoose.isValidObjectId(req.params.messageId)) {
    return res.status(400).json({ error: 'Invalid conversation or message ID' });
  }
  try {
    const conversation = await ChatConversation.exists({
      _id: req.params.conversationId,
      userId: ownerId(req),
    });
    if (!conversation) return res.status(404).json({ error: 'Conversation not found' });
    const message = await ChatMessage.findOne({
      _id: req.params.messageId,
      conversationId: req.params.conversationId,
      userId: ownerId(req),
    }).lean();
    if (!message) return res.status(404).json({ error: 'Message not found' });
    res.json({ data: publicMessage(message) });
  } catch (error) {
    console.error('Unable to load chat message:', cleanText(error?.message || 'unknown error', 240));
    res.status(500).json({ error: 'Unable to load chat message' });
  }
});

router.patch('/conversations/:conversationId', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.conversationId)) return res.status(400).json({ error: 'Invalid conversation ID' });
  const title = typeof req.body?.title === 'string' ? cleanText(req.body.title, 120).trim() : '';
  if (!title) return res.status(400).json({ error: 'A non-empty conversation title is required' });
  try {
    const conversation = await ChatConversation.findOneAndUpdate(
      { _id: req.params.conversationId, userId: ownerId(req) },
      { $set: { title } },
      { new: true, runValidators: true },
    );
    if (!conversation) return res.status(404).json({ error: 'Conversation not found' });
    res.json({ data: publicConversation(conversation) });
  } catch (error) {
    console.error('Unable to rename chat conversation:', cleanText(error?.message || 'unknown error', 240));
    res.status(500).json({ error: 'Unable to rename conversation' });
  }
});

router.delete('/conversations/:conversationId', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.conversationId)) return res.status(400).json({ error: 'Invalid conversation ID' });
  try {
    const query = { _id: req.params.conversationId, userId: ownerId(req) };
    const conversation = await ChatConversation.findOne(query).select('_id').lean();
    if (!conversation) return res.status(404).json({ error: 'Conversation not found' });
    await KnowledgeGraph.deleteMany({ conversationId: conversation._id, userId: ownerId(req) });
    await ChatMessage.deleteMany({ conversationId: conversation._id, userId: ownerId(req) });
    await ChatConversation.deleteOne(query);
    res.json({ success: true });
  } catch (error) {
    console.error('Unable to delete chat conversation:', cleanText(error?.message || 'unknown error', 240));
    res.status(500).json({ error: 'Unable to delete conversation' });
  }
});

router.post('/conversations/:conversationId/messages', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.conversationId)) return res.status(400).json({ error: 'Invalid conversation ID' });
  const text = typeof req.body?.text === 'string' ? cleanText(req.body.text, 12000).trim() : '';
  if (!text) return res.status(400).json({ error: 'Enter a message before sending' });
  let attachments;
  try {
    attachments = parseChatAttachments(req.body?.attachments);
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }

  try {
    const user = ownerId(req);
    const conversation = await ChatConversation.findOne({ _id: req.params.conversationId, userId: user });
    if (!conversation) return res.status(404).json({ error: 'Conversation not found' });
    const hasPreviousMessages = await ChatMessage.exists({ conversationId: conversation._id, userId: user });
    const recommendation = await recommendModel({
      prompt: text,
      userId: user,
      hasImages: attachments.some((attachment) => attachment.kind === 'image'),
    });
    const message = await ChatMessage.create({
      conversationId: conversation._id,
      userId: user,
      sessionId: `sess_${randomUUID()}`,
      text,
      attachments,
      status: 'pending',
      completedAt: null,
      recommendation,
      responses: PROVIDERS.map((provider) => ({
        provider: provider.name,
        model: provider.model,
        status: 'pending',
      })),
    });
    if (!hasPreviousMessages && conversation.title === 'New Chat') {
      conversation.title = cleanText(text.split(/\r?\n/)[0], 72) || 'New Chat';
    }
    conversation.lastPreview = text.slice(0, 240);
    conversation.lastMessageAt = message.createdAt;
    await conversation.save();
    setImmediate(() => processMessage(String(message._id)));
    res.status(202).json({ data: publicMessage(message) });
  } catch (error) {
    console.error('Unable to submit chat message:', cleanText(error?.message || 'unknown error', 240));
    res.status(500).json({ error: 'Unable to send message to the AI providers' });
  }
});

router.post('/conversations/:conversationId/messages/:messageId/retry/:providerName', async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.conversationId) || !mongoose.isValidObjectId(req.params.messageId)) {
    return res.status(400).json({ error: 'Invalid conversation or message ID' });
  }
  const provider = PROVIDERS.find((item) => item.name.toLowerCase() === req.params.providerName.toLowerCase());
  if (!provider) return res.status(400).json({ error: 'Provider must be Gemini, Groq, Qwen, or OpenRouter' });
  try {
    const message = await ChatMessage.findOne({
      _id: req.params.messageId,
      conversationId: req.params.conversationId,
      userId: ownerId(req),
    });
    if (!message) return res.status(404).json({ error: 'Message not found' });
    let result = message.responses.find((item) => String(item.provider || '').toLowerCase() === provider.name.toLowerCase());
    const terminalMessage = ['completed', 'partially_completed', 'failed'].includes(message.status);
    const retryable = !result
      || result.status === 'failed'
      || (result.status === 'completed' && !(typeof result.response === 'string' && result.response.trim()))
      || (terminalMessage && ['pending', 'running'].includes(result.status));
    if (!retryable) {
      return res.status(409).json({ error: 'Only a failed provider response can be retried' });
    }
    if (!result) {
      result = message.responses.create({
        provider: provider.name,
        model: provider.model,
        status: 'pending',
      });
      message.responses.push(result);
    }
    result.provider = provider.name;
    result.model = provider.model;
    result.status = 'pending';
    result.error = '';
    result.response = '';
    result.requestId = '';
    result.callId = undefined;
    result.trackingError = '';
    result.startedAt = null;
    result.responseReceivedAt = null;
    result.processingStartedAt = null;
    result.firstTokenAt = null;
    result.streaming = false;
    result.errorAt = null;
    result.completedAt = null;
    result.latencyMs = null;
    result.processingDurationMs = null;
    result.inputTokens = null;
    result.outputTokens = null;
    result.costUsd = null;
    message.status = 'running';
    message.completedAt = null;
    await message.save();
    setImmediate(() => processSingleRetry(String(message._id), provider));
    res.status(202).json({ data: publicMessage(message) });
  } catch (error) {
    console.error('Unable to retry chat provider:', cleanText(error?.message || 'unknown error', 240));
    res.status(500).json({ error: 'Unable to retry this provider' });
  }
});

router.post('/transcribe', async (req, res) => {
  const apiKey = process.env.OPENAI_TRANSCRIPTION_API_KEY || process.env.OPENAI_API_KEY;
  if (!apiKey) return res.status(503).json({ error: 'Audio transcription is unavailable: configure OPENAI_TRANSCRIPTION_API_KEY or OPENAI_API_KEY on the backend.' });
  const name = safeFileName(req.body?.name);
  const extension = name.slice(name.lastIndexOf('.')).toLowerCase();
  const mimeType = req.body?.mimeType;
  if (!AUDIO_TYPES[extension] || !AUDIO_TYPES[extension].includes(mimeType)) {
    return res.status(400).json({ error: 'Supported audio formats are WAV, MP3, M4A, MP4, WEBM, MPEG, and MPGA.' });
  }
  let audio;
  try {
    audio = decodeBase64(req.body?.data);
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
  if (audio.length > MAX_AUDIO_BYTES) return res.status(400).json({ error: 'Audio files must be no larger than 8 MB.' });
  if (req.body?.size !== audio.length) return res.status(400).json({ error: 'Declared audio file size does not match the uploaded data.' });
  if (!hasAudioSignature(audio, extension)) return res.status(400).json({ error: `${name}: the file content does not match its declared audio type.` });

  try {
    const client = new OpenAI({
      apiKey,
      timeout: Number(process.env.AUDIO_TRANSCRIPTION_TIMEOUT_MS) || 60000,
      maxRetries: 1,
    });
    const file = await OpenAI.toFile(audio, name, { type: mimeType });
    const transcription = await client.audio.transcriptions.create({
      file,
      model: process.env.OPENAI_TRANSCRIPTION_MODEL || 'whisper-1',
    });
    res.json({ data: { text: cleanText(transcription.text, 50000), model: process.env.OPENAI_TRANSCRIPTION_MODEL || 'whisper-1' } });
  } catch (error) {
    const status = error.status || error.response?.status;
    const message = cleanText(error.message || 'Audio transcription failed', 240);
    console.error('Audio transcription failed:', status || 'network', message);
    res.status(status === 401 || status === 403 ? 502 : 503).json({
      error: `Audio transcription failed${status ? ` (HTTP ${status})` : ''}: ${message}`,
    });
  }
});

async function resumePendingMessages() {
  try {
    const pending = await ChatMessage.find({ status: { $in: ['pending', 'running'] } }).select('_id').lean();
    pending.forEach((message) => setImmediate(() => processMessage(String(message._id))));
  } catch (error) {
    console.error('Unable to resume pending chat messages:', cleanText(error?.message || 'unknown error', 240));
  }
}

router.resumePendingMessages = resumePendingMessages;
module.exports = router;
