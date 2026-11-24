import { useMemo } from 'react';
import {
  AlertCircle, CheckCircle2, Circle, GitBranch, LoaderCircle,
} from 'lucide-react';
import useChatObservabilityData from '../hooks/useChatObservabilityData';
import './AIObservabilityPages.css';

const PROVIDERS = ['Gemini', 'Groq', 'Qwen', 'OpenRouter'];
const TERMINAL_STATUSES = ['completed', 'partially_completed', 'failed'];

function providerStatus(response) {
  if (response?.status === 'completed' && typeof response.response === 'string' && response.response.trim()) return 'success';
  if (response?.status === 'failed' || response?.status === 'completed') return 'failed';
  if (response?.status === 'running') return 'running';
  return 'pending';
}

function TimelineStatusIcon({ status }) {
  if (status === 'success') return <CheckCircle2 size={14} />;
  if (status === 'failed') return <AlertCircle size={14} />;
  if (status === 'running') return <LoaderCircle size={14} className="ai-observability-spin" />;
  return <Circle size={13} />;
}

function validDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

function formatTime(value) {
  const date = validDate(value);
  return date ? date.toLocaleString([], {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
    fractionalSecondDigits: 3,
  }) : 'Timestamp unavailable';
}

function formatDuration(milliseconds) {
  if (!Number.isFinite(milliseconds) || milliseconds < 0) return 'Duration unavailable';
  return milliseconds < 1000
    ? `${milliseconds < 100 ? milliseconds.toFixed(1) : Math.round(milliseconds)} ms`
    : `${(milliseconds / 1000).toFixed(2)} s`;
}

function overallDuration(message, responses) {
  const submittedAt = validDate(message?.createdAt);
  if (!submittedAt) return null;
  const completedAt = validDate(message?.completedAt);
  if (completedAt) return Math.max(0, completedAt.getTime() - submittedAt.getTime());
  if (!TERMINAL_STATUSES.includes(message?.status)) return Math.max(0, Date.now() - submittedAt.getTime());
  const completionTimes = responses.map((response) => validDate(response.completedAt)?.getTime()).filter(Number.isFinite);
  return completionTimes.length ? Math.max(...completionTimes) - submittedAt.getTime() : null;
}

function overallLabel(status) {
  if (status === 'completed') return 'All models completed';
  if (status === 'partially_completed') return 'Partially completed';
  if (status === 'failed') return 'Execution failed';
  if (status === 'running') return 'Models processing';
  return 'Waiting to start';
}

function responseTiming(response) {
  const startedAt = validDate(response?.startedAt);
  const responseReceivedAt = validDate(response?.responseReceivedAt)
    || (response?.status === 'completed' ? validDate(response?.completedAt) : null);
  const errorAt = validDate(response?.errorAt)
    || (response?.status === 'failed' ? validDate(response?.completedAt) : null);
  const terminalAt = response?.status === 'failed'
    ? errorAt || responseReceivedAt
    : responseReceivedAt || errorAt;
  const terminalDurationMs = startedAt && terminalAt
    ? Math.max(0, terminalAt.getTime() - startedAt.getTime())
    : null;
  const responseTimeMs = startedAt && responseReceivedAt
    && providerStatus(response) === 'success'
    ? Math.max(0, responseReceivedAt.getTime() - startedAt.getTime())
    : null;
  const isStreaming = response?.streaming === true;
  const firstTokenAt = isStreaming ? validDate(response?.firstTokenAt) : null;
  const timeToFirstTokenMs = startedAt && firstTokenAt
    ? Math.max(0, firstTokenAt.getTime() - startedAt.getTime())
    : null;
  const processingDurationMs = Number.isFinite(response?.processingDurationMs)
    && response.processingDurationMs >= 0
    ? response.processingDurationMs
    : null;
  const streamedDurationMs = firstTokenAt && responseReceivedAt
    ? responseReceivedAt.getTime() - firstTokenAt.getTime()
    : null;
  const tokensPerSecond = isStreaming
    && providerStatus(response) === 'success'
    && Number.isFinite(response?.outputTokens)
    && response.outputTokens > 0
    && Number.isFinite(streamedDurationMs)
    && streamedDurationMs > 0
    ? (response.outputTokens / streamedDurationMs) * 1000
    : null;

  return {
    startedAt,
    responseReceivedAt,
    errorAt,
    firstTokenAt,
    terminalDurationMs,
    responseTimeMs,
    failureDurationMs: response?.status === 'failed' ? terminalDurationMs : null,
    processingDurationMs,
    timeToFirstTokenMs,
    tokensPerSecond,
  };
}

