import { useEffect } from 'react';
import { Routes, Route, Navigate, Outlet, useNavigate } from 'react-router-dom';
import Layout from './components/Layout';
import Splash from './pages/splash';
import Login from './pages/Login';
import Register from './pages/Register';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import MultiAIEvaluation from './pages/MultiAIEvaluation';
import AIExecutionFlowPage from './pages/AIExecutionFlowPage';
import AIKnowledgeGraphPage from './pages/AIKnowledgeGraphPage';
import { CallTraceDetailPage } from './pages/TraceDetails';
import {
  DashboardPage,
  CallTracePage,
  AnalyticsPage,
  ErrorsPage,
  AlertsPage,
  ComparisonPage,
  SettingsPage,
} from './pages/MonitorPages';
import { useAuth } from './context/AuthContext';

function RootGate() {
  const navigate = useNavigate();
  const { user } = useAuth();

  useEffect(() => {
    if (!user && !sessionStorage.getItem('pb_splash_shown')) {
      sessionStorage.setItem('pb_splash_shown', '1');
      navigate('/splash', { replace: true });
    }
  }, [navigate, user]);

  return <DashboardPage />;
}

function RequireAuth() {
  const { user } = useAuth();
  return user ? <Outlet /> : <Navigate to="/login" replace />;
}
const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

export const apiUrl = (path) => `${API_BASE}${path}`;

export async function api(path, options = {}) {
  const token = localStorage.getItem('token');
  const res = await fetch(apiUrl(path), {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
  });
  if (!res.ok) throw new Error(`Request failed: ${res.status}`);
  return res.json();
}

export default function App() {
  return (
    <Routes>
      <Route path="/splash" element={<Splash />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />

      <Route element={<RequireAuth />}>
        <Route element={<Layout />}>
          <Route path="/" element={<RootGate />} />
          <Route path="/calls/:callId" element={<CallTraceDetailPage />} />
          <Route path="/calls" element={<CallTracePage />} />
          <Route path="/alerts" element={<AlertsPage />} />
          <Route path="/analytics" element={<AnalyticsPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/errors" element={<ErrorsPage />} />
          <Route path="/compare" element={<ComparisonPage />} />
          <Route path="/ai-connection-network" element={<Navigate to="/ai-knowledge-graph" replace />} />
          <Route path="/ai-knowledge-graph" element={<AIKnowledgeGraphPage />} />
          <Route path="/ai-execution-flow" element={<AIExecutionFlowPage />} />
          <Route path="/analysis" element={<Navigate to="/" replace />} />
          <Route path="/evaluation" element={<MultiAIEvaluation />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Route>
    </Routes>
  );
}