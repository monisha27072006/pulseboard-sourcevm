import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../api/client';
import { subscribeToChatMessageSubmitted } from '../utils/chatObservabilityEvents';

const CONVERSATION_REFRESH_MS = 3000;
const MESSAGE_REFRESH_MS = 1000;

export default function useChatObservabilityData() {
  const [conversations, setConversations] = useState([]);
  const [selectedConversationId, setSelectedConversationId] = useState('');
  const [messages, setMessages] = useState([]);
  const [selectedMessageId, setSelectedMessageId] = useState('');
  const [loadingConversations, setLoadingConversations] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [error, setError] = useState('');
  const [conversationRevision, setConversationRevision] = useState(0);
  const selectedConversationRef = useRef('');
  const selectedMessageRef = useRef('');
  const lastMessageAtRef = useRef('');
  const followLatestConversationRef = useRef(true);
  const followLatestMessageRef = useRef(true);

  const loadConversations = useCallback(async (initial = false) => {
    try {
      const { data } = await api.get('/chat/conversations');
      if (!Array.isArray(data?.data)) throw new Error('Chat history returned an unexpected response.');
      setConversations(data.data);

      const newestId = data.data[0]?.id || '';
      const selectedConversation = data.data.find((conversation) => (
        conversation.id === selectedConversationRef.current
      ));
      const newestMessageAt = selectedConversation?.lastMessageAt || selectedConversation?.updatedAt || '';
      if (newestMessageAt && newestMessageAt !== lastMessageAtRef.current) {
        if (lastMessageAtRef.current) setConversationRevision((revision) => revision + 1);
        lastMessageAtRef.current = newestMessageAt;
      }

      const selectedStillExists = data.data.some((conversation) => (
        conversation.id === selectedConversationRef.current
      ));
      const nextId = followLatestConversationRef.current || !selectedStillExists
        ? newestId
        : selectedConversationRef.current;
      if (nextId !== selectedConversationRef.current) {
        selectedConversationRef.current = nextId;
        lastMessageAtRef.current = '';
        setSelectedConversationId(nextId);
        selectedMessageRef.current = '';
        setSelectedMessageId('');
        followLatestMessageRef.current = true;
      }
      setError('');
    } catch (requestError) {
      setError(requestError.response?.data?.error || requestError.message || 'Could not load chat history.');
    } finally {
      if (initial) setLoadingConversations(false);
    }
  }, []);

  useEffect(() => {
    loadConversations(true);
    const timer = window.setInterval(() => loadConversations(), CONVERSATION_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [loadConversations]);

  useEffect(() => subscribeToChatMessageSubmitted((event) => {
    if (!event?.conversationId || !event?.messageId) return;
    followLatestConversationRef.current = true;
    followLatestMessageRef.current = true;
    selectedConversationRef.current = event.conversationId;
    selectedMessageRef.current = event.messageId;
    lastMessageAtRef.current = '';
    setSelectedConversationId(event.conversationId);
    setSelectedMessageId(event.messageId);
    setConversationRevision((revision) => revision + 1);
    loadConversations();
  }), [loadConversations]);

  useEffect(() => {
    if (!selectedConversationId) {
      setMessages([]);
      setLoadingMessages(false);
      return undefined;
    }

    let active = true;
    setLoadingMessages(true);
    async function loadMessages() {
      try {
        const { data } = await api.get(`/chat/conversations/${encodeURIComponent(selectedConversationId)}`);
        if (!active) return;
        const nextMessages = Array.isArray(data?.data?.messages) ? data.data.messages : [];
        setMessages(nextMessages);
        const currentExists = nextMessages.some((message) => (
          String(message.id || message._id) === selectedMessageRef.current
        ));
        const nextMessageId = followLatestMessageRef.current || !currentExists
          ? String(nextMessages[nextMessages.length - 1]?.id || nextMessages[nextMessages.length - 1]?._id || '')
          : selectedMessageRef.current;
        if (nextMessageId !== selectedMessageRef.current) {
          selectedMessageRef.current = nextMessageId;
          setSelectedMessageId(nextMessageId);
        }
        setError('');
      } catch (requestError) {
        if (active) setError(requestError.response?.data?.error || requestError.message || 'Could not load messages for this conversation.');
      } finally {
        if (active) setLoadingMessages(false);
      }
    }
    loadMessages();
    return () => { active = false; };
  }, [selectedConversationId, conversationRevision]);

  useEffect(() => {
    if (!selectedConversationId || !selectedMessageId) return undefined;
    let active = true;
    let inFlight = false;

    async function refreshSelectedMessage() {
      if (inFlight) return;
      inFlight = true;
      try {
        const { data } = await api.get(
          `/chat/conversations/${encodeURIComponent(selectedConversationId)}/messages/${encodeURIComponent(selectedMessageId)}`,
        );
        if (!active || !data?.data) return;
        const updated = data.data;
        setMessages((current) => current.map((message) => (
          String(message.id || message._id) === selectedMessageId ? { ...message, ...updated } : message
        )));
        setError('');
      } catch (requestError) {
        if (active) setError(requestError.response?.data?.error || requestError.message || 'Could not refresh the selected chat message.');
      } finally {
        inFlight = false;
      }
    }

    refreshSelectedMessage();
    const timer = window.setInterval(refreshSelectedMessage, MESSAGE_REFRESH_MS);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [selectedConversationId, selectedMessageId]);

  const selectConversation = useCallback((conversationId) => {
    followLatestConversationRef.current = conversations[0]?.id === conversationId;
    followLatestMessageRef.current = true;
    selectedConversationRef.current = conversationId;
    selectedMessageRef.current = '';
    lastMessageAtRef.current = '';
    setSelectedConversationId(conversationId);
    setSelectedMessageId('');
  }, [conversations]);

  const selectMessage = useCallback((messageId) => {
    followLatestMessageRef.current = false;
    selectedMessageRef.current = messageId;
    setSelectedMessageId(messageId);
  }, []);

  const refresh = useCallback(() => loadConversations(), [loadConversations]);
  const selectedMessage = messages.find((message) => (
    String(message.id || message._id) === selectedMessageId
  )) || null;

  return {
    conversations,
    selectedConversationId,
    messages,
    selectedMessageId,
    selectedMessage,
    loading: loadingConversations || loadingMessages,
    error,
    selectConversation,
    selectMessage,
    refresh,
  };
}
