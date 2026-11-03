import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import PulseMark from '../components/PulseMark';

export default function ForgotPassword() {
  const { forgotPassword } = useAuth();
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await forgotPassword(email);
      setResult(data);
    } catch (err) {
      setError(err.response?.data?.error || 'Something went wrong. Try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-base px-4">
      <div className="w-full max-w-sm">
        <div className="flex items-center justify-center gap-2 mb-8">
          <PulseMark size={32} />
          <span className="font-display font-semibold text-xl text-text">PulseBoard</span>
        </div>

        <div className="card p-6 bg-surface border border-border rounded-xl">
          <h1 className="font-display text-lg font-semibold mb-1 text-text">Reset your password</h1>
          <p className="text-sm text-muted mb-6">Enter your email and we'll generate a reset link.</p>

          {!result ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs text-muted mb-1.5">Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="w-full bg-surface2 border border-border rounded-lg px-3 py-2 text-sm text-text placeholder:text-muted focus:outline-none focus:ring-1 focus:ring-pulse"
                  placeholder="you@example.com"
                />
              </div>

              {error && <p className="text-xs text-crit">{error}</p>}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2 rounded-lg text-sm font-medium bg-pulse/10 text-pulse hover:bg-pulse/20 disabled:opacity-50 transition-colors"
              >
                {loading ? 'Generating link…' : 'Send reset link'}
              </button>
            </form>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-text">{result.message}</p>
              {result.resetLink && (
                <div className="bg-surface2 border border-border rounded-lg p-3">
                  <p className="text-xs text-muted mb-1.5">
                    No email service is set up yet, so here's your reset link directly:
                  </p>
                  <a
                    href={result.resetLink}
                    className="text-xs text-pulse font-mono break-all"
                  >
                    {result.resetLink}
                  </a>
                </div>
              )}
            </div>
          )}

          <p className="text-xs text-muted text-center mt-5">
            Remembered your password?{' '}
            <Link to="/login" className="text-pulse font-medium">Sign in</Link>
          </p>
        </div>
      </div>
    </div>
  );
}