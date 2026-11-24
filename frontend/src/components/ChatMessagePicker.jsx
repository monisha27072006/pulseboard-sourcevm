import { AlertCircle, LoaderCircle, RotateCw } from 'lucide-react';

function messageLabel(message) {
  const timestamp = message.createdAt && Number.isFinite(new Date(message.createdAt).getTime())
    ? new Date(message.createdAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })
    : 'Time unavailable';
  return `${timestamp} · ${(message.text || '').replace(/\s+/g, ' ').slice(0, 90) || 'Empty prompt'}`;
}

export default function ChatMessagePicker({ data }) {
  const {
    conversations,
    selectedConversationId,
    messages,
    selectedMessageId,
    loading,
    error,
    selectConversation,
    selectMessage,
    refresh,
  } = data;

  return (
    <section className="ai-observability-picker" aria-label="Select chat response">
      <label>
        <span>Conversation</span>
        <select
          value={selectedConversationId}
          onChange={(event) => selectConversation(event.target.value)}
          disabled={!conversations.length}
        >
          {!conversations.length && <option value="">No conversations available</option>}
          {conversations.map((conversation) => (
            <option key={conversation.id} value={conversation.id}>
              {conversation.title || 'Untitled conversation'}
            </option>
          ))}
        </select>
      </label>

      <label>
        <span>Prompt / response</span>
        <select
          value={selectedMessageId}
          onChange={(event) => selectMessage(event.target.value)}
          disabled={!messages.length}
        >
          {!messages.length && <option value="">No messages available</option>}
          {messages.map((message) => {
            const id = String(message.id || message._id);
            return <option key={id} value={id}>{messageLabel(message)}</option>;
          })}
        </select>
      </label>

      {loading && <span className="ai-observability-picker-state"><LoaderCircle size={14} className="ai-observability-spin" /> Refreshing saved chat data</span>}
      {error && (
        <div className="ai-observability-picker-error" role="status">
          <AlertCircle size={14} />
          <span>{error}</span>
          <button type="button" onClick={refresh} aria-label="Retry loading chat data"><RotateCw size={13} />Retry</button>
        </div>
      )}
      {!loading && !error && !conversations.length && (
        <p className="ai-observability-picker-empty">Send a prompt in Multi-AI Chat first. Saved responses will appear here.</p>
      )}
    </section>
  );
}
