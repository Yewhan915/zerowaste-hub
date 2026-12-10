import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { AuthArt } from './Login';
import Logo from '../../components/ui/Logo';
import Icon from '../../components/ui/Icon';

// Sign-up, same poster layout as sign-in. The account type decides the dashboard the user gets.
const ROLES = [
  { value: 'customer', icon: 'bag', label: 'Customer', desc: 'Buy near-expiry food for less', name: 'Your name' },
  { value: 'vendor', icon: 'store', label: 'Vendor', desc: 'Sell near-expiry stock through a market', name: 'Business name' },
  { value: 'host_market', icon: 'pin', label: 'Host Market', desc: 'Run a pickup point and approve items', name: 'Market name' },
];

const FIREBASE_ERRORS = {
  'auth/email-already-in-use': 'An account with this email already exists. Sign in instead.',
  'auth/invalid-email': 'Enter a valid email address.',
  'auth/weak-password': 'Choose a stronger password (at least 6 characters).',
  'auth/network-request-failed': 'No connection. Check your internet and try again.',
};

export default function Register() {
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '', role: 'customer' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { register } = useAuth();
  const navigate = useNavigate();
  const role = ROLES.find((r) => r.value === form.role) || ROLES[0];

  function change(e) { setForm((f) => ({ ...f, [e.target.name]: e.target.value })); }

  async function handleSubmit(e) {
    e.preventDefault();
    if (form.password !== form.confirm) return setError('Passwords do not match.');
    if (form.password.length < 6) return setError('Password must be at least 6 characters.');
    setError('');
    setLoading(true);
    try {
      await register(form.email, form.password, form.name, form.role);
      navigate('/');
    } catch (err) {
      setError(FIREBASE_ERRORS[err.code] || err.message || 'Registration failed. Email may already be in use.');
    }
    setLoading(false);
  }

  return (
    <div className="auth">
      <AuthArt />
      <main className="auth-panel">
        <div className="auth-box">
          <Logo size={40} className="auth-mobile-logo" />
          <h2 className="auth-title">Create your account</h2>
          <p className="muted" style={{ marginTop: '0.35rem' }}>
            Already have one? <Link to="/login" style={{ fontWeight: 650 }}>Sign in</Link>
          </p>

          {error && <div className="alert alert-error" role="alert" style={{ marginTop: '1.25rem' }}><Icon name="alert" size={16} /> {error}</div>}

          <form onSubmit={handleSubmit} style={{ marginTop: '1.5rem' }}>
            <fieldset className="form-group role-fieldset">
              <legend className="label">I am joining as</legend>
              <div className="role-grid">
                {ROLES.map((r) => (
                  <label key={r.value} className={`role-option${form.role === r.value ? ' active' : ''}`}>
                    <input type="radio" name="role" value={r.value} checked={form.role === r.value} onChange={change} className="sr-only" />
                    <Icon name={r.icon} size={18} />
                    <strong>{r.label}</strong>
                    <span>{r.desc}</span>
                  </label>
                ))}
              </div>
              {form.role === 'host_market' && (
                <p className="cell-sub" style={{ marginTop: '0.5rem' }}>An administrator adds your pickup address before you can put items on sale.</p>
              )}
            </fieldset>

            <div className="form-group">
              <label htmlFor="reg-name">{role.name}</label>
              <input id="reg-name" name="name" className="form-control" autoComplete={form.role === 'customer' ? 'name' : 'organization'}
                placeholder={form.role === 'customer' ? 'e.g. Aisyah Rahman' : form.role === 'vendor' ? 'e.g. Kedai Roti Sibu' : 'e.g. Sibu Central Market'}
                value={form.name} onChange={change} required />
            </div>
            <div className="form-group">
              <label htmlFor="reg-email">Email address</label>
              <input id="reg-email" name="email" type="email" className="form-control" placeholder="you@example.com" autoComplete="email"
                value={form.email} onChange={change} required />
            </div>
            <div className="form-row-2">
              <div className="form-group">
                <label htmlFor="reg-password">Password</label>
                <input id="reg-password" name="password" type="password" className="form-control" placeholder="At least 6 characters" autoComplete="new-password"
                  value={form.password} onChange={change} required minLength={6} />
              </div>
              <div className="form-group">
                <label htmlFor="reg-confirm">Confirm password</label>
                <input id="reg-confirm" name="confirm" type="password" className="form-control" placeholder="Type it again" autoComplete="new-password"
                  value={form.confirm} onChange={change} required />
              </div>
            </div>

            <button type="submit" className="btn btn-primary btn-lg btn-block" style={{ marginTop: '0.5rem' }} disabled={loading}>
              {loading ? 'Creating account…' : `Create ${role.label.toLowerCase()} account`}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
