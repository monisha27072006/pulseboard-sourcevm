import { useEffect, useRef, useState } from 'react';
import { Play, Pause, User, Cpu, CheckCircle2, ArrowRight } from 'lucide-react';
import api from '../api/client';

const STEP_ICON = { user_request: User, llm_call: Cpu, tool_call: Cpu, final_response: CheckCircle2 };
const STEP_COLOR = { user_request: '#3B82F6', llm_call: '#8B5CF6', tool_call: '#F59E0B', final_response: '#10B981' };

export default function Sessions() {
  const [prompt, setPrompt] = useState('');
  const [provider, setProvider] = useState('gemini');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');

  const [sessions, setSessions] = useState([]);
  const [selected, setSelected] = useState(null);

  const [playing, setPlaying] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);
  const playTimer = useRef(null);

  async function loadSessions() {
    const { data } = await api.get('/sessions');
    setSessions(data);
    return data;
  }

  useEffect(() => {
    loadSessions();
  }, []);

  async function runSession() {
    if (!prompt.trim() || running) return;
    setRunning(true);
    setError('');
    try {
      const { data } = await api.post('/sessions/run', { prompt, provider });
      await loadSessions();
      setSelected(data);
      setCurrentStep(0);
    } catch (err) {
      setError(err.response?.data?.error || 'Something went wrong running the session.');
    } finally {
      setRunning(false);
    }
  }

  async function openSession(id) {
    const { data } = await api.get(`/sessions/${id}`);
    setSelected(data);
    setCurrentStep(0);
    setPlaying(false);
  }

  function togglePlay() {
    if (!selected) return;
    setPlaying((p) => !p);
  }

  useEffect(() => {
    if (!playing || !selected) return;
    playTimer.current = setInterval(() => {
      setCurrentStep((i) => {
        if (i >= selected.steps.length - 1) {
          setPlaying(false);
          return i;
        }
        return i + 1;
      });
    }, 1200);
    return () => clearInterval(playTimer.current);
  }, [playing, selected]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-xl font-semibold text-text">Sessions</h1>
        <p className="text-sm text-muted">Group related calls into a session and replay the full flow step-by-step.</p>
      </div>

      <div className="card bg-surface border border-border rounded-xl p-5 shadow-card space-y-3">
        <h2 className="font-display text-sm font-semibold text-text">Run a new session</h2>
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="What should this session do?"
          rows={2}
          className="w-full bg-surface2 border border-border rounded-lg px-3 py-2 text-sm text-text placeholder:text-muted focus:outline-none focus:ring-1 focus:ring-pulse"
        />
        <div className="flex items-center gap-3">
          <select
            value={provider}
            onChange={(e) => setProvider(e.target.value)}
            className="bg-surface2 border border-border rounded-lg px-3 py-2 text-sm text-text focus:outline-none focus:ring-1 focus:ring-pulse"
          >
            <option value="gemini">Gemini</option>
            <option value="groq">Groq</option>
            <option value="mistral">Mistral</option>
            <option value="cohere">Cohere</option>
          </select>
          <button
            onClick={runSession}
            disabled={running || !prompt.trim()}
            className="px-4 py-2 rounded-lg text-sm font-medium bg-pulse/10 text-pulse hover:bg-pulse/20 disabled:opacity-50 transition-colors"
          >
            {running ? 'Running…' : 'Run session'}
          </button>
          {error && <span className="text-xs text-crit">{error}</span>}
        </div>
      </div>

      <div className="grid lg:grid-cols-4 gap-4">
        <div className="card bg-surface border border-border rounded-xl p-4 shadow-card">
          <h3 className="text-xs uppercase tracking-wide text-muted mb-3">Recent sessions</h3>
          <div className="space-y-1.5 max-h-80 overflow-y-auto">
            {sessions.length === 0 && (
              <p className="text-xs text-muted">No sessions yet — run one above.</p>
            )}
            {sessions.map((s) => (
              <button
                key={s.id}
                onClick={() => openSession(s.id)}
                className={`w-full text-left px-2.5 py-2 rounded-lg text-xs transition-colors ${
                  selected?._id === s.id ? 'bg-pulse/10 text-pulse' : 'text-text hover:bg-surface2'
                }`}
              >
                <div className="truncate font-medium">{s.prompt}</div>
                <div className="text-muted">{s.stepCount} steps · {s.durationMs}ms</div>
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-3 space-y-4">
          {!selected ? (
            <div className="card bg-surface border border-border rounded-xl p-8 shadow-card text-center text-sm text-muted">
              Run a session or pick one from the list to see its details.
            </div>
          ) : (
            <>
              <div className="card bg-surface border border-border rounded-xl p-5 shadow-card">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <div className="text-xs text-muted">Session ID</div>
                    <div className="font-mono text-xs text-text">{selected._id}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-muted">Status</div>
                    <div className={`text-xs font-medium ${selected.status === 'completed' ? 'text-green-600' : 'text-crit'}`}>
                      {selected.status} · {selected.durationMs}ms
                    </div>
                  </div>
                </div>

                <div className="flex items-center overflow-x-auto gap-2 pb-2">
                  {selected.steps.map((step, i) => {
                    const Icon = STEP_ICON[step.type] || Cpu;
                    return (
                      <div key={i} className="flex items-center gap-2 shrink-0">
                        <div className="flex flex-col items-center gap-1">
                          <div
                            className="w-9 h-9 rounded-full flex items-center justify-center"
                            style={{ background: `${STEP_COLOR[step.type]}1A`, color: STEP_COLOR[step.type] }}
                          >
                            <Icon size={16} />
                          </div>
                          <span className="text-[10px] text-muted text-center max-w-[70px]">{step.label}</span>
                          <span className="text-[10px] text-muted">{step.durationMs}ms</span>
                        </div>
                        {i < selected.steps.length - 1 && <ArrowRight size={14} className="text-muted shrink-0" />}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div className="card bg-surface border border-border rounded-xl p-5 shadow-card">
                  <h3 className="font-display text-sm font-semibold text-text mb-3">Session Timeline</h3>
                  <div className="space-y-3">
                    {selected.steps.map((step, i) => (
                      <div key={i} className="flex items-start gap-2 text-xs">
                        <span className="text-muted font-mono shrink-0">
                          {new Date(step.at).toLocaleTimeString()}
                        </span>
                        <div>
                          <div className="text-text font-medium">{step.label}</div>
                          {step.tokens != null && <div className="text-muted">{step.tokens} tokens</div>}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="card bg-surface border border-border rounded-xl p-5 shadow-card">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="font-display text-sm font-semibold text-text">Session Replay</h3>
                    <button onClick={togglePlay} className="text-pulse">
                      {playing ? <Pause size={16} /> : <Play size={16} />}
                    </button>
                  </div>
                  <div className="h-1.5 bg-surface2 rounded-full overflow-hidden mb-4">
                    <div
                      className="h-full bg-pulse rounded-full transition-all"
                      style={{ width: `${((currentStep + 1) / selected.steps.length) * 100}%` }}
                    />
                  </div>
                  <div className="space-y-2">
                    {selected.steps.map((step, i) => (
                      <div
                        key={i}
                        className={`flex items-center gap-2 text-xs px-2 py-1.5 rounded-lg ${
                          i === currentStep ? 'bg-pulse/10 text-pulse' : 'text-muted'
                        }`}
                      >
                        <span>{i + 1}.</span>
                        <span className="truncate">{step.label}</span>
                        {i <= currentStep && <CheckCircle2 size={12} className="ml-auto shrink-0" />}
                      </div>
                    ))}
                  </div>
                  {currentStep === selected.steps.length - 1 && (
                    <div className="mt-3 pt-3 border-t border-border">
                      <div className="text-xs text-muted mb-1">Final response</div>
                      <p className="text-xs text-text whitespace-pre-wrap">
                        {selected.steps[selected.steps.length - 1].detail}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}