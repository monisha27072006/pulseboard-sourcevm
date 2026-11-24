import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import {
  Activity, BarChart3, Bell, BrainCircuit, GitBranch, LayoutDashboard, LogOut, Menu, Network, Search, Sparkles, UserCircle2, Wrench,
} from 'lucide-react';
import PulseMark from './PulseMark';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';

const NAV = [
  { to: '/evaluation', label: 'Multi-AI Chat', icon: BrainCircuit },
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/calls', label: 'LLM Calls', icon: Activity },
  { to: '/sessions', label: 'Sessions', icon: Sparkles },
  { to: '/tools', label: 'Tools', icon: Wrench },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/compare', label: 'Model Comparison', icon: Activity },
  { to: '/ai-knowledge-graph', label: 'AI Knowledge Graph Explorer', icon: Network },
  { to: '/ai-execution-flow', label: 'AI Execution Flow', icon: GitBranch },
];

export default function Layout() {
  const [unread, setUnread] = useState(0);
  const [theme, setTheme] = useState(() => localStorage.getItem('pb_theme') || 'dark');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [isCompactViewport, setIsCompactViewport] = useState(() => window.matchMedia('(max-width: 840px)').matches);
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    const mediaQuery = window.matchMedia('(max-width: 840px)');
    const updateViewport = (event) => {
      setIsCompactViewport(event.matches);
      setMobileSidebarOpen(false);
      if (event.matches) setSidebarCollapsed(false);
    };
    mediaQuery.addEventListener('change', updateViewport);
    return () => mediaQuery.removeEventListener('change', updateViewport);
  }, []);

  useEffect(() => {
    if (!user) {
      setUnread(0);
      return undefined;
    }

    let mounted = true;
    async function poll() {
      try {
        const { data } = await api.get('/alerts/unread-count');
        if (mounted && typeof data?.count === 'number') setUnread(data.count);
      } catch {
        if (mounted) setUnread(0);
      }
    }
    poll();
    const id = setInterval(poll, 15000);
    return () => { mounted = false; clearInterval(id); };
  }, [user]);

  return (
    <div className={`app-shell ${theme === 'dark' ? 'is-dark' : ''} ${sidebarCollapsed ? 'sidebar-collapsed' : ''} ${mobileSidebarOpen ? 'mobile-sidebar-open' : ''}`}>
      <aside className="sidebar">
        <div className="brand-row">
          <div className="brand-mark"><PulseMark size={28} /></div>
          <div className="brand-copy">
            <div className="brand-name">LLM Monitor</div>
            <div className="brand-subtitle">Observability</div>
          </div>
          <button
            type="button"
            className="icon-button sidebar-toggle"
            aria-label={isCompactViewport
              ? mobileSidebarOpen ? 'Close navigation' : 'Open navigation'
              : sidebarCollapsed ? 'Expand navigation' : 'Collapse navigation'}
            aria-expanded={isCompactViewport ? mobileSidebarOpen : !sidebarCollapsed}
            onClick={() => {
              if (isCompactViewport) {
                setMobileSidebarOpen((open) => !open);
              } else {
                setSidebarCollapsed((collapsed) => !collapsed);
              }
            }}
          >
            <Menu size={18} />
          </button>
        </div>
        <nav className="sidebar-nav">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={label}
              to={to}
              end={end}
              title={label}
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              onClick={() => setMobileSidebarOpen(false)}
            >
              <Icon size={16} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer">
          {user ? (
            <div className="profile-box">
              <div className="avatar"><UserCircle2 size={18} /></div>
              <div>
                <div className="profile-name">{user.name || 'Ops Admin'}</div>
                <div className="profile-role">{user.role || 'Admin'}</div>
              </div>
              <button onClick={() => { logout(); navigate('/login'); }} className="icon-button" aria-label="Log out">
                <LogOut size={16} />
              </button>
            </div>
          ) : (
            <NavLink to="/login" className="signin-link">Sign in</NavLink>
          )}
        </div>
      </aside>

      <div className="content-panel">
        <button
          type="button"
          className="sidebar-drawer-backdrop"
          onClick={() => setMobileSidebarOpen(false)}
          aria-label="Close navigation"
          tabIndex={mobileSidebarOpen ? 0 : -1}
        />
        <header className="topbar">
          <div className="topbar-left">
            <div className="search-box top-search">
              <Search size={14} />
              <span>Search calls, errors...</span>
            </div>
          </div>

          <div className="topbar-right">
            <button className="icon-button" aria-label="Notifications">
              <Bell size={16} />
              {unread > 0 && <span className="notification-dot">{unread > 9 ? '9+' : unread}</span>}
            </button>

            <button
              className="ghost-button small"
              onClick={() => setTheme((current) => {
                const next = current === 'light' ? 'dark' : 'light';
                localStorage.setItem('pb_theme', next);
                return next;
              })}
            >
              {theme === 'light' ? 'Dark' : 'Light'} mode
            </button>

            <div className="user-chip">
              <UserCircle2 size={18} />
              <span>{user?.name || 'Ops Admin'}</span>
            </div>
          </div>
        </header>

        <main className="page-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}