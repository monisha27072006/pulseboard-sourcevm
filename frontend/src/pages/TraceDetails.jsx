import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Activity, AlertCircle, ArrowLeft, CheckCircle2, Clock3, FileText, LoaderCircle, MessageSquareText, Wrench } from 'lucide-react';
import api from '../api/client';

function formatDate(value) {
  return value ? new Date(value).toLocaleString() : 'Not recorded';
}

function CallDetails({ call }) {
  const status = (call.status || 'unknown').toLowerCase();
  return (
    <article className="trace-detail-card">
      <div className="trace-detail-head">
        <div><span className="evaluation-overline">REQUEST TRACE</span><h2>{call.requestId || String(call._id)}</h2></div>
        <span className={`trace-status ${status === 'success' ? 'success' : 'failed'}`}>{status === 'success' ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}{call.status || 'Unknown'}</span>
      </div>
      <div className="trace-detail-meta">
        <span><MessageSquareText size={15} />{call.model || 'Unknown model'}{call.provider && ` · ${call.provider}`}</span>
        <span><Clock3 size={15} />{formatDate(call.createdAt)}</span>
        {call.sessionId && <span><Activity size={15} />Session {call.sessionId}</span>}
      </div>
      <div className="trace-metrics">
        <div><span>Input tokens</span><strong>{call.inputTokens ?? '—'}</strong></div>
        <div><span>Output tokens</span><strong>{call.outputTokens ?? '—'}</strong></div>
        <div><span>Total tokens</span><strong>{call.totalTokens ?? '—'}</strong></div>
        <div><span>Latency</span><strong>{call.latencyMs == null ? '—' : `${call.latencyMs} ms`}</strong></div>
        <div><span>Cost</span><strong>{call.costUsd == null ? '—' : `$${Number(call.costUsd).toFixed(4)}`}</strong></div>
      </div>
      <section className="trace-content-block"><h3><FileText size={15} /> User prompt</h3><p>{call.prompt || 'No prompt recorded'}</p></section>
      {call.systemPrompt && <section className="trace-content-block"><h3>System prompt</h3><p>{call.systemPrompt}</p></section>}
      <section className="trace-content-block"><h3><MessageSquareText size={15} /> Generated response</h3><p>{call.response || 'No response recorded'}</p></section>
      {call.errorMessage && <section className="trace-content-block trace-error-detail"><h3><AlertCircle size={15} /> Error detail</h3><p>{call.errorMessage}</p></section>}
      {Array.isArray(call.toolCalls) && call.toolCalls.length > 0 && <section className="trace-content-block"><h3><Wrench size={15} /> Tool calls</h3><pre>{JSON.stringify(call.toolCalls, null, 2)}</pre></section>}
      {Array.isArray(call.retrievedDocuments) && call.retrievedDocuments.length > 0 && <section className="trace-content-block"><h3>Retrieved documents</h3><pre>{JSON.stringify(call.retrievedDocuments, null, 2)}</pre></section>}
      {call.metadata && Object.keys(call.metadata).length > 0 && <details className="trace-content-block"><summary>Metadata</summary><pre>{JSON.stringify(call.metadata, null, 2)}</pre></details>}
    </article>
  );
}

function TraceDetails({ sessionMode = false }) {
  const { callId, sessionId } = useParams();
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const key = sessionMode ? sessionId : callId;

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    setError('');
    const path = sessionMode
      ? `/evaluations/sessions/${encodeURIComponent(sessionId)}`
      : `/evaluations/calls/${encodeURIComponent(callId)}`;
    api.get(path)
      .then(({ data }) => {
        if (mounted) setRecords(sessionMode ? data.data || [] : [data]);
      })
      .catch((requestError) => {
        if (mounted) setError(requestError.response?.data?.error || 'Unable to load this trace.');
      })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [key, sessionMode, callId, sessionId]);

  return (
    <div className="trace-detail-page">
      <Link className="trace-back-link" to="/evaluation"><ArrowLeft size={15} /> Back to Multi-AI Chat</Link>
      <header>
        <span className="evaluation-overline">{sessionMode ? 'SESSION REPLAY' : 'CALL TRACE'}</span>
        <h1>{sessionMode ? `Session ${sessionId}` : 'LLM request trace'}</h1>
        <p>{sessionMode ? 'Calls recorded in this session, in chronological order.' : 'Original request context used by the evaluators.'}</p>
      </header>
      {loading && <div className="evaluation-loading"><LoaderCircle size={18} /> Loading trace…</div>}
      {error && <div className="evaluation-error-banner"><AlertCircle size={16} />{error}</div>}
      {!loading && !error && records.map((call) => <CallDetails key={String(call._id)} call={call} />)}
    </div>
  );
}

export function CallTraceDetailPage() {
  return <TraceDetails />;
}

export function SessionTraceDetailPage() {
  return <TraceDetails sessionMode />;
}
