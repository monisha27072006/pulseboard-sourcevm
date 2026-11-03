import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import {
  Activity, AlertTriangle, BarChart3, Bell, BrainCircuit,
  LayoutDashboard, LogOut, Search, Settings as SettingsIcon, Sparkles,
  UserCircle2, Wrench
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
];

export default function Layout() {
  const [unread, setUnread] = useState(0);
  const [theme, setTheme] = useState('light');
  const { user, logout } = useAuth();
  const navigate = useNavigate();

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
    <div className={`app-shell ${theme === 'dark' ? 'is-dark' : ''}`}>
      <aside className="sidebar">
        <div className="brand-row">
          <div className="brand-mark"><PulseMark size={28} /></div>
          <div>
            <div className="brand-name">LLM Monitor</div>
            <div className="brand-subtitle">Observability</div>
          </div>
        </div>

        <nav className="sidebar-nav">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={label}
              to={to}
              end={end}
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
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
        <header className="topbar">
          <div className="topbar-left">
            <div className="search-box top-search">
              <Search size={14} />
              <span>Search calls, sessions, errors...</span>
            </div>
          </div>

          <div className="topbar-right">
            <button className="icon-button" aria-label="Notifications">
              <Bell size={16} />
              {unread > 0 && <span className="notification-dot">{unread > 9 ? '9+' : unread}</span>}
            </button>

            <button
              className="ghost-button small"
              onClick={() => setTheme((current) => (current === 'light' ? 'dark' : 'light'))}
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