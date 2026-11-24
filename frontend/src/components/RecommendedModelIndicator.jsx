import { Activity, CheckCircle2, Clock3, Sparkles } from 'lucide-react';
import './RecommendedModelIndicator.css';

function providerPerformance(recommendation, provider) {
  const performance = recommendation?.performance?.[provider];
  if (!performance?.sampleSize) return 'No prior performance history';
  const successRate = Number.isFinite(performance.successRate)
    ? `${Math.round(performance.successRate * 100)}% historical success`
    : 'Success rate unavailable';
  const latency = Number.isFinite(performance.averageLatencyMs)
    ? `${Math.round(performance.averageLatencyMs)} ms average successful latency`
    : 'Latency unavailable';
  return `${successRate} · ${latency} · ${performance.sampleSize} recent calls`;
}

export default function RecommendedModelIndicator({ recommendation }) {
  if (!recommendation?.recommendedProvider) return null;

  const recommendedProvider = recommendation.recommendedProvider;
  const selectedProvider = recommendation.selectedProvider || recommendedProvider;

  return (
    <aside className={`recommended-model-indicator is-${recommendation.selectionStatus || 'recommended'}`} aria-label="AI model recommendation">
      <div className="recommended-model-icon"><Sparkles size={16} /></div>
      <div className="recommended-model-content">
        <div className="recommended-model-heading">
          <div>
            <span className="recommended-model-eyebrow">Recommended AI · {recommendation.taskCategory || 'Task not classified'}</span>
            <strong>{recommendedProvider}</strong>
          </div>
          {recommendation.selectionStatus === 'fallback' ? (
            <span className="recommended-model-fallback"><CheckCircle2 size={13} /> Fallback selected: {selectedProvider}</span>
          ) : recommendation.selectionStatus === 'failed' ? (
            <span className="recommended-model-unavailable">No successful model response</span>
          ) : (
            <span className="recommended-model-selected">Recommended</span>
          )}
        </div>
        <p>{recommendation.fallbackReason || recommendation.reason}</p>
        <div className="recommended-model-meta">
          <span><Activity size={12} />{recommendation.capabilityConsidered || 'General text model'}</span>
          <span><Clock3 size={12} />{providerPerformance(recommendation, selectedProvider)}</span>
          {recommendation.performanceDataStatus && <span>{recommendation.performanceDataStatus}</span>}
        </div>
        {recommendation.availability?.length > 0 && (
          <div className="recommended-model-availability" aria-label="Provider availability">
            {recommendation.availability.map((item) => (
              <span
                className={item.status === 'Configured' ? 'is-available' : 'is-unavailable'}
                key={item.provider}
              >
                <i aria-hidden="true" />{item.provider}: {item.status}
              </span>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
