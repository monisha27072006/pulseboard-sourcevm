import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, AlertCircle, AudioLines, BarChart3, BrainCircuit, CheckCircle2, ChevronDown,
  ChevronUp, Copy, FileText, ImagePlus, Lightbulb, LoaderCircle, Pencil, Plus,
  RotateCw, Search, Send, ShieldCheck, Sparkles, Trash2, X, Zap,
} from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';

const PROVIDERS = [
  { id: 'GPT', label: 'GPT', color: 'gpt' },
  { id: 'Claude', label: 'Claude', color: 'claude' },
  { id: 'Gemini', label: 'Gemini', color: 'gemini' },
  { id: 'Llama', label: 'Llama', color: 'llama' },
];
const IMAGE_RULES = {
  '.png': ['image/png'],
  '.jpg': ['image/jpeg'],
  '.jpeg': ['image/jpeg'],
  '.webp': ['image/webp'],
};
const DOCUMENT_RULES = {
  '.txt': ['text/plain'],
  '.md': ['text/markdown', 'text/plain', 'text/x-markdown'],
  '.csv': ['text/csv'],
  '.json': ['application/json', 'text/plain'],
};
const AUDIO_RULES = {
  '.wav': ['audio/wav', 'audio/x-wav'],
  '.mp3': ['audio/mpeg'],
  '.m4a': ['audio/mp4', 'audio/x-m4a'],
  '.mp4': ['audio/mp4'],
  '.webm': ['audio/webm'],
  '.mpeg': ['audio/mpeg'],
  '.mpga': ['audio/mpeg'],
};
const MAX_TOTAL_FILE_BYTES = 4 * 1024 * 1024;
const MAX_AUDIO_BYTES = 8 * 1024 * 1024;
const TERMINAL_MESSAGE_STATUSES = ['completed', 'partially_completed', 'failed'];

function extensionOf(name) {
  return name.slice(name.lastIndexOf('.')).toLowerCase();
}

function mimeFor(file, rules) {
  const supported = rules[extensionOf(file.name)];
  if (!supported) return '';
  if (file.type && supported.includes(file.type)) return file.type;
  if (supported.includes('text/plain') && !file.type) return 'text/plain';
  if (supported.length === 1 && !file.type) return supported[0];
  return '';
}

function readFileData(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const separator = dataUrl.indexOf(',');
      if (separator < 0) reject(new Error('Could not read this file.'));
      else resolve({ data: dataUrl.slice(separator + 1), preview: dataUrl });
    };
    reader.onerror = () => reject(new Error('Could not read this file.'));
    reader.readAsDataURL(file);
  });
}

function formatBytes(size) {
  if (!Number.isFinite(size)) return 'Size unavailable';
  return size < 1024 * 1024 ? `${Math.max(1, Math.round(size / 1024))} KB` : `${(size / 1024 / 1024).toFixed(1)} MB`;
}

