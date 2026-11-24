export const CHAT_MESSAGE_SUBMITTED_EVENT = 'pulseboard:chat-message-submitted';
export const CHAT_KNOWLEDGE_GRAPH_EVENT = 'pulseboard:knowledge-graph-live-update';
const CHANNEL_NAME = 'pulseboard-chat-observability';

function broadcast(detail) {
  if (typeof BroadcastChannel === 'undefined') return;
  const channel = new BroadcastChannel(CHANNEL_NAME);
  channel.postMessage(detail);
  channel.close();
}

export function publishChatMessageSubmitted(detail) {
  const submitted = { ...detail, type: 'submitted' };
  window.dispatchEvent(new CustomEvent(CHAT_MESSAGE_SUBMITTED_EVENT, { detail: submitted }));
  window.dispatchEvent(new CustomEvent(CHAT_KNOWLEDGE_GRAPH_EVENT, { detail: submitted }));
  broadcast(submitted);
}

export function publishKnowledgeGraphUpdate(detail) {
  window.dispatchEvent(new CustomEvent(CHAT_KNOWLEDGE_GRAPH_EVENT, { detail }));
  broadcast(detail);
}

export function subscribeToChatMessageSubmitted(listener) {
  const onWindowEvent = (event) => listener(event.detail);
  window.addEventListener(CHAT_MESSAGE_SUBMITTED_EVENT, onWindowEvent);
  if (typeof BroadcastChannel === 'undefined') {
    return () => window.removeEventListener(CHAT_MESSAGE_SUBMITTED_EVENT, onWindowEvent);
  }
  const channel = new BroadcastChannel(CHANNEL_NAME);
  const onChannelMessage = (event) => {
    if (event.data?.type === 'submitted') listener(event.data);
  };
  channel.addEventListener('message', onChannelMessage);
  return () => {
    window.removeEventListener(CHAT_MESSAGE_SUBMITTED_EVENT, onWindowEvent);
    channel.removeEventListener('message', onChannelMessage);
    channel.close();
  };
}

export function subscribeToKnowledgeGraphUpdates(listener) {
  const onWindowEvent = (event) => listener(event.detail);
  window.addEventListener(CHAT_KNOWLEDGE_GRAPH_EVENT, onWindowEvent);
  if (typeof BroadcastChannel === 'undefined') {
    return () => window.removeEventListener(CHAT_KNOWLEDGE_GRAPH_EVENT, onWindowEvent);
  }
  const channel = new BroadcastChannel(CHANNEL_NAME);
  const onChannelMessage = (event) => listener(event.data);
  channel.addEventListener('message', onChannelMessage);
  return () => {
    window.removeEventListener(CHAT_KNOWLEDGE_GRAPH_EVENT, onWindowEvent);
    channel.removeEventListener('message', onChannelMessage);
    channel.close();
  };
}
