import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { collection, doc, query, updateDoc, where } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { useAuth } from '../../contexts/AuthContext';
import { useLive } from '../../hooks/useLive';
import Navbar from '../../components/Navbar';
import SiteFooter from '../../components/SiteFooter';
import { useToast } from '../../components/ui/Toast';
import CountUp from '../../components/ui/CountUp';
import Icon from '../../components/ui/Icon';
import { rm, int } from '../../components/ui/format';
import { customerImpact } from '../../utils/analytics';
import { toDate } from '../../utils/pricing';

// Customer profile: name (the only field a user may change, see firestore.rules), email,
// what they have rescued so far, and sign out.
export default function Profile() {
  const { userProfile, logout, patchProfile } = useAuth();
  const uid = userProfile?.id;
  const toast = useToast();
  const navigate = useNavigate();
  const orders = useLive(() => (uid ? query(collection(db, 'orders'), where('customerId', '==', uid)) : null), [uid]);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(userProfile?.name || '');
  const [saving, setSaving] = useState(false);

  const impact = useMemo(() => customerImpact(orders.data.filter((o) => o.status === 'completed')), [orders.data]);
  const inProgress = orders.data.filter((o) => o.status !== 'completed').length;
  const since = toDate(userProfile?.createdAt);
  const initial = userProfile?.name?.trim()?.[0]?.toUpperCase() || 'U';
  const trimmed = name.trim();
  const nameError = trimmed.length < 2 ? 'Use at least 2 characters.' : trimmed.length > 60 ? 'Use 60 characters or fewer.' : '';

  function startEdit() {
    setName(userProfile?.name || '');
    setEditing(true);
  }

  async function save(e) {
    e.preventDefault();
    if (nameError || trimmed === userProfile?.name) { setEditing(false); return; }
    setSaving(true);
    try {
      await updateDoc(doc(db, 'users', uid), { name: trimmed });
      patchProfile({ name: trimmed });
      setEditing(false);
      toast.show({ tone: 'good', title: 'Name updated', message: `Markets will see ${trimmed} on your orders.` });
    } catch (err) {
      toast.show({ tone: 'bad', title: 'Could not save your name', message: err.message });
    } finally {
      setSaving(false);
    }
  }

  async function signOut() {
    await logout();
    navigate('/login');
  }

  return (
    <>
      <Navbar />
      <main className="container shop-page animate-fade-up">
        <header className="profile-head">
          <span className="profile-avatar" aria-hidden="true">{initial}</span>
          <div style={{ minWidth: 0 }}>
            <h1 className="shop-title">{userProfile?.name || 'Your profile'}</h1>
            <p className="shop-sub" style={{ margin: '0.25rem 0 0' }}>
              {userProfile?.email}{since && Number.isFinite(since.getTime()) ? ` · rescuing food since ${since.toLocaleDateString('en-MY', { month: 'long', year: 'numeric' })}` : ''}
            </p>
          </div>
        </header>

        <div className="grid grid-2" style={{ marginTop: '1.5rem', alignItems: 'start' }}>
          <section className="card" aria-labelledby="account-title">
            <div className="card-body">
              <h2 id="account-title" className="card-title">Account</h2>
              {editing ? (
                <form onSubmit={save} style={{ marginTop: '1rem' }} noValidate>
                  <label className="label" htmlFor="profile-name">Name</label>
                  <input id="profile-name" className="form-control" value={name} onChange={(e) => setName(e.target.value)}
                    autoComplete="name" maxLength={80} aria-invalid={Boolean(nameError)} aria-describedby="profile-name-help" autoFocus />
                  <div id="profile-name-help" className={`cell-sub${nameError ? ' text-bad' : ''}`} style={{ marginTop: '0.4rem' }}>
                    {nameError || 'Shown to the market on your orders.'}
                  </div>
                  <div className="row" style={{ marginTop: '1rem' }}>
                    <button type="submit" className="btn btn-primary" disabled={saving || Boolean(nameError)}>{saving ? 'Saving…' : 'Save'}</button>
                    <button type="button" className="btn btn-secondary" onClick={() => setEditing(false)} disabled={saving}>Cancel</button>
                  </div>
                </form>
              ) : (
                <dl className="info-list">
                  <div><dt>Name</dt><dd>{userProfile?.name}</dd></div>
                  <div><dt>Email</dt><dd>{userProfile?.email}</dd></div>
                  <div><dt>Account type</dt><dd>Customer</dd></div>
                </dl>
              )}
              {!editing && (
                <div className="row" style={{ marginTop: '1rem', flexWrap: 'wrap' }}>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={startEdit}><Icon name="user" size={14} /> Edit name</button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={signOut}><Icon name="logout" size={14} /> Sign out</button>
                </div>
              )}
            </div>
          </section>

          <section className="card" aria-labelledby="impact-title">
            <div className="card-body">
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <h2 id="impact-title" className="card-title">What you have rescued</h2>
                <Icon name="leaf" size={18} style={{ color: 'var(--brand)' }} />
              </div>
              <div className="profile-stats">
                <div><strong><CountUp value={impact.items} format={int} /></strong><span>items rescued</span></div>
                <div><strong><CountUp value={impact.saved} format={(v) => rm(v)} /></strong><span>saved against full price</span></div>
                <div><strong><CountUp value={impact.orders} format={int} /></strong><span>orders collected</span></div>
              </div>
              <p className="cell-sub" style={{ marginTop: '0.9rem' }}>
                {impact.favouriteCategory ? `You rescue ${impact.favouriteCategory} most often. ` : ''}
                {inProgress ? `${inProgress} ${inProgress === 1 ? 'order is' : 'orders are'} in progress. ` : ''}
                Counted from collected orders only.
              </p>
              <Link to="/orders" className="btn btn-ghost btn-sm" style={{ marginTop: '0.6rem' }}>My orders <Icon name="arrowRight" size={14} /></Link>
            </div>
          </section>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
