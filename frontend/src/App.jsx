import { useEffect } from 'react';
import { Routes, Route, Navigate, Outlet, useNavigate } from 'react-router-dom';
import Layout from './components/Layout';
import Splash from './pages/splash';
import Login from './pages/Login';
import Register from './pages/Register';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import MultiAIEvaluation from './pages/MultiAIEvaluation';
import { CallTraceDetailPage, SessionTraceDetailPage } from './pages/TraceDetails';
import { useAuth } from './context/AuthContext';
import {
  DashboardPage,
  CallTracePage,
  SessionsPage,
  ToolsPage,
  AnalyticsPage,
  ErrorsPage,
  AlertsPage,
  ComparisonPage,
  SettingsPage,
} from './pages/MonitorPages';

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
          <Route path="/sessions/:sessionId" element={<SessionTraceDetailPage />} />
          <Route path="/sessions" element={<SessionsPage />} />
          <Route path="/tools" element={<ToolsPage />} />
          <Route path="/analytics" element={<AnalyticsPage />} />
          <Route path="/analysis" element={<Navigate to="/" replace />} />
          <Route path="/compare" element={<ComparisonPage />} />
          <Route path="/evaluation" element={<MultiAIEvaluation />} />
        </Route>
      </Route>
    </Routes>
  );
}