function TimingComparison({ timings }) {
  const comparableTimings = (Array.isArray(timings) ? timings : [])
    .filter(Boolean)
    .map((item) => ({ ...item, timing: item.timing || {} }));
  const completed = comparableTimings
    .filter(({ timing, status }) => status === 'success' && Number.isFinite(timing.responseTimeMs))
    .sort((left, right) => left.timing.responseTimeMs - right.timing.responseTimeMs);
  const fastest = completed[0] || null;
  const maxResponseTime = Math.max(0, ...comparableTimings.map(({ timing }) => timing.responseTimeMs || 0));

  return (
    <section className="ai-timing-comparison" aria-label="Model timing comparison">
      {completed.length ? (
        <div className="ai-timing-compare-list" aria-label="Individual model response time comparison">
          {comparableTimings.map(({ provider, status, timing }) => {
            const hasResponseTime = Number.isFinite(timing.responseTimeMs);
            const width = hasResponseTime && maxResponseTime > 0
              ? Math.max(3, (timing.responseTimeMs / maxResponseTime) * 100)
              : 0;
            return (
              <div className={`ai-timing-compare-row ${fastest.provider === provider ? 'is-fastest' : ''}`} key={provider}>
                <strong>{provider}</strong>
                <div className="ai-timing-compare-bar"><span style={{ width: `${width}%` }} /></div>
                <span>{hasResponseTime ? formatDuration(timing.responseTimeMs) : status === 'failed' ? 'No response' : 'Not available'}</span>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="ai-timing-comparison-empty">Response time comparison is available after a model returns a successful response with recorded start and response timestamps.</p>
      )}
    </section>
  );
}

function ModelTimingCard({ provider, response, timing, status }) {
  const terminalTimestamp = status === 'failed'
    ? timing.errorAt || timing.responseReceivedAt
    : timing.responseReceivedAt || timing.errorAt;
  const terminalLabel = status === 'failed'
    ? 'Failure recorded'
    : timing.responseReceivedAt ? 'Response received' : 'Error recorded';
  const primaryDuration = status === 'failed' ? timing.failureDurationMs : timing.responseTimeMs;

  return (
    <article className={`ai-timing-card is-${status}`}>
      <div className="ai-timing-card-header">
        <span className={`ai-execution-provider-mark tone-${provider.toLowerCase()}`}>{provider.slice(0, 1)}</span>
        <span className="ai-timing-card-identity">
          <strong>{provider}</strong>
          <code title={response?.model || ''}>{response?.model || 'Model ID not recorded'}</code>
        </span>
        <span className={`ai-execution-status is-${status}`}>
          {status === 'running' ? <LoaderCircle size={14} className="ai-execution-spin" /> : <TimelineStatusIcon status={status} />}
          {status}
        </span>
      </div>

      <div className="ai-timing-event-track" aria-label={`${provider} request timeline`}>
        <div className="ai-timing-event">
          <span className={`ai-timing-event-dot ${timing.startedAt ? 'is-recorded' : ''}`} />
          <strong>Request started</strong>
          <time>{timing.startedAt ? formatTime(timing.startedAt) : 'Not available'}</time>
        </div>
        <div className="ai-timing-event is-unavailable">
          <span className="ai-timing-event-dot" />
          <strong>Processing started</strong>
          <time>{response?.processingStartedAt ? formatTime(response.processingStartedAt) : 'Not available'}</time>
        </div>
        <div className={`ai-timing-event ${terminalTimestamp ? 'is-recorded' : ''} ${status === 'failed' ? 'is-failed' : ''}`}>
          <span className="ai-timing-event-dot" />
          <strong>{status === 'failed' ? 'Failure timestamp' : terminalLabel}</strong>
          <time>{terminalTimestamp ? formatTime(terminalTimestamp) : 'Not available'}</time>
        </div>
      </div>

      <div className="ai-timing-metrics">
        <div><span>{status === 'failed' ? 'Total time until failure' : 'Total response time'}</span><strong>{primaryDuration === null ? 'Not available' : formatDuration(primaryDuration)}</strong></div>
        {status === 'failed' && <div><span>Failure timestamp</span><strong>{formatTime(timing.errorAt)}</strong></div>}
        <div><span>Model processing duration</span><strong>{timing.processingDurationMs === null ? 'Not available' : formatDuration(timing.processingDurationMs)}</strong></div>
        <div><span>Queue / network duration</span><strong>Not available</strong></div>
        <div><span>Time to first token</span><strong>{timing.timeToFirstTokenMs === null ? 'Not available' : formatDuration(timing.timeToFirstTokenMs)}</strong></div>
        <div><span>Tokens per second</span><strong>{timing.tokensPerSecond === null ? 'Not available' : `${timing.tokensPerSecond.toFixed(2)} tok/s`}</strong></div>
        <div><span>Input tokens</span><strong>{response?.inputTokens ?? 'Not available'}</strong></div>
        <div><span>Output tokens</span><strong>{response?.outputTokens ?? 'Not available'}</strong></div>
      </div>
    </article>
  );
}

function SelectedModelTimingDetails({ item }) {
  const { provider, response, status, timing } = item;
  const details = [
    ['Request started', formatTime(timing.startedAt)],
    ['Processing started', formatTime(response?.processingStartedAt)],
    ['Response received', formatTime(timing.responseReceivedAt)],
    ['Error recorded', formatTime(timing.errorAt)],
    ['Response time', timing.responseTimeMs === null ? 'Not available' : formatDuration(timing.responseTimeMs)],
    ['Model processing duration', timing.processingDurationMs === null ? 'Not available' : formatDuration(timing.processingDurationMs)],
    ['Input tokens', response?.inputTokens ?? 'Not available'],
    ['Output tokens', response?.outputTokens ?? 'Not available'],
  ];

  return (
    <section className={`ai-timing-selected-details is-${status}`} aria-live="polite">
      <div className="ai-timing-selected-heading">
        <div>
          <p className="eyebrow">Selected model</p>
          <h3>{provider}</h3>
          <code>{response?.model || 'Model ID not recorded'}</code>
        </div>
        <span className={`ai-execution-status is-${status}`}>
          {status === 'running' ? <LoaderCircle size={14} className="ai-execution-spin" /> : <TimelineStatusIcon status={status} />}
          {status}
        </span>
      </div>
      <div className="ai-timing-selected-metrics">
        {details.map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}
      </div>
      {status === 'success' ? (
        <p className="ai-execution-response-preview">{response.response}</p>
      ) : status === 'failed' ? (
        <p className="ai-execution-response-preview is-error">{response?.error || 'No response available.'}</p>
      ) : (
        <p className="ai-execution-response-preview is-waiting">
          {!response ? 'No response available for this model.' : status === 'running' ? 'This model is processing the prompt.' : 'This model has not started yet.'}
        </p>
      )}
    </section>
  );
}

function buildEvents(message, responses) {
  const events = [];
  const submittedAt = validDate(message?.createdAt);
  if (submittedAt) {
    events.push({
      id: 'prompt-submitted',
      title: 'User prompt submitted',
      timestamp: submittedAt,
      status: 'complete',
      details: [
        `Session: ${message.sessionId || 'Not recorded'}`,
        `Message: ${message.id || message._id || 'Not recorded'}`,
        message.text,
      ],
      order: 0,
    });
  }

  responses.forEach((response, index) => {
    const startedAt = validDate(response.startedAt);
    const completedAt = validDate(response.completedAt);
    const status = providerStatus(response);
    if (startedAt) {
      events.push({
        id: `${response.provider}-request-started`,
        title: `${response.provider} request started`,
        provider: response.provider,
        timestamp: startedAt,
        status: 'complete',
        details: [
          `Model: ${response.model || 'Not recorded'}`,
          `Route: ${response.route || 'Not recorded'}`,
          `Request ID: ${response.requestId || 'Not recorded'}`,
        ],
        order: index * 3 + 1,
      });
      const processingStartedAt = validDate(response.processingStartedAt);
      if (processingStartedAt) {
        events.push({
          id: `${response.provider}-processing`,
          title: `${response.provider} processing started`,
          provider: response.provider,
          timestamp: processingStartedAt,
          status: 'complete',
          details: [
            `Processing duration: ${Number.isFinite(response.processingDurationMs) ? formatDuration(response.processingDurationMs) : 'Not recorded'}`,
          ],
          order: index * 3 + 2,
        });
      }
    }
    const responseAt = status === 'success'
      ? validDate(response.responseReceivedAt) || completedAt
      : null;
    const errorAt = validDate(response.errorAt)
      || (status === 'failed' ? completedAt : null);
    const terminalAt = status === 'failed' ? errorAt : responseAt;
    if (terminalAt && (status === 'success' || status === 'failed')) {
      events.push({
        id: `${response.provider}-response`,
        title: status === 'success' ? `${response.provider} response received` : `${response.provider} failure recorded`,
        provider: response.provider,
        timestamp: terminalAt,
        status: status === 'success' ? 'complete' : 'failed',
        details: status === 'success'
          ? [
            `Latency: ${Number.isFinite(response.latencyMs) ? formatDuration(response.latencyMs) : 'Not recorded'}`,
            `Tokens: ${response.inputTokens ?? 'Not recorded'} input · ${response.outputTokens ?? 'Not recorded'} output`,
            `Response: ${response.response || 'No response text recorded'}`,
          ]
          : [
            `Error: ${response.error || 'No error details recorded'}`,
            `Latency: ${Number.isFinite(response.latencyMs) ? formatDuration(response.latencyMs) : 'Not recorded'}`,
          ],
        order: index * 3 + (validDate(response.processingStartedAt) ? 3 : 2),
      });
    }
  });

  const completedAt = validDate(message?.completedAt);
  if (completedAt) {
    events.push({
      id: 'execution-finished',
      title: message.status === 'failed' ? 'Execution failed' : 'Execution completed',
      timestamp: completedAt,
      status: message.status === 'failed' ? 'failed' : 'complete',
      details: [
        `Overall status: ${overallLabel(message.status)}`,
        `Duration: ${formatDuration(overallDuration(message, responses))}`,
      ],
      order: Number.MAX_SAFE_INTEGER,
    });
  }
  return events.sort((left, right) => left.timestamp.getTime() - right.timestamp.getTime() || left.order - right.order);
}

function ExecutionFlow({ message }) {
  const responsesByProvider = useMemo(() => {
    const map = new Map();
    (message?.responses || []).forEach((response) => {
      const provider = PROVIDERS.find((name) => name.toLowerCase() === String(response?.provider || '').toLowerCase());
      if (provider) map.set(provider, { ...response, provider });
    });
    return map;
  }, [message?.responses]);
  const providers = PROVIDERS;
  const timings = providers.map((provider) => {
    const response = responsesByProvider.get(provider);
    return {
      provider,
      response,
      status: providerStatus(response),
      timing: responseTiming(response),
    };
  });

  return (
    <section className="ai-execution-flow" aria-label="AI Execution Flow">
      <div className="ai-execution-content">
        <TimingComparison timings={timings} />
        <section className="ai-timing-cards-section" aria-label="Individual model timing analysis">
          <div className="ai-timing-comparison-heading">
            <div><p className="eyebrow">Per-model telemetry</p><h2>Individual Timing Analysis</h2></div>
            <span>Recorded model timing and token metrics</span>
          </div>
          <div className="ai-timing-cards">
            {timings.map(({ provider, response, timing, status }) => (
              <ModelTimingCard
                key={provider}
                provider={provider}
                response={response}
                timing={timing}
                status={status}
              />
            ))}
          </div>
        </section>
      </div>
    </section>
  );
}

export default function AIExecutionFlowPage() {
  const data = useChatObservabilityData();

  return (
    <div className="ai-observability-page">
      <header className="ai-observability-page-header">
        <span className="ai-observability-page-icon"><GitBranch size={20} /></span>
        <div>
          <p className="eyebrow">LLM Monitor</p>
          <h1>AI Execution Flow</h1>
          <p>Compare each model’s recorded request and response times. Provider processing, queue, and streaming metrics appear only when the provider supplies them.</p>
        </div>
      </header>
      {data.selectedMessage && <ExecutionFlow message={data.selectedMessage} />}
    </div>
  );
}
