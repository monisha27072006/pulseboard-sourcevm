const STYLES = {
  success: 'bg-pulse/10 text-pulse',
  failed: 'bg-crit/10 text-crit',
  timeout: 'bg-warn/10 text-warn',
  rate_limited: 'bg-warn/10 text-warn',
  info: 'bg-info/10 text-info',
  warning: 'bg-warn/10 text-warn',
  critical: 'bg-crit/10 text-crit',
  running: 'bg-info/10 text-info',
  completed: 'bg-pulse/10 text-pulse',
  admin: 'bg-info/10 text-info',
  user: 'bg-surface2 text-muted',
};

export default function Badge({ children, tone }) {
  const cls = STYLES[tone] || 'bg-surface2 text-muted';
  return <span className={`pill ${cls}`}>{children}</span>;
}
