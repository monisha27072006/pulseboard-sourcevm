import { useEffect, useState } from 'react';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, BarChart, Bar,
} from 'recharts';
import { Phone, CheckCircle2, Clock, DollarSign, AlertTriangle, Bell } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';

const MODEL_COLORS = ['#3B82F6', '#8B5CF6', '#F59E0B', '#10B981', '#EF4444', '#14B8A6'];

export default function PulseBoard() {
  const { user } = useAuth();
  const [overview, setOverview] = useState(null);
  const [trend, setTrend] = useState([]);
  const [models, setModels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    let mounted = true;
    async function load() {
      setLoading(true);
      setLoadError('');
      try {
        const [o, t, m] = await Promise.all([
          api.get('/analytics/overview'),
          api.get('/analytics/trend', { params: { days: 14 } }),
          api.get('/analytics/models'),
        ]);
        if (!mounted) return;
        if (!o.data || !Array.isArray(t.data) || !Array.isArray(m.data)) {
          throw new Error('The server returned an invalid dashboard response.');
        }
        setOverview(o.data);
        setTrend(t.data);
        setModels(m.data);
      } catch (error) {
        if (mounted) {
          setLoadError(error.response?.data?.error || error.message || 'Could not load dashboard data.');
        }
      } finally {
        if (mounted) setLoading(false);
      }
    }
    load();
    return () => { mounted = false; };
  }, [reloadCount]);

  if (loading) return <div className="text-muted text-sm">Loading PulseBoard…</div>;
  if (loadError) {
    return (
      <div className="card space-y-3 p-5" role="alert">
        <h1 className="font-display text-lg font-semibold text-text">Dashboard unavailable</h1>
        <p className="text-sm text-muted">{loadError}</p>
        <button className="ghost-button small" type="button" onClick={() => setReloadCount((count) => count + 1)}>
          Retry
        </button>
      </div>
    );
  }

  const topModelByCost = [...models].sort((a, b) => b.totalCostUsd - a.totalCostUsd)[0];
  const firstName = user?.name?.split(' ')[0] || 'there';

  const statCards = [
    { label: 'Total LLM Calls', value: overview.totalCalls.toLocaleString(), icon: Phone, color: '#3B82F6' },
    { label: 'Success Rate', value: `${overview.successRate}%`, icon: CheckCircle2, color: '#10B981' },
    { label: 'Avg Latency', value: `${overview.avgLatencyMs} ms`, icon: Clock, color: '#8B5CF6' },
    { label: 'Total Spend', value: `$${overview.totalCostUsd.toFixed(2)}`, icon: DollarSign, color: '#F59E0B' },
    { label: 'Total Errors', value: overview.totalErrors, icon: AlertTriangle, color: '#EF4444' },
    { label: 'Open Alerts', value: overview.openAlerts, icon: Bell, color: '#14B8A6' },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold text-text">
          Good morning, {firstName} 👋
        </h1>
        <p className="text-sm text-muted">Here's what's happening with your LLM application today.</p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        {statCards.map((s) => (
          <div key={s.label} className="card bg-surface border border-border rounded-xl p-4 shadow-card">
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center mb-3"
              style={{ background: `${s.color}1A` }}
            >
              <s.icon size={16} style={{ color: s.color }} />
            </div>
            <div className="text-xs text-muted mb-1">{s.label}</div>
            <div className="text-xl font-semibold text-text">{s.value}</div>
          </div>
        ))}
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 card bg-surface border border-border rounded-xl p-5 shadow-card">
          <h2 className="font-display text-sm font-semibold text-text mb-4">Calls &amp; Failures Trend</h2>
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={trend}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E8E9F3" />
              <XAxis dataKey="date" stroke="#6B7280" fontSize={11} />
              <YAxis stroke="#6B7280" fontSize={11} />
              <Tooltip contentStyle={{ background: '#FFFFFF', border: '1px solid #E8E9F3', borderRadius: 8 }} />
              <Line type="monotone" dataKey="calls" stroke="#3B82F6" strokeWidth={2} dot={false} name="Total calls" />
              <Line type="monotone" dataKey="failures" stroke="#EF4444" strokeWidth={2} dot={false} name="Failures" />
            </LineChart>
          </ResponsiveContainer>
        </div>

        <div className="card bg-surface border border-border rounded-xl p-5 shadow-card">
          <h2 className="font-display text-sm font-semibold text-text mb-4">Quick Insights</h2>
          <ul className="space-y-3 text-sm text-text">
            <li className="flex items-center gap-2">
              <CheckCircle2 size={15} className="text-green-500 shrink-0" />
              Current success rate is {overview.successRate}%
            </li>
            <li className="flex items-center gap-2">
              <Clock size={15} className="text-pulse shrink-0" />
              Average latency is {overview.avgLatencyMs} ms
            </li>
            {topModelByCost && (
              <li className="flex items-center gap-2">
                <DollarSign size={15} className="text-amber-500 shrink-0" />
                Highest-cost model: {topModelByCost.model}
              </li>
            )}
            <li className="flex items-center gap-2">
              <AlertTriangle size={15} className="text-crit shrink-0" />
              {overview.totalErrors} total errors logged
            </li>
          </ul>
        </div>
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <div className="card bg-surface border border-border rounded-xl p-5 shadow-card">
          <h2 className="font-display text-sm font-semibold text-text mb-4">Calls by Model</h2>
          <div className="flex items-center gap-4">
            <ResponsiveContainer width={120} height={120}>
              <PieChart>
                <Pie data={models} dataKey="calls" nameKey="model" innerRadius={36} outerRadius={55}>
                  {models.map((_, i) => (
                    <Cell key={i} fill={MODEL_COLORS[i % MODEL_COLORS.length]} />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <div className="space-y-1.5 text-xs">
              {models.map((m, i) => (
                <div key={m.model} className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full" style={{ background: MODEL_COLORS[i % MODEL_COLORS.length] }} />
                  <span className="text-text font-mono">{m.model}</span>
                  <span className="text-muted">{m.calls}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="card bg-surface border border-border rounded-xl p-5 shadow-card">
          <h2 className="font-display text-sm font-semibold text-text mb-4">Top Models by Cost</h2>
          <ResponsiveContainer width="100%" height={160}>
            <BarChart data={models}>
              <XAxis dataKey="model" stroke="#6B7280" fontSize={9} interval={0} angle={-20} textAnchor="end" height={50} />
              <YAxis stroke="#6B7280" fontSize={11} />
              <Tooltip contentStyle={{ background: '#FFFFFF', border: '1px solid #E8E9F3', borderRadius: 8 }} />
              <Bar dataKey="totalCostUsd" radius={[4, 4, 0, 0]}>
                {models.map((_, i) => (
                  <Cell key={i} fill={MODEL_COLORS[i % MODEL_COLORS.length]} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="card bg-surface border border-border rounded-xl p-5 shadow-card">
          <h2 className="font-display text-sm font-semibold text-text mb-4">Error Rate by Model</h2>
          <div className="space-y-3">
            {models.map((m) => {
              const errorRate = Math.max(0, 100 - m.successRate);
              return (
                <div key={m.model}>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-text font-mono">{m.model}</span>
                    <span className="text-muted">{errorRate.toFixed(1)}%</span>
                  </div>
                  <div className="h-1.5 bg-surface2 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full bg-crit"
                      style={{ width: `${Math.min(100, errorRate)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}