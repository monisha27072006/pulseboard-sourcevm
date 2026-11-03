import { Activity, ArrowUpRight, ShieldCheck, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import PulseMark from './PulseMark';

export function GoogleMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 48 48" className="google-mark">
      <path fill="#FFC107" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5.1h6.6c3.9-3.6 6.1-8.8 6.1-15Z" />
      <path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.9l-6.6-5.1c-1.8 1.2-4 1.9-6.9 1.9-5.3 0-9.8-3.6-11.4-8.4H5.8v5.3A20 20 0 0 0 24 44Z" />
      <path fill="#4A90E2" d="M12.6 27.5a12 12 0 0 1 0-7v-5.3H5.8a20 20 0 0 0 0 17.6l6.8-5.3Z" />
      <path fill="#EA4335" d="M24 12.1c3 0 5.7 1 7.8 3.1l5.9-5.9C34.1 6 29.5 4 24 4A20 20 0 0 0 5.8 15.2l6.8 5.3c1.6-4.8 6.1-8.4 11.4-8.4Z" />
    </svg>
  );
}

export default function AuthShell({ eyebrow, title, description, children, footer }) {
  return (
    <main className="auth-page">
      <section className="auth-story" aria-label="LLM Monitor platform">
        <div className="auth-orb auth-orb-one" />
        <div className="auth-orb auth-orb-two" />
        <div className="auth-brand">
          <span className="auth-brand-mark"><PulseMark size={29} /></span>
          <span>LLM Monitor</span>
          <span className="auth-brand-tag">OBSERVABILITY</span>
        </div>

        <div className="auth-story-content">
          <div className="auth-live-pill"><span /> LIVE MODEL TELEMETRY</div>
          <h2>Clarity for every<br /><span>AI interaction.</span></h2>
          <p>Follow every request, token, and tool call — from the first prompt to the final response.</p>

          <div className="auth-visual">
            <div className="auth-visual-top">
              <div>
                <span className="auth-chart-label">REQUEST HEALTH</span>
                <strong>All systems operational</strong>
              </div>
              <span className="auth-visual-icon"><Activity size={17} /></span>
            </div>
            <div className="auth-chart">
              <div className="auth-chart-lines"><i /><i /><i /></div>
              <svg viewBox="0 0 520 150" preserveAspectRatio="none" role="img" aria-label="Request health trend">
                <defs>
                  <linearGradient id="authArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#9e9bff" stopOpacity=".34" />
                    <stop offset="100%" stopColor="#9e9bff" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path className="auth-chart-area" d="M0 118 C45 108 48 67 91 78 S151 112 194 83 S250 52 290 67 S344 96 383 52 S441 43 470 35 S502 22 520 16 V150 H0Z" />
                <path className="auth-chart-line" d="M0 118 C45 108 48 67 91 78 S151 112 194 83 S250 52 290 67 S344 96 383 52 S441 43 470 35 S502 22 520 16" />
                <circle className="auth-chart-point" cx="470" cy="35" r="5" />
              </svg>
              <div className="auth-chart-axis"><span>09:00</span><span>09:15</span><span>09:30</span><span>09:45</span></div>
            </div>
            <div className="auth-visual-stats">
              <div><span>Success rate</span><strong>99.2%</strong></div>
              <div><span>Avg. latency</span><strong>842 ms</strong></div>
              <div><span>Tokens today</span><strong>2.4M</strong></div>
            </div>
          </div>
        </div>

        <div className="auth-story-bottom">
          <span><ShieldCheck size={15} /> Built for teams shipping AI</span>
          <span>Trusted observability <ArrowUpRight size={14} /></span>
        </div>
      </section>

      <section className="auth-form-side">
        <div className="auth-mobile-brand">
          <PulseMark size={28} /> <span>LLM Monitor</span>
        </div>
        <div className="auth-form-wrap">
          <div className="auth-intro">
            <span className="auth-eyebrow"><Sparkles size={14} /> {eyebrow}</span>
            <h1>{title}</h1>
            <p>{description}</p>
          </div>
          {children}
          {footer}
          <p className="auth-legal">By continuing, you agree to our <a href="#terms">Terms</a> and <a href="#privacy">Privacy Policy</a>.</p>
        </div>
        <Link to="/" className="auth-back-link">← Back to LLM Monitor</Link>
      </section>
    </main>
  );
}
