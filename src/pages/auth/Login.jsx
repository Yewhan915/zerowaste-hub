import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import Logo from '../../components/ui/Logo';
import Icon from '../../components/ui/Icon';

// Shared left-hand panel for the sign-in and register pages: the campaign poster with the logo.
export function AuthArt() {
  return (
    <aside className="auth-art">
      <img
        className="auth-poster"
        src="/brand/poster.webp"
        width="1086"
        height="1448"
        alt="ZeroWaste Hub poster: a miniature town of local shops and a market on a stroke of green paint, with the app showing near-expiry deals. From local shops to your basket."
      />
    </aside>
  );
}

const DEMO_ACCOUNTS = [
  ['Customer', 'customer@demo.com'],
  ['Vendor', 'vendor@demo.com'],
  ['Market', 'market@demo.com'],
  ['Admin', 'admin@demo.com'],
];

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(email, password);
      navigate('/');
    } catch {
      setError('Invalid email or password. Please try again.');
    }
    setLoading(false);
  }

  return (
    <div className="auth">
      <AuthArt />
      <main className="auth-panel">
        <div className="auth-box">
          <Logo size={40} className="auth-mobile-logo" />
          <h2 className="auth-title">Welcome back</h2>
          <p className="muted" style={{ marginTop: '0.35rem' }}>Sign in to your ZeroWaste Hub account.</p>

          {error && <div className="alert alert-error" role="alert" style={{ marginTop: '1.25rem' }}><Icon name="alert" size={16} /> {error}</div>}

          <form onSubmit={handleSubmit} style={{ marginTop: '1.5rem' }}>
            <div className="form-group">
              <label htmlFor="login-email">Email address</label>
              <input id="login-email" type="email" className="form-control" placeholder="you@example.com" autoComplete="email"
                value={email} onChange={(e) => setEmail(e.target.value)} required />
            </div>
            <div className="form-group">
              <label htmlFor="login-password">Password</label>
              <input id="login-password" type="password" className="form-control" placeholder="••••••••" autoComplete="current-password"
                value={password} onChange={(e) => setPassword(e.target.value)} required />
            </div>
            <button type="submit" className="btn btn-primary btn-lg btn-block" style={{ marginTop: '0.5rem' }} disabled={loading}>
              {loading ? 'Signing in…' : 'Sign in'}
            </button>
          </form>

          <p className="muted" style={{ textAlign: 'center', marginTop: '1.5rem', fontSize: '0.875rem' }}>
            Don’t have an account? <Link to="/register" style={{ fontWeight: 650 }}>Create one</Link>
          </p>

          {import.meta.env.DEV && (
            <div className="demo-box">
              <div className="demo-box-title">Demo accounts (development only)</div>
              <div className="demo-grid">
                {DEMO_ACCOUNTS.map(([role, mail]) => (
                  <button key={role} type="button" className="demo-account" onClick={() => { setEmail(mail); setPassword(import.meta.env.VITE_DEMO_PASSWORD || 'demo123'); }}>
                    <strong>{role}</strong>
                    <span>{mail}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
