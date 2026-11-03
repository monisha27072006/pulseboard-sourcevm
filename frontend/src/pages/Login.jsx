import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, LockKeyhole, Mail } from 'lucide-react';
import AuthShell from '../components/AuthShell';
import GoogleAuthButton from '../components/GoogleAuthButton';
import { useAuth } from '../context/AuthContext';

export default function Login() {
  const { login, loginWithGoogle } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      await login(email, password);
      sessionStorage.setItem('pb_splash_shown', '1');
      navigate('/');
    } catch (err) {
      setError(err.response?.data?.error || 'We couldn’t sign you in. Check your details and try again.');
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleCredential(credential) {
    setError('');
    setNotice('');
    setLoading(true);
    try {
      await loginWithGoogle(credential);
      sessionStorage.setItem('pb_splash_shown', '1');
      navigate('/');
    } catch (err) {
      setError(err.response?.data?.error || 'Google sign-in failed. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell
      eyebrow="WELCOME BACK"
      title="Sign in to your workspace"
      description="Pick up where your team left off."
      footer={
        <p className="auth-switch">
          New to LLM Monitor? <Link to="/register">Create an account</Link>
        </p>
      }
    >
      <GoogleAuthButton
        onCredential={handleGoogleCredential}
        onError={(err) => setError(err.message)}
        onMissingConfig={() => setNotice('Google sign-in needs a Google OAuth Client ID. Add VITE_GOOGLE_CLIENT_ID to frontend/.env and GOOGLE_CLIENT_ID to backend/.env.')}
      />

      <div className="auth-divider"><span>or sign in with email</span></div>

      <form onSubmit={handleSubmit} className="auth-form">
        <label className="auth-field">
          <span>Email address</span>
          <span className="auth-input-wrap">
            <Mail size={17} />
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              autoComplete="email"
              placeholder="you@company.com"
            />
          </span>
        </label>

        <label className="auth-field">
          <span className="auth-label-row">
            <span>Password</span>
            <Link to="/forgot-password">Forgot password?</Link>
          </span>
          <span className="auth-input-wrap">
            <LockKeyhole size={17} />
            <input
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              autoComplete="current-password"
              placeholder="Enter your password"
            />
            <button
              className="auth-visibility"
              type="button"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              onClick={() => setShowPassword((visible) => !visible)}
            >
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </span>
        </label>

        {error && <p className="auth-message error" role="alert">{error}</p>}
        {notice && <p className="auth-message notice" role="status">{notice}</p>}

        <button className="auth-submit" type="submit" disabled={loading}>
          <span>{loading ? 'Signing you in…' : 'Sign in'}</span>
          {!loading && <span aria-hidden="true">→</span>}
        </button>
      </form>
    </AuthShell>
  );
}
