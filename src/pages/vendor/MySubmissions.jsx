import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { collection, deleteDoc, doc, query, where } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { useAuth } from '../../contexts/AuthContext';
import { useLive, useMarketNames } from '../../hooks/useLive';
import DashboardShell from '../../components/DashboardShell';
import { StatTile } from '../../components/ui/Kpi';
import { EmptyState, Skeleton, DemoBadge, ExpiryBadge } from '../../components/ui/Bits';
import ProductImage from '../../components/ui/ProductImage';
import { useToast } from '../../components/ui/Toast';
import Icon from '../../components/ui/Icon';
import { rm, int, pct, shortDate, dateTime } from '../../components/ui/format';
import { calculateDiscount, toDate } from '../../utils/pricing';

// Everything the vendor has sent to Host Markets: what is still waiting (oldest first, since
// every day of waiting uses up shelf life), what was approved, and why items were rejected.
// A rejected item can be sent again with its details filled in.
const TABS = [
  { key: 'all', label: 'All' },
  { key: 'pending', label: 'Waiting', queue: true },
  { key: 'approved', label: 'Approved' },
  { key: 'rejected', label: 'Rejected' },
];
const STATUS = {
  pending: ['pill-warn', 'Waiting'],
  approved: ['pill-good', 'Approved'],
  rejected: ['pill-bad', 'Rejected'],
};
const DAY = 86_400_000;
const time = (s) => toDate(s.createdAt)?.getTime() || 0;

