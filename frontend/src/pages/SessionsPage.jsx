import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { RotateCw, TriangleAlert } from 'lucide-react';
import Badge from '../components/Badge';
import api from '../api/client';

function formatTime(value) {
  if (!value || !Number.isFinite(new Date(value).getTime())) return 'Unavailable';
  return new Date(value).toLocaleString();
}

function formatDuration(durationMs) {
  if (!Number.isFinite(durationMs) || durationMs < 0) return 'Unavailable';
  if (durationMs < 1000) return `${durationMs} ms`;
  const seconds = Math.floor(durationMs / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = seconds % 60;
  return [hours ? `${hours}h` : '', minutes ? `${minutes}m` : '', `${remainingSeconds}s`].filter(Boolean).join(' ');
}

function formatTokens(usage, callCount) {
  if (!usage || usage.total == null) return 'Unavailable';
  const reported = usage.complete ? '' : ` (${usage.reportedCalls} of ${callCount} calls reported)`;
  return `${usage.total.toLocaleString()}${reported}`;
}

function statusTone(value) {
  if (value === 'completed') return 'success';
  if (value === 'failed') return 'failed';
  if (value === 'running') return 'running';
  return 'info';
}

export function SessionsPage() {
  const [sessions, setSessions] = useState([]);
  const [selectedSessionId, setSelectedSessionId] = useState('');
  const [selectedSession, setSelectedSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState('');

  async function loadSessions(silent = false) {
    if (!silent) setLoading(true);
    try {
      const { data } = await api.get('/sessions');
      const nextSessions = data.data || [];
      setSessions(nextSessions);
      setError('');
      if (selectedSessionId && !nextSessions.some((session) => session.sessionId === selectedSessionId)) {
        setSelectedSessionId('');
        setSelectedSession(null);
      }
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'Could not load session records. Check your connection and try again.');
    } finally {
      if (!silent) setLoading(false);
    }
  }

  useEffect(() => {
    loadSessions();
    const refreshId = window.setInterval(() => loadSessions(true), 10000);
    return () => window.clearInterval(refreshId);
  }, []);

  async function openSession(sessionId) {
    if (selectedSessionId === sessionId) {
      setSelectedSessionId('');
      setSelectedSession(null);
      return;
    }
    setSelectedSessionId(sessionId);
    setSelectedSession(null);
    setDetailLoading(true);
    setError('');
    try {
      const { data } = await api.get(`/sessions/${encodeURIComponent(sessionId)}`);
      setSelectedSession(data.data);
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'Could not load this session replay.');
    } finally {
      setDetailLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <header className="page-header">
        <h1>Session Tracking &amp; Replay</h1>
        <p className="subtitle">Review real LLM requests and tool executions grouped by their stored session IDs.</p>
      </header>

      {error && (
        <div className="evaluation-error-banner" role="alert">
          <TriangleAlert size={16} />
          {error}
          <button type="button" onClick={() => loadSessions()}><RotateCw size={14} /> Retry</button>
        </div>
      )}
      {loading ? (
        <div className="card section-card">Loading session records…</div>
      ) : sessions.length === 0 ? (
        <div className="card section-card">
          <h2 className="font-display text-sm font-semibold text-text">No sessions yet</h2>
          <p className="text-sm text-muted">Sessions appear here after authenticated LLM calls are recorded with their backend-generated session IDs.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          {sessions.map((session) => (
            <button
              type="button"
              key={session.sessionId}
              onClick={() => openSession(session.sessionId)}
              aria-expanded={selectedSessionId === session.sessionId}
              className="card section-card text-left"
            >
              <div className="session-header">
                <div>
                  <p className="section-tag">Session</p>
                  <h3 className="break-all">{session.sessionId}</h3>
                </div>
                <Badge tone={statusTone(session.status)}>{session.status}</Badge>
              </div>
              <div className="session-meta">
                <span>User: {session.user?.name || session.user?.email || 'Unavailable'}</span>
                <span>Created: {formatTime(session.createdAt)}</span>
                <span>Started: {formatTime(session.startedAt)}</span>
                <span>Duration: {formatDuration(session.durationMs)}</span>
              </div>
              <div className="session-stats">
                <div><strong>{session.llmCallCount}</strong><span>LLM calls</span></div>
                <div><strong>{session.toolCallCount}</strong><span>Tool calls</span></div>
                <div><strong>{formatTokens(session.tokenUsage?.total, session.llmCallCount)}</strong><span>Reported tokens</span></div>
              </div>
              <span className="text-xs text-muted">
                {selectedSessionId === session.sessionId ? 'Close replay' : 'Open session replay'}
              </span>
            </button>
          ))}
        </div>
      )}

      {selectedSessionId && (
        <section className="card section-card" aria-live="polite">
          {detailLoading ? <p className="text-sm text-muted">Loading session replay…</p> : selectedSession ? (
            <>
              <div className="session-header">
                <div><p className="section-tag">Session replay</p><h2 className="break-all">{selectedSession.sessionId}</h2></div>
                <Badge tone={statusTone(selectedSession.status)}>{selectedSession.status}</Badge>
              </div>
              <div className="session-meta">
                <span>User: {selectedSession.user?.name || selectedSession.user?.email || 'Unavailable'}</span>
                <span>Started: {formatTime(selectedSession.startedAt)}</span>
                <span>Ended: {formatTime(selectedSession.endedAt)}</span>
                <span>Duration: {formatDuration(selectedSession.durationMs)}</span>
                <Link to={`/sessions/${encodeURIComponent(selectedSession.sessionId)}`}>Open call traces</Link>
              </div>
              <div className="space-y-3">
                {(selectedSession.events || []).map((event) => (
                  <article key={event.id} className="timeline-box">
                    <div className="session-header">
                      <div><p className="section-tag">{event.type.replaceAll('_', ' ')}</p><h3>{event.label}</h3></div>
                      <Badge tone={statusTone(event.status)}>{event.status}</Badge>
                    </div>
                    <div className="session-meta">
                      <span>Time: {formatTime(event.at)}</span>
                      {event.requestId && <span>Request: {event.requestId}</span>}
                      {event.latencyMs != null && <span>Latency: {event.latencyMs} ms</span>}
                      {event.durationMs != null && <span>Duration: {event.durationMs} ms</span>}
                      {event.inputTokens != null && <span>Input tokens: {event.inputTokens}</span>}
                      {event.outputTokens != null && <span>Output tokens: {event.outputTokens}</span>}
                    </div>
                    {event.detail && <p className="whitespace-pre-wrap break-words text-sm text-muted">{event.detail}</p>}
                    {event.input && <pre className="whitespace-pre-wrap break-words text-xs text-muted">{typeof event.input === 'string' ? event.input : JSON.stringify(event.input, null, 2)}</pre>}
                    {event.errorMessage && <p className="text-sm text-crit">Error: {event.errorMessage}</p>}
                  </article>
                ))}
              </div>
            </>
          ) : <p className="text-sm text-muted">No replay data is available for this session.</p>}
        </section>
      )}
    </div>
  );
}

export function ToolsPage() {
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/sessions')
      .then(({ data }) => setSessions(data.data || []))
      .catch((requestError) => setError(requestError.response?.data?.error || 'Could not load tool events.'))
      .finally(() => setLoading(false));
  }, []);

  const events = sessions.flatMap((session) => (session.events || [])
    .filter((event) => event.type === 'tool_call')
    .map((event) => ({ ...event, sessionId: session.sessionId })));

  return (
    <div className="space-y-6">
      <header className="page-header">
        <h1>Tool Call Tracking</h1>
        <p className="subtitle">Review recorded tool executions, their status, timing, and related sessions.</p>
      </header>
      {error && <div className="evaluation-error-banner" role="alert">{error}</div>}
      {loading ? <div className="card section-card">Loading tool events…</div> : events.length === 0 ? (
        <div className="card section-card">No tool events have been recorded yet.</div>
      ) : (
        <div className="table-card card">
          <table>
            <thead><tr><th>Tool</th><th>Session</th><th>Request</th><th>Duration</th><th>Status</th><th>Timestamp</th></tr></thead>
            <tbody>
              {events.map((event) => (
                <tr key={event.id}>
                  <td>{event.label}</td>
                  <td><Link to={`/sessions/${encodeURIComponent(event.sessionId)}`}>{event.sessionId}</Link></td>
                  <td>{event.requestId || 'Unavailable'}</td>
                  <td>{event.durationMs == null ? 'Unavailable' : `${event.durationMs} ms`}</td>
                  <td><Badge tone={statusTone(event.status)}>{event.status}</Badge></td>
                  <td>{formatTime(event.at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
