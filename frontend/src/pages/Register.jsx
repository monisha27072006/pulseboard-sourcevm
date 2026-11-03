import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, LockKeyhole, Mail, UserRound } from 'lucide-react';
import AuthShell from '../components/AuthShell';
import GoogleAuthButton from '../components/GoogleAuthButton';
import { useAuth } from '../context/AuthContext';

export default function Register() {
  const { register, loginWithGoogle } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setNotice('');

    if (password !== confirmPassword) {
      setError('Your passwords don’t match. Please try again.');
      return;
    }
    if (password.length < 6) {
      setError('Use at least 6 characters for your password.');
      return;
    }

    setLoading(true);
    try {
      await register(name, email, password);
      sessionStorage.setItem('pb_splash_shown', '1');
      navigate('/');
    } catch (err) {
      setError(err.response?.data?.error || 'We couldn’t create your account. Please try again.');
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
      setError(err.response?.data?.error || 'Google sign-up failed. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell
      eyebrow="GET STARTED"
      title="Create your workspace"
      description="Start with clear visibility into every model, request, and session."
      footer={
        <p className="auth-switch">
          Already have an account? <Link to="/login">Sign in</Link>
        </p>
      }
    >
      <GoogleAuthButton
        onCredential={handleGoogleCredential}
        onError={(err) => setError(err.message)}
        onMissingConfig={() => setNotice('Google sign-in needs a Google OAuth Client ID. Add VITE_GOOGLE_CLIENT_ID to frontend/.env and GOOGLE_CLIENT_ID to backend/.env.')}
      />

      <div className="auth-divider"><span>or continue with email</span></div>

      <form onSubmit={handleSubmit} className="auth-form register-form">
        <label className="auth-field">
          <span>Your name</span>
          <span className="auth-input-wrap">
            <UserRound size={17} />
            <input
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              autoComplete="name"
              placeholder="Jane Smith"
            />
          </span>
        </label>

        <label className="auth-field">
          <span>Work email</span>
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
          <span>Password</span>
          <span className="auth-input-wrap">
            <LockKeyhole size={17} />
            <input
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              minLength={6}
              autoComplete="new-password"
              placeholder="At least 6 characters"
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

        <label className="auth-field">
          <span>Confirm password</span>
          <span className="auth-input-wrap">
            <LockKeyhole size={17} />
            <input
              type="password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              required
              autoComplete="new-password"
              placeholder="Type your password again"
            />
          </span>
        </label>

        {error && <p className="auth-message error" role="alert">{error}</p>}
        {notice && <p className="auth-message notice" role="status">{notice}</p>}

        <button className="auth-submit" type="submit" disabled={loading}>
          <span>{loading ? 'Creating your account…' : 'Create account'}</span>
          {!loading && <span aria-hidden="true">→</span>}
        </button>
      </form>
    </AuthShell>
  );
}