function SubmissionRow({ s, market, open, onToggle, onWithdraw, busy }) {
  const { daysLeft } = calculateDiscount(s.expiryDate);
  const [pill, label] = STATUS[s.status] || ['pill-neutral', s.status];
  const pending = s.status === 'pending';
  return (
    <li className={`order-row${open ? ' open' : ''}`}>
      <div className="order-main">
        <button type="button" className="order-toggle" aria-expanded={open} onClick={onToggle}>
          <span className="order-code" style={{ fontFamily: 'inherit', fontSize: '0.92rem' }}>
            <Icon name="chevronRight" size={14} className="order-chevron" />
            {s.name}
            {s.seed && <span className="pill pill-demo">Demo</span>}
          </span>
          <span className="order-meta">{market} · {s.category} · {int(s.quantity)} units · sent {dateTime(s.createdAt)}</span>
        </button>
        <div>
          {pending ? <ExpiryBadge daysLeft={daysLeft} /> : s.reviewedAt ? <span className="cell-sub">Reviewed {shortDate(s.reviewedAt)}</span> : null}
          <div className="cell-sub">Expires {shortDate(s.expiryDate)}</div>
        </div>
        <div className="order-side">
          <div className="order-total">
            <strong>{rm(s.originalPrice)}</strong>
            <span className="cell-sub">Your price</span>
          </div>
          <span className={`pill ${pill}`}>{label}</span>
        </div>
      </div>

      {open && (
        <div className="order-detail review-detail">
          <div>
            {s.imageUrl && <ProductImage src={s.imageUrl} alt={s.name} className="review-photo" label={s.category} />}
            <p className="review-desc">{s.description || 'No description.'}</p>
          </div>
          <div className="review-panel">
            {pending && (
              <>
                <p style={{ fontSize: '0.86rem' }}><strong>Waiting for {market}.</strong> The market checks the item, sets the final price and puts it on sale.</p>
                <p className="cell-sub" style={{ marginTop: '0.5rem' }}>You can withdraw it until it is reviewed.</p>
                <button type="button" className="btn btn-danger-ghost btn-block" style={{ marginTop: '0.85rem' }} disabled={busy} onClick={onWithdraw}>
                  <Icon name="x" size={16} /> {busy ? 'Withdrawing…' : 'Withdraw'}
                </button>
              </>
            )}
            {s.status === 'approved' && (
              <>
                <div className="alert alert-success" style={{ marginBottom: 0 }}><Icon name="checkCircle" size={16} /> Approved{s.reviewedAt ? ` on ${shortDate(s.reviewedAt)}` : ''}. It is on sale at {market}.</div>
                <Link to="/vendor/stock" className="btn btn-secondary btn-block" style={{ marginTop: '0.85rem' }}>
                  See how much is left <Icon name="arrowRight" size={15} />
                </Link>
              </>
            )}
            {s.status === 'rejected' && (
              <>
                <div className="alert alert-error" style={{ marginBottom: 0 }}><Icon name="alert" size={16} /> {s.rejectionReason ? `Rejected: ${s.rejectionReason}` : 'Rejected. The market gave no reason.'}</div>
                <Link to="/vendor/submit" state={{ from: s }} className="btn btn-secondary btn-block" style={{ marginTop: '0.85rem' }}>
                  <Icon name="refresh" size={15} /> Fix and send again
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

export default function MySubmissions() {
  const { userProfile } = useAuth();
  const uid = userProfile?.id;
  const toast = useToast();
  const markets = useMarketNames();
  const subs = useLive(() => (uid ? query(collection(db, 'submissions'), where('vendorId', '==', uid)) : null), [uid]);
  const [tab, setTab] = useState('all');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const stats = useMemo(() => {
    const c = { all: subs.data.length, pending: 0, approved: 0, rejected: 0 };
    subs.data.forEach((s) => { if (c[s.status] !== undefined) c[s.status] += 1; });
    const waiting = subs.data.filter((s) => s.status === 'pending');
    const oldest = waiting.length ? Math.min(...waiting.map(time).filter(Boolean)) : null;
    const decided = c.approved + c.rejected;
    return {
      counts: c,
      approvalRate: decided ? c.approved / decided : null,
      unitsApproved: subs.data.filter((s) => s.status === 'approved').reduce((t, s) => t + (s.quantity || 0), 0),
      oldestDays: Number.isFinite(oldest) ? Math.floor((Date.now() - oldest) / DAY) : null,
      lastMonth: subs.data.filter((s) => time(s) > Date.now() - 30 * DAY).length,
    };
  }, [subs.data]);

  const marketOf = (s) => s.hostMarketName || markets[s.hostMarketId] || 'Host Market';
  const current = TABS.find((t) => t.key === tab);
  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const visible = subs.data
    .filter((s) => tab === 'all' || s.status === tab)
    .filter((s) => words.every((w) => `${s.name} ${s.category} ${marketOf(s)}`.toLowerCase().includes(w)))
    .sort((a, b) => (current.queue ? time(a) - time(b) : time(b) - time(a)));
  const { counts } = stats;

  async function withdraw(s) {
    if (!window.confirm(`Withdraw ${s.name}?\n\n${marketOf(s)} will no longer see it.`)) return;
    setBusyId(s.id);
    try {
      await deleteDoc(doc(db, 'submissions', s.id));
      setOpen(null);
      toast.show({ tone: 'good', title: `${s.name} withdrawn`, message: 'The market will not review it.' });
    } catch (err) {
      toast.show({ tone: 'bad', title: 'Could not withdraw it', message: err.message });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <DashboardShell
      role="vendor"
      title="Submissions"
      subtitle="Items you have sent to Host Markets, and what each market decided."
      actions={<><DemoBadge show={subs.data.some((s) => s.seed)} /><Link to="/vendor/submit" className="btn btn-primary btn-sm"><Icon name="plus" size={15} /> Submit item</Link></>}
    >
      <div className="stack">
        <section className="card" aria-label="Submission summary">
          <div className="kpi-row">
            <StatTile label="Items sent" value={counts.all} format={int} note={`${int(stats.lastMonth)} in the last 30 days`} />
            <StatTile label="Waiting for review" value={counts.pending} format={int}
              note={stats.oldestDays === null ? 'Nothing waiting' : stats.oldestDays === 0 ? 'Oldest sent today' : `Oldest sent ${stats.oldestDays} ${stats.oldestDays === 1 ? 'day' : 'days'} ago`} />
            <StatTile label="Approval rate" value={stats.approvalRate ?? NaN} format={(v) => pct(v)}
              note={`${int(counts.approved)} approved · ${int(counts.rejected)} rejected`} />
            <StatTile label="Units approved" value={stats.unitsApproved} format={int} note="Put on sale by the markets" />
          </div>
        </section>

        <section className="card" aria-label="Submissions">
          <div className="chart-head" style={{ flexWrap: 'wrap', alignItems: 'center' }}>
            <div className="tabs" role="tablist" aria-label="Submission status" style={{ marginBottom: 0, borderBottom: 0, flex: '1 1 auto' }}>
              {TABS.map((t) => (
                <button key={t.key} type="button" role="tab" className="tab" aria-selected={tab === t.key} onClick={() => { setTab(t.key); setOpen(null); }}>
                  {t.label} <span className="count">{int(counts[t.key])}</span>
                </button>
              ))}
            </div>
            <div className="input-wrap" style={{ flex: '0 1 220px' }}>
              <Icon name="search" size={15} />
              <input className="form-control" type="search" placeholder="Search items" aria-label="Search submissions"
                value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
          </div>

          {subs.error ? (
            <div className="card-body"><div className="alert alert-error" role="alert"><Icon name="alert" size={16} /> Could not load your submissions: {subs.error.message}</div></div>
          ) : subs.loading ? (
            <div className="card-body"><Skeleton height={220} /></div>
          ) : subs.data.length === 0 ? (
            <EmptyState icon="inbox" title="Nothing sent yet" action={<Link to="/vendor/submit" className="btn btn-primary btn-sm">Submit your first item</Link>}>
              Send a near-expiry item to a Host Market. It appears here while the market reviews it.
            </EmptyState>
          ) : visible.length === 0 ? (
            <EmptyState icon="search" title="Nothing here">No submissions match this filter.</EmptyState>
          ) : (
            <ul className="order-list">
              {visible.map((s) => (
                <SubmissionRow key={s.id} s={s} market={marketOf(s)} open={open === s.id} busy={busyId === s.id}
                  onToggle={() => setOpen(open === s.id ? null : s.id)} onWithdraw={() => withdraw(s)} />
              ))}
            </ul>
          )}
        </section>
      </div>
    </DashboardShell>
  );
}
