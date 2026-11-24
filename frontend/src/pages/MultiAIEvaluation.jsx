import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle, AudioLines, Camera, CheckCircle2, ChevronDown, ChevronUp, Copy, FileText, ImagePlus,
  LoaderCircle, Mic, MicOff, Pencil, Plus, Radio, Square, PanelLeftClose, PanelLeftOpen, RotateCw,
  Search, Send, Sparkles, Trash2, X,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import api from '../api/client';
import RecommendedModelIndicator from '../components/RecommendedModelIndicator';
import { publishChatMessageSubmitted, publishKnowledgeGraphUpdate } from '../utils/chatObservabilityEvents';
import {
  getProviderResponseMap, getResponseText, isSuccessfulResponse,
} from '../utils/chatResponses';

const PROVIDERS = [
  { id: 'Gemini', label: 'Gemini', color: 'gemini' },
  { id: 'Groq', label: 'Groq', color: 'gpt' },
  { id: 'Qwen', label: 'Qwen · Groq', color: 'claude' },
  { id: 'OpenRouter', label: 'OpenRouter · Free', color: 'llama' },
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

function ProviderResponse({
  response, provider, messageId, messageStatus, recommendation, onRetry, retrying, expanded, onToggle, retryable,
}) {
  const status = response?.status || 'pending';
  const answer = getResponseText(response?.response);
  const ready = isSuccessfulResponse(response);
  const terminal = TERMINAL_MESSAGE_STATUSES.includes(messageStatus);
  const failed = status === 'failed'
    || (status === 'completed' && !ready)
    || (terminal && !ready);
  const isRecommended = recommendation?.recommendedProvider === provider.id;
  const isFallbackSelected = recommendation?.selectionStatus === 'fallback'
    && recommendation?.selectedProvider === provider.id;
  const availability = recommendation?.availability?.find((item) => item.provider === provider.id);
  async function copyAnswer() {
    try {
      await navigator.clipboard?.writeText(answer);
    } catch {
      // Clipboard access can be unavailable outside secure browser contexts.
    }
  }

  return (
    <article className={`multi-chat-response-card provider-${provider.color} ${failed ? 'has-error' : ''} ${isRecommended ? 'is-recommended' : ''} ${isFallbackSelected ? 'is-fallback-selected' : ''}`}>
      <header className="multi-chat-response-header">
        <div className="multi-chat-provider-name">
          <span className={`multi-chat-provider-mark ${provider.color}`}>{provider.label.slice(0, 1)}</span>
          <div>
            <strong>{provider.label}</strong>
            <small>{response?.model || 'Model not available'}{response?.route ? ` · ${response.route}` : ''}</small>
            <span className="multi-chat-routing-tags">
              {isRecommended && <span>Recommended</span>}
              {isFallbackSelected && <span className="is-fallback">Successful fallback</span>}
              {!isRecommended && !isFallbackSelected && <span>Participating model</span>}
              {availability?.status.startsWith('Unavailable') && <span className="is-fallback">{availability.status}</span>}
            </span>
          </div>
        </div>
        <span className={`multi-chat-status ${ready ? 'is-complete' : failed ? 'is-failed' : ''}`}>
          {ready ? <CheckCircle2 size={14} /> : failed ? <AlertCircle size={14} /> : <LoaderCircle size={14} className="evaluation-spin" />}
          {ready ? 'Success' : failed ? 'Error' : retrying ? 'Retrying' : 'Generating'}
        </span>
      </header>
      {ready ? (
        <>
          <div className={`multi-chat-answer ${expanded ? 'is-expanded' : ''}`}>
            <ReactMarkdown>{answer}</ReactMarkdown>
          </div>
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
          <p>{response?.error || (status === 'completed'
            ? 'The provider did not return a valid, non-empty text response.'
            : 'This model did not return a response.')}</p>
          {retryable && (
            <button type="button" onClick={() => onRetry(messageId, provider.id)} disabled={retrying}>
              {retrying ? <LoaderCircle size={14} className="evaluation-spin" /> : <RotateCw size={14} />}
              Retry {provider.label}
            </button>
          )}
        </div>
      ) : (
        <p className="multi-chat-waiting">Waiting for this model’s answer…</p>
      )}
    </article>
  );
}

export default function MultiAIEvaluation() {
  const [historyOpen, setHistoryOpen] = useState(() => window.matchMedia('(min-width: 900px)').matches);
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
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [error, setError] = useState('');
  const [historyError, setHistoryError] = useState('');
  const [expandedResponses, setExpandedResponses] = useState({});
  const imageInputRef = useRef(null);
  const promptInputRef = useRef(null);
  const cameraVideoRef = useRef(null);
  const cameraStreamRef = useRef(null);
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
      if (!Array.isArray(data?.data)) {
        throw new Error('The chat history service returned an unexpected response.');
      }
      setConversations(data.data);
      setHistoryError('');
    } catch (requestError) {
      const status = requestError.response?.status;
      const message = requestError.response?.data?.error;
      setHistoryError(message || (status === 401
        ? 'Your session has expired. Sign in again to load chat history.'
        : status
          ? `Chat history request failed (${status}). Try again.`
          : requestError.message === 'The chat history service returned an unexpected response.'
            ? requestError.message
            : 'Could not reach the chat history service. Check the backend connection and try again.'));
    } finally {
      setLoadingHistory(false);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => loadHistory(search), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (!promptInputRef.current) return;
    promptInputRef.current.style.height = 'auto';
    promptInputRef.current.style.height = `${Math.min(promptInputRef.current.scrollHeight, 160)}px`;
  }, [prompt]);

  useEffect(() => () => {
    recognitionRef.current?.stop();
    recorderRef.current?.stop();
    voiceStreamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  useEffect(() => {
    if (!cameraOpen) return undefined;
    let active = true;
    setCameraError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera access is not supported in this browser.');
      return () => { active = false; };
    }

    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
      .then((stream) => {
        if (!active) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        cameraStreamRef.current = stream;
        if (cameraVideoRef.current) cameraVideoRef.current.srcObject = stream;
      })
      .catch((cameraAccessError) => {
        if (active) {
          setCameraError(cameraAccessError.name === 'NotAllowedError'
            ? 'Camera permission was denied. Allow camera access, then try again.'
            : 'Could not start the camera. Check that a camera is connected and available.');
        }
      });

    return () => {
      active = false;
      cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
      cameraStreamRef.current = null;
    };
  }, [cameraOpen]);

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
      setMessages((data.data.messages || []).map((message) => ({
        ...message,
        responses: [...getProviderResponseMap(message.responses).values()],
      })));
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
      if (promptInputRef.current) promptInputRef.current.style.height = '';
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

  async function captureCameraImage() {
    const video = cameraVideoRef.current;
    if (!video?.videoWidth || !video.videoHeight) {
      setCameraError('The camera is still starting. Try capturing again in a moment.');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88));
    if (!blob) {
      setCameraError('Could not capture an image from the camera.');
      return;
    }
    const file = new File([blob], `camera-${Date.now()}.jpg`, { type: 'image/jpeg' });
    await addFiles([file], 'image');
    setCameraOpen(false);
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

  function toggleAudioRecording() {
    if (recordingVoice) {
      recorderRef.current?.stop();
      return;
    }
    if (!listening && !transcribing) startVoiceRecording();
  }

  function updateMessage(message) {
    setMessages((current) => {
      const index = current.findIndex((item) => item.id === message.id);
      if (index < 0) return [...current, message];
      const updated = [...current];
      updated[index] = { ...updated[index], ...message };
      return updated;
    });
  }

  async function pollMessage(conversationId, messageId, initialMessage) {
    let current = initialMessage;
    let consecutiveErrors = 0;
    for (let attempt = 0; attempt < 120 && !TERMINAL_MESSAGE_STATUSES.includes(current.status); attempt += 1) {
      await new Promise((resolve) => window.setTimeout(resolve, 800));
      try {
        const { data } = await api.get(`/chat/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}`);
        current = data.data;
        consecutiveErrors = 0;
        updateMessage(current);
        publishKnowledgeGraphUpdate({
          type: 'execution',
          conversationId: String(conversationId),
          messageId: String(messageId),
          message: current,
        });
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
      publishKnowledgeGraphUpdate({
        type: 'execution',
        conversationId: String(conversation.id),
        messageId: String(saved.id),
        message: saved,
      });
      publishChatMessageSubmitted({
        conversationId: String(conversation.id),
        messageId: String(saved.id),
        message: saved,
      });
      setPrompt('');
      if (promptInputRef.current) promptInputRef.current.style.height = '';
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
      publishChatMessageSubmitted({
        conversationId: String(activeConversationId),
        messageId: String(messageId),
        message: data.data,
      });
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

  return (
    <div className={`multi-chat-page ${historyOpen ? 'is-history-open' : 'is-history-collapsed'}`}>
      <aside className="multi-chat-history">
        <div className="multi-chat-history-header">
          <div>
            <span className="evaluation-overline"><span className="evaluation-live-dot" /> WORKSPACE</span>
            <div className="multi-chat-history-title">
              <h2>Chat History</h2>
            </div>
          </div>
          <button type="button" className="multi-chat-new" onClick={createConversation}><Plus size={15} /> New Chat</button>
        </div>
        <label className="multi-chat-search">
          <Search size={15} />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search chats…" aria-label="Search chat history" />
        </label>
        {historyError && (
          <div className="multi-chat-history-error" role="alert">
            <span>{historyError}</span>
            <button type="button" onClick={() => loadHistory()} disabled={loadingHistory}>
              {loadingHistory && <LoaderCircle size={13} className="evaluation-spin" />}
              Retry
            </button>
          </div>
        )}
        <div className="multi-chat-history-list">
          {loadingHistory ? (
            <p className="multi-chat-history-state"><LoaderCircle size={14} className="evaluation-spin" /> Loading conversations…</p>
          ) : conversations.length === 0 ? (
            !historyError && <p className="multi-chat-history-state">{search ? 'No chats match your search.' : 'No conversations yet. Start a new chat.'}</p>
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

      {historyOpen && (
        <button
          type="button"
          className="multi-chat-history-backdrop"
          aria-label="Close chat history"
          onClick={() => setHistoryOpen(false)}
        />
      )}
      <div className="multi-chat-content">
        <div className="multi-chat-workspace">
          <section className="multi-chat-main">
            <header className="multi-chat-titlebar">
              <div className="multi-chat-heading">
                <button
                  type="button"
                  className="multi-chat-history-toggle"
                  onClick={() => setHistoryOpen((open) => !open)}
                  aria-label={historyOpen ? 'Collapse chat history' : 'Expand chat history'}
                  aria-expanded={historyOpen}
                  title={historyOpen ? 'Collapse chat history' : 'Expand chat history'}
                >
                  {historyOpen ? <PanelLeftClose size={16} /> : <PanelLeftOpen size={16} />}
                </button>
              </div>
              <div className="multi-chat-connected" aria-label="Connected AI providers">
                {PROVIDERS.map((provider) => <span key={provider.id} className={`multi-chat-provider-pill ${provider.color}`}>{provider.label}</span>)}
              </div>
            </header>

            <div className="multi-chat-thread" aria-live="polite">
              {loadingConversation ? <div className="multi-chat-state"><LoaderCircle size={18} className="evaluation-spin" /> Loading conversation…</div>
                : messages.length === 0 ? (
                  <div className="multi-chat-welcome">
                    <p>{activeConversation ? activeConversation.title : 'Your messages and AI responses will appear here.'}</p>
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
                    <RecommendedModelIndicator recommendation={message.recommendation} />
                    <div className="multi-chat-response-grid">
                      {PROVIDERS.map((provider) => {
                        const response = getProviderResponseMap(message.responses).get(provider.id);
                        const retryKey = `${message.id}:${provider.id}`;
                        return (
                          <ProviderResponse
                            key={provider.id}
                            response={response}
                            provider={provider}
                            messageId={message.id}
                            messageStatus={message.status}
                            recommendation={message.recommendation}
                            onRetry={retryProvider}
                            retrying={retrying === retryKey}
                            expanded={Boolean(expandedResponses[retryKey])}
                            onToggle={() => toggleExpanded(message.id, provider.id)}
                            retryable={PROVIDERS.some((current) => current.id === provider.id)}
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
                  ref={promptInputRef}
                  id="multi-chat-prompt"
                  value={prompt}
                  onChange={(event) => {
                    const nextPrompt = event.target.value;
                    setPrompt(nextPrompt);
                    publishKnowledgeGraphUpdate({
                      type: 'typing',
                      conversationId: String(activeConversationId || ''),
                      prompt: nextPrompt,
                    });
                    event.target.style.height = 'auto';
                    event.target.style.height = `${Math.min(event.target.scrollHeight, 160)}px`;
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                      event.preventDefault();
                      event.currentTarget.form.requestSubmit();
                    }
                  }}
                  rows={2}
                  maxLength={12000}
                  placeholder="Ask anything..."
                  disabled={transcribing}
                />
                <div className="multi-chat-composer-footer">
                  <div className="multi-chat-input-tools">
                    <button type="button" onClick={() => imageInputRef.current?.click()} disabled={sending} aria-label="Upload image" title="Upload image"><ImagePlus size={17} /><span>Image</span></button>
                    <button type="button" onClick={() => setCameraOpen(true)} disabled={sending} aria-label="Capture from camera" title="Capture from camera"><Camera size={17} /><span>Camera</span></button>
                    <button type="button" onClick={() => documentInputRef.current?.click()} disabled={sending} aria-label="Attach files" title="Attach files"><FileText size={17} /><span>Files</span></button>
                    <button type="button" onClick={() => audioInputRef.current?.click()} disabled={sending || transcribing} aria-label="Upload audio" title="Upload audio"><AudioLines size={17} /><span>Audio</span></button>
                    <button
                      type="button"
                      className={listening || recordingVoice ? 'is-listening' : ''}
                      onClick={toggleVoiceInput}
                      disabled={sending || transcribing}
                      aria-label={recordingVoice ? 'Stop audio recording' : listening ? 'Listening for voice input' : 'Start voice input'}
                      aria-pressed={listening || recordingVoice}
                      title={recordingVoice ? 'Stop recording' : listening ? 'Listening…' : 'Voice input'}
                    >
                      {recordingVoice ? <MicOff size={17} /> : <Mic size={17} />}
                      <span>{recordingVoice ? 'Stop' : listening ? 'Listening' : 'Voice'}</span>
                    </button>
                    <button
                      type="button"
                      className={recordingVoice ? 'is-listening' : ''}
                      onClick={toggleAudioRecording}
                      disabled={sending || transcribing || listening}
                      aria-label={recordingVoice ? 'Stop audio recording' : 'Start audio recording'}
                      aria-pressed={recordingVoice}
                      title={recordingVoice ? 'Stop audio recording' : 'Record audio'}
                    >
                      {recordingVoice ? <Square size={16} /> : <Radio size={17} />}
                      <span>{recordingVoice ? 'Stop' : 'Record'}</span>
                    </button>
                  </div>
                  <button type="submit" className="multi-chat-send" disabled={sending || transcribing || !prompt.trim()}>
                    {sending ? <><LoaderCircle size={16} className="evaluation-spin" /> Sending…</> : <><Send size={15} /> Send to All AIs</>}
                  </button>
                </div>
                <input ref={imageInputRef} type="file" accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp" multiple hidden onChange={(event) => addFiles(event.target.files, 'image')} />
                <input ref={documentInputRef} type="file" accept=".txt,.md,.csv,.json,text/plain,text/markdown,text/csv,application/json" multiple hidden onChange={(event) => addFiles(event.target.files, 'document')} />
                <input ref={audioInputRef} type="file" accept="audio/wav,audio/mpeg,audio/mp4,audio/webm,.wav,.mp3,.m4a,.mp4,.webm,.mpeg,.mpga" hidden onChange={transcribeAudio} />
              </form>
            </section>
            {cameraOpen && (
              <div className="multi-chat-camera-backdrop" role="presentation" onMouseDown={(event) => {
                if (event.target === event.currentTarget) setCameraOpen(false);
              }}>
                <section className="multi-chat-camera-dialog" role="dialog" aria-modal="true" aria-labelledby="multi-chat-camera-title">
                  <header>
                    <h2 id="multi-chat-camera-title">Capture an image</h2>
                    <button type="button" onClick={() => setCameraOpen(false)} aria-label="Close camera"><X size={17} /></button>
                  </header>
                  {cameraError
                    ? <p className="multi-chat-camera-error" role="alert">{cameraError}</p>
                    : <video ref={cameraVideoRef} autoPlay muted playsInline aria-label="Camera preview" />}
                  <footer>
                    <button type="button" className="multi-chat-secondary-button" onClick={() => setCameraOpen(false)}>Cancel</button>
                    <button type="button" className="multi-chat-send" onClick={captureCameraImage} disabled={Boolean(cameraError)}>Capture photo</button>
                  </footer>
                </section>
              </div>
            )}
          </section>

        </div>
      </div>

    </div>
  );
}