function formatTime(value) {
  if (!value || !Number.isFinite(new Date(value).getTime())) return 'Time unavailable';
  return new Date(value).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function historyGroup(value, now = new Date()) {
  const date = new Date(value || 0);
  if (!Number.isFinite(date.getTime())) return 'Older';
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const difference = Math.floor((today.getTime() - day.getTime()) / 86400000);
  if (difference <= 0) return 'Today';
  if (difference === 1) return 'Yesterday';
  if (difference <= 7) return 'Previous 7 Days';
  return 'Older';
}

function messageFailure(message, text) {
  return {
    ...message,
    status: 'partially_completed',
    responses: (message.responses || []).map((response) => (
      ['pending', 'running'].includes(response.status)
        ? { ...response, status: 'failed', error: text }
        : response
    )),
  };
}

function AttachmentList({ attachments, onRemove, readOnly = false }) {
  if (!attachments?.length) return null;
  return (
    <div className={`multi-chat-attachments ${readOnly ? 'is-readonly' : ''}`}>
      {attachments.map((attachment) => (
        <div className="multi-chat-attachment" key={attachment.id || `${attachment.name}-${attachment.size}`}>
          {attachment.kind === 'image' && attachment.preview
            ? <img src={attachment.preview} alt={attachment.name} />
            : attachment.kind === 'image'
              ? <ImagePlus size={17} />
              : attachment.kind === 'audio'
                ? <AudioLines size={17} />
                : <FileText size={17} />}
          <span className="multi-chat-attachment-copy">
            <strong title={attachment.name}>{attachment.name}</strong>
            <small>{formatBytes(attachment.size)}{attachment.kind === 'audio' ? ' · transcribed' : ''}</small>
          </span>
          {!readOnly && <button type="button" onClick={() => onRemove(attachment.id)} aria-label={`Remove ${attachment.name}`}><X size={14} /></button>}
        </div>
      ))}
    </div>
  );
}

function ProviderResponse({ response, provider, messageId, onRetry, retrying, expanded, onToggle }) {
  const status = response?.status || 'pending';
  const ready = status === 'completed' && Boolean(response.response);
  const failed = status === 'failed';
  const answer = response?.response || '';

  async function copyAnswer() {
    try {
      await navigator.clipboard?.writeText(answer);
    } catch {
      // Clipboard access can be unavailable outside secure browser contexts.
    }
  }

  return (
    <article className={`multi-chat-response-card provider-${provider.color} ${failed ? 'has-error' : ''}`}>
      <header className="multi-chat-response-header">
        <div className="multi-chat-provider-name">
          <span className={`multi-chat-provider-mark ${provider.color}`}>{provider.label.slice(0, 1)}</span>
          <div>
            <strong>{provider.label}</strong>
            <small>{response?.model || 'Model not available'}{response?.route ? ` · ${response.route}` : ''}</small>
          </div>
        </div>
        <span className={`multi-chat-status ${ready ? 'is-complete' : failed ? 'is-failed' : ''}`}>
          {ready ? <CheckCircle2 size={14} /> : failed ? <AlertCircle size={14} /> : <LoaderCircle size={14} className="evaluation-spin" />}
          {ready ? 'Success' : failed ? 'Error' : retrying ? 'Retrying' : 'Generating'}
        </span>
      </header>
      {ready ? (
        <>
          <div className={`multi-chat-answer ${expanded ? 'is-expanded' : ''}`}>{answer}</div>
          <div className="multi-chat-answer-actions">
            <button type="button" onClick={copyAnswer}><Copy size={13} /> Copy</button>
            {answer.length > 360 && (
              <button type="button" onClick={onToggle}>
                {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                {expanded ? 'Show less' : 'Expand'}
              </button>
            )}
          </div>
          <div className="multi-chat-metrics">
            <span>{Number.isFinite(response.latencyMs) ? `${response.latencyMs.toLocaleString()} ms` : 'Latency unavailable'}</span>
            <span>In {response.inputTokens ?? '—'} · Out {response.outputTokens ?? '—'} tokens</span>
            <span>{Number.isFinite(response.costUsd) ? `$${response.costUsd.toFixed(5)}` : 'Cost unavailable'}</span>
          </div>
          {response.trackingError && <p className="multi-chat-tracking-warning">Answer saved; call tracing could not be updated: {response.trackingError}</p>}
        </>
      ) : failed ? (
        <div className="multi-chat-provider-error">
          <p>{response.error || 'This provider did not return an answer.'}</p>
          <button type="button" onClick={() => onRetry(messageId, provider.id)} disabled={retrying}>
            {retrying ? <LoaderCircle size={14} className="evaluation-spin" /> : <RotateCw size={14} />}
            Retry {provider.label}
          </button>
        </div>
      ) : (
        <p className="multi-chat-waiting">Waiting for this model’s answer…</p>
      )}
    </article>
  );
}

export default function MultiAIEvaluation() {
  const { user } = useAuth();
  const [conversations, setConversations] = useState([]);
  const [activeConversationId, setActiveConversationId] = useState('');
  const [activeConversation, setActiveConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [prompt, setPrompt] = useState('');
  const [attachments, setAttachments] = useState([]);
  const [search, setSearch] = useState('');
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [loadingConversation, setLoadingConversation] = useState(false);
  const [sending, setSending] = useState(false);
  const [retrying, setRetrying] = useState('');
  const [transcribing, setTranscribing] = useState(false);
  const [listening, setListening] = useState(false);
  const [recordingVoice, setRecordingVoice] = useState(false);
  const [error, setError] = useState('');
  const [historyError, setHistoryError] = useState('');
  const [expandedResponses, setExpandedResponses] = useState({});
  const imageInputRef = useRef(null);
  const documentInputRef = useRef(null);
  const audioInputRef = useRef(null);
  const recognitionRef = useRef(null);
  const recorderRef = useRef(null);
  const voiceStreamRef = useRef(null);
  const voiceChunksRef = useRef([]);
  const activeIdRef = useRef('');

  async function loadHistory(searchText = search) {
    setLoadingHistory(true);
    try {
      const { data } = await api.get('/chat/conversations', { params: { search: searchText || undefined } });
      setConversations(data.data || []);
      setHistoryError('');
    } catch (requestError) {
      setHistoryError(requestError.response?.data?.error || 'Could not load chat history.');
    } finally {
      setLoadingHistory(false);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => loadHistory(search), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => () => {
    recognitionRef.current?.stop();
    recorderRef.current?.stop();
    voiceStreamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  function selectConversationId(id) {
    activeIdRef.current = id;
    setActiveConversationId(id);
  }

  function updateConversationInList(conversation) {
    setConversations((current) => [
      conversation,
      ...current.filter((item) => item.id !== conversation.id),
    ].sort((a, b) => new Date(b.lastMessageAt || b.updatedAt) - new Date(a.lastMessageAt || a.updatedAt)));
  }

  async function openConversation(id) {
    selectConversationId(id);
    setLoadingConversation(true);
    setError('');
    try {
      const { data } = await api.get(`/chat/conversations/${encodeURIComponent(id)}`);
      if (activeIdRef.current !== id) return;
      setActiveConversation(data.data.conversation);
      setMessages(data.data.messages || []);
    } catch (requestError) {
      if (activeIdRef.current === id) {
        setError(requestError.response?.data?.error || 'Could not open this conversation.');
      }
    } finally {
      if (activeIdRef.current === id) setLoadingConversation(false);
    }
  }

  async function createConversation() {
    try {
      const { data } = await api.post('/chat/conversations');
      const conversation = data.data;
      updateConversationInList(conversation);
      selectConversationId(conversation.id);
      setActiveConversation(conversation);
      setMessages([]);
      setPrompt('');
      setAttachments([]);
      setError('');
      return conversation;
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'Could not start a new chat.');
      return null;
    }
  }

  async function renameConversation(conversation) {
    const title = window.prompt('Rename this chat', conversation.title);
    if (title == null || !title.trim()) return;
    try {
      const { data } = await api.patch(`/chat/conversations/${encodeURIComponent(conversation.id)}`, { title });
      updateConversationInList(data.data);
      if (activeConversationId === conversation.id) setActiveConversation(data.data);
    } catch (requestError) {
      setHistoryError(requestError.response?.data?.error || 'Could not rename this chat.');
    }
  }

  async function deleteConversation(conversation) {
    if (!window.confirm(`Delete “${conversation.title}” and its saved messages?`)) return;
    try {
      await api.delete(`/chat/conversations/${encodeURIComponent(conversation.id)}`);
      setConversations((current) => current.filter((item) => item.id !== conversation.id));
      if (activeConversationId === conversation.id) {
        selectConversationId('');
        setActiveConversation(null);
        setMessages([]);
      }
    } catch (requestError) {
      setHistoryError(requestError.response?.data?.error || 'Could not delete this chat.');
    }
  }

  async function addFiles(fileList, kind) {
    const selectedFiles = Array.from(fileList || []);
    if (!selectedFiles.length) return;
    setError('');
    try {
      const rules = kind === 'image' ? IMAGE_RULES : DOCUMENT_RULES;
      const allowed = selectedFiles.map((file) => {
        const mimeType = mimeFor(file, rules);
        if (!mimeType) throw new Error(`${file.name}: unsupported format. ${kind === 'image' ? 'Use PNG, JPG, or WEBP.' : 'Use TXT, MD, CSV, or JSON.'}`);
        const maximum = kind === 'image' ? MAX_TOTAL_FILE_BYTES : 1024 * 1024;
        if (file.size <= 0 || file.size > maximum) {
          throw new Error(`${file.name}: ${kind === 'image' ? 'images must be no larger than 4 MB' : 'text documents must be no larger than 1 MB'}.`);
        }
        return { file, mimeType };
      });
      const total = attachments.reduce((sum, item) => sum + (item.kind === 'audio' ? 0 : item.size), 0)
        + allowed.reduce((sum, item) => sum + item.file.size, 0);
      if (attachments.length + allowed.length > 5) throw new Error('Attach no more than five files to one message.');
      if (total > MAX_TOTAL_FILE_BYTES) throw new Error('The combined image and document size must not exceed 4 MB.');
      const additions = await Promise.all(allowed.map(async ({ file, mimeType }) => {
        const content = await readFileData(file);
        return {
          id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
          name: file.name,
          mimeType,
          kind,
          size: file.size,
          data: content.data,
          preview: kind === 'image' ? content.preview : '',
        };
      }));
      setAttachments((current) => [...current, ...additions]);
    } catch (fileError) {
      setError(fileError.message || 'Could not attach this file.');
    }
  }

  function removeAttachment(id) {
    setAttachments((current) => current.filter((attachment) => attachment.id !== id));
  }

  async function transcribeFile(file) {
    if (!file) return;
    const mimeType = mimeFor(file, AUDIO_RULES);
    if (!mimeType) {
      setError(`${file.name}: unsupported audio format. Use WAV, MP3, M4A, MP4, WEBM, MPEG, or MPGA.`);
      return;
    }
    if (!file.size || file.size > MAX_AUDIO_BYTES) {
      setError(`${file.name}: audio files must be no larger than 8 MB.`);
      return;
    }
    setTranscribing(true);
    setError('');
    try {
      const content = await readFileData(file);
      const { data } = await api.post('/chat/transcribe', {
        name: file.name,
        mimeType,
        size: file.size,
        data: content.data,
      });
      const transcript = data.data?.text?.trim();
      if (!transcript) throw new Error('The transcription service did not return any text.');
      setPrompt((current) => current ? `${current}\n${transcript}` : transcript);
      setAttachments((current) => [...current, {
        id: `${Date.now()}-audio`,
        name: file.name,
        mimeType,
        size: file.size,
        kind: 'audio',
        transcript,
      }]);
    } catch (requestError) {
      setError(requestError.response?.data?.error || requestError.message || 'Audio transcription failed.');
    } finally {
      setTranscribing(false);
    }
  }

  function transcribeAudio(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    return transcribeFile(file);
  }

  async function startVoiceRecording() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Microphone recording is not supported in this browser. Try the Audio upload control instead.');
      return;
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = ['audio/webm', 'audio/mp4'].find((type) => MediaRecorder.isTypeSupported(type));
      if (!mimeType) {
        stream.getTracks().forEach((track) => track.stop());
        setError('This browser cannot record a supported audio format. Use the Audio upload control instead.');
        return;
      }
      const recorder = new MediaRecorder(stream, { mimeType });
      voiceStreamRef.current = stream;
      voiceChunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data?.size) voiceChunksRef.current.push(event.data);
      };
      recorder.onerror = () => {
        stream.getTracks().forEach((track) => track.stop());
        voiceStreamRef.current = null;
        recorderRef.current = null;
        setRecordingVoice(false);
        setError('Voice recording failed. Check microphone permission and try again.');
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        voiceStreamRef.current = null;
        recorderRef.current = null;
        setRecordingVoice(false);
        const extension = mimeType === 'audio/mp4' ? '.m4a' : '.webm';
        const blob = new Blob(voiceChunksRef.current, { type: mimeType });
        voiceChunksRef.current = [];
        if (!blob.size) {
          setError('No voice audio was captured. Allow microphone access and try again.');
          return;
        }
        const file = new File([blob], `voice-${Date.now()}${extension}`, { type: mimeType });
        await transcribeFile(file);
      };
      recorderRef.current = recorder;
      recorder.start();
      setError('');
      setRecordingVoice(true);
    } catch (recordingError) {
      stream?.getTracks().forEach((track) => track.stop());
      setError(recordingError.name === 'NotAllowedError'
        ? 'Microphone permission was denied. Allow microphone access, then try voice input again.'
        : 'Could not start voice recording. Check that a microphone is connected and available.');
    }
  }

  function toggleVoiceInput() {
    if (recordingVoice) {
      recorderRef.current?.stop();
      return;
    }
    if (listening) {
      recognitionRef.current?.stop();
      return;
    }
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      startVoiceRecording();
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = navigator.language || 'en-US';
    recognition.interimResults = false;
    recognition.continuous = false;
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results || [])
        .map((result) => result[0]?.transcript || '')
        .join(' ')
        .trim();
      if (transcript) setPrompt((current) => current ? `${current} ${transcript}` : transcript);
    };
    recognition.onerror = (event) => {
      const reason = event.error || 'speech recognition error';
      if (['network', 'service-not-allowed', 'language-not-supported', 'not-allowed', 'audio-capture'].includes(reason)) {
        setError('Browser speech recognition is unavailable. Switching to microphone recording…');
        window.setTimeout(startVoiceRecording, 250);
      } else {
        setError(`Voice input failed: ${reason}. Check microphone permission and try again.`);
      }
    };
    recognition.onend = () => {
      setListening(false);
      recognitionRef.current = null;
    };
    recognitionRef.current = recognition;
    setListening(true);
    setError('');
    try {
      recognition.start();
    } catch {
      setListening(false);
      recognitionRef.current = null;
      startVoiceRecording();
    }
  }

  function updateMessage(message) {
    setMessages((current) => {
      const index = current.findIndex((item) => item.id === message.id);
      if (index < 0) return [...current, message];
      const updated = [...current];
      updated[index] = message;
      return updated;
    });
  }

  async function pollMessage(conversationId, messageId, initialMessage) {
    let current = initialMessage;
    let consecutiveErrors = 0;
    for (let attempt = 0; attempt < 120 && !TERMINAL_MESSAGE_STATUSES.includes(current.status); attempt += 1) {
      await new Promise((resolve) => window.setTimeout(resolve, 1500));
      try {
        const { data } = await api.get(`/chat/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}`);
        current = data.data;
        consecutiveErrors = 0;
        updateMessage(current);
      } catch (requestError) {
        consecutiveErrors += 1;
        if (consecutiveErrors >= 3) {
          current = messageFailure(current, requestError.response?.data?.error || 'Could not check provider status. Reopen this chat to refresh its saved responses.');
          updateMessage(current);
          return current;
        }
      }
    }
    if (!TERMINAL_MESSAGE_STATUSES.includes(current.status)) {
      current = messageFailure(current, 'No final result was recorded within 180 seconds. Retry this provider.');
      updateMessage(current);
    }
    return current;
  }

  async function sendMessage(event) {
    event.preventDefault();
    if (!prompt.trim() || sending || transcribing) return;
    setSending(true);
    setError('');
    let conversation = activeConversation;
    try {
      if (!conversation?.id) {
        conversation = await createConversation();
        if (!conversation) return;
      }
      const submittedAttachments = attachments;
      const { data } = await api.post(`/chat/conversations/${encodeURIComponent(conversation.id)}/messages`, {
        text: prompt.trim(),
        attachments: submittedAttachments.map(({ name, mimeType, kind, size, data: fileData, transcript }) => ({
          name, mimeType, kind, size, data: fileData, transcript,
        })),
      });
      const saved = {
        ...data.data,
        attachments: data.data.attachments.map((attachment) => ({
          ...attachment,
          preview: submittedAttachments.find((item) => item.id && item.name === attachment.name)?.preview || '',
        })),
      };
      setPrompt('');
      setAttachments([]);
      updateMessage(saved);
      const updatedConversation = {
        ...conversation,
        title: conversations.find((item) => item.id === conversation.id)?.title === 'New Chat'
          ? saved.text.slice(0, 72) : conversation.title,
        lastPreview: saved.text.slice(0, 240),
        lastMessageAt: saved.createdAt,
      };
      setActiveConversation(updatedConversation);
      updateConversationInList(updatedConversation);
      await pollMessage(conversation.id, saved.id, saved);
      await loadHistory();
    } catch (requestError) {
      setError(requestError.response?.data?.error || requestError.message || 'Could not send this message.');
    } finally {
      setSending(false);
    }
  }

  async function retryProvider(messageId, providerName) {
    if (!activeConversationId || retrying) return;
    setRetrying(`${messageId}:${providerName}`);
    setError('');
    try {
      const { data } = await api.post(
        `/chat/conversations/${encodeURIComponent(activeConversationId)}/messages/${encodeURIComponent(messageId)}/retry/${encodeURIComponent(providerName)}`,
      );
      updateMessage(data.data);
      await pollMessage(activeConversationId, messageId, data.data);
      await loadHistory();
    } catch (requestError) {
      setError(requestError.response?.data?.error || `Could not retry ${providerName}.`);
    } finally {
      setRetrying('');
    }
  }

  function toggleExpanded(messageId, providerId) {
    const key = `${messageId}:${providerId}`;
    setExpandedResponses((current) => ({ ...current, [key]: !current[key] }));
  }

  const groupedConversations = useMemo(() => {
    const groups = new Map([
      ['Today', []],
      ['Yesterday', []],
      ['Previous 7 Days', []],
      ['Older', []],
    ]);
    conversations.forEach((conversation) => {
      groups.get(historyGroup(conversation.lastMessageAt || conversation.updatedAt)).push(conversation);
    });
    return groups;
  }, [conversations]);
  const imageCount = attachments.filter((item) => item.kind === 'image').length;
  const firstName = user?.name?.trim().split(/\s+/)[0] || 'there';

  return (
    <div className="multi-chat-page">
      <aside className="multi-chat-history">
        <div className="multi-chat-history-header">
          <div>
            <span className="evaluation-overline"><span className="evaluation-live-dot" /> WORKSPACE</span>
            <h2>Chat History</h2>
          </div>
          <button type="button" className="multi-chat-new" onClick={createConversation}><Plus size={15} /> New Chat</button>
        </div>
        <label className="multi-chat-search">
          <Search size={15} />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search chats…" aria-label="Search chat history" />
        </label>
        {historyError && <div className="multi-chat-history-error" role="alert">{historyError}</div>}
        <div className="multi-chat-history-list">
          {loadingHistory ? <p className="multi-chat-history-state">Loading chat history…</p> : conversations.length === 0 ? (
            !historyError && <p className="multi-chat-history-state">{search ? 'No chats match your search.' : 'No saved chats yet. Start a new chat to begin.'}</p>
          ) : [...groupedConversations.entries()].map(([group, items]) => items.length > 0 && (
            <section className="multi-chat-history-group" key={group}>
              <h3>{group}</h3>
              {items.map((conversation) => (
                <div className={`multi-chat-history-item ${activeConversationId === conversation.id ? 'is-active' : ''}`} key={conversation.id}>
                  <button type="button" className="multi-chat-history-open" onClick={() => openConversation(conversation.id)}>
                    <strong>{conversation.title}</strong>
                    <span>{conversation.lastPreview || 'No messages yet'}</span>
                    <small>{formatTime(conversation.lastMessageAt || conversation.updatedAt)}</small>
                  </button>
                  <div className="multi-chat-history-actions">
                    <button type="button" aria-label={`Rename ${conversation.title}`} onClick={() => renameConversation(conversation)}><Pencil size={13} /></button>
                    <button type="button" aria-label={`Delete ${conversation.title}`} onClick={() => deleteConversation(conversation)}><Trash2 size={13} /></button>
                  </div>
                </div>
              ))}
            </section>
          ))}
        </div>
      </aside>

      <div className="multi-chat-content">
        <section className="multi-chat-hero" aria-label="Welcome">
          <div className="multi-chat-hero-mark"><Sparkles size={22} /></div>
          <div className="multi-chat-hero-copy">
            <h1>Hello {firstName} <span aria-hidden="true">👋</span></h1>
            <p>Ask anything. Compare models. Track performance.</p>
          </div>
          <div className="multi-chat-hero-art" aria-hidden="true">
            <span>Smarter insights,<br />better decisions</span>
            <div className="multi-chat-hero-orbit">
              <span className="multi-chat-orbit-chip gpt">GPT</span>
              <span className="multi-chat-orbit-chip claude">Claude</span>
              <span className="multi-chat-orbit-chip gemini">Gemini</span>
              <span className="multi-chat-orbit-chip llama">Llama</span>
              <div className="multi-chat-hero-bot"><BrainCircuit size={31} /></div>
            </div>
          </div>
        </section>

        <div className="multi-chat-workspace">
          <section className="multi-chat-main">
            <header className="multi-chat-titlebar">
              <div>
                <div className="evaluation-overline"><span className="evaluation-live-dot" /> MULTI-AI CHAT</div>
                <h2>Ask four AIs at once</h2>
                <p>One message, four independent provider responses.</p>
              </div>
              <div className="multi-chat-connected" aria-label="Connected AI providers">
                {PROVIDERS.map((provider) => <span key={provider.id} className={`multi-chat-provider-pill ${provider.color}`}>{provider.label}</span>)}
              </div>
            </header>

            <div className="multi-chat-thread" aria-live="polite">
              {loadingConversation ? <div className="multi-chat-state"><LoaderCircle size={18} className="evaluation-spin" /> Loading conversation…</div>
                : messages.length === 0 ? (
                  <div className="multi-chat-welcome">
                    <span className="multi-chat-welcome-mark"><BrainCircuit size={25} /></span>
                    <h2>{activeConversation ? activeConversation.title : 'Ask four AIs at once'}</h2>
                    <p>Your conversations are private to your account and saved automatically.</p>
                  </div>
                ) : messages.map((message) => (
                  <article className="multi-chat-turn" key={message.id}>
                    <div className="multi-chat-user-message">
                      <span className="multi-chat-user-avatar">You</span>
                      <div>
                        <p>{message.text}</p>
                        <AttachmentList attachments={message.attachments} readOnly />
                      </div>
                    </div>
                    <div className="multi-chat-response-grid">
                      {PROVIDERS.map((provider) => {
                        const response = message.responses?.find((item) => item.provider === provider.id);
                        const retryKey = `${message.id}:${provider.id}`;
                        return (
                          <ProviderResponse
                            key={provider.id}
                            response={response}
                            provider={provider}
                            messageId={message.id}
                            onRetry={retryProvider}
                            retrying={retrying === retryKey}
                            expanded={Boolean(expandedResponses[retryKey])}
                            onToggle={() => toggleExpanded(message.id, provider.id)}
                          />
                        );
                      })}
                    </div>
                  </article>
                ))}
              {error && <div className="multi-chat-error" role="alert"><AlertCircle size={15} />{error}</div>}
            </div>

            <section className="multi-chat-composer">
              <AttachmentList attachments={attachments} onRemove={removeAttachment} />
              <form onSubmit={sendMessage}>
                <label className="sr-only" htmlFor="multi-chat-prompt">Message</label>
                <textarea
                  id="multi-chat-prompt"
                  value={prompt}
                  onChange={(event) => setPrompt(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                      event.preventDefault();
                      event.currentTarget.form.requestSubmit();
                    }
                  }}
                  rows={3}
                  maxLength={12000}
                  placeholder="Ask anything… (e.g. explain this code, compare models, generate an idea)"
                  disabled={transcribing}
                />
                <div className="multi-chat-composer-footer">
                  <div className="multi-chat-input-tools">
                    <button type="button" onClick={() => imageInputRef.current?.click()} disabled={sending} aria-label="Upload image"><ImagePlus size={16} /><span>Image</span></button>
                    <button type="button" onClick={() => documentInputRef.current?.click()} disabled={sending} aria-label="Attach file"><FileText size={16} /><span>Files</span></button>
                    <small>{imageCount ? `${imageCount} image${imageCount > 1 ? 's' : ''} · Llama is text-only` : 'Images up to 4 MB · text files up to 1 MB'}</small>
                  </div>
                  <button type="submit" className="multi-chat-send" disabled={sending || transcribing || !prompt.trim()}>
                    {sending ? <><LoaderCircle size={16} className="evaluation-spin" /> Sending…</> : <><Send size={15} /> Send to All AIs</>}
                  </button>
                </div>
                <input ref={imageInputRef} type="file" accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp" multiple hidden onChange={(event) => addFiles(event.target.files, 'image')} />
                <input ref={documentInputRef} type="file" accept=".txt,.md,.csv,.json,text/plain,text/markdown,text/csv,application/json" multiple hidden onChange={(event) => addFiles(event.target.files, 'document')} />
                <input ref={audioInputRef} type="file" accept="audio/wav,audio/mpeg,audio/mp4,audio/webm,.wav,.mp3,.m4a,.mp4,.webm,.mpeg,.mpga" hidden onChange={transcribeAudio} />
              </form>
              <p className="multi-chat-input-note">Supported files: PNG, JPG, WEBP, TXT, MD, CSV, JSON. PDF and DOCX are not supported.</p>
            </section>
          </section>

        </div>
      </div>

    </div>
  );
}
