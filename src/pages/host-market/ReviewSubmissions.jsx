import { useMemo, useState } from 'react';
import { collection, query, where, writeBatch, doc, updateDoc, getDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { useAuth } from '../../contexts/AuthContext';
import { useLive } from '../../hooks/useLive';
import DashboardShell from '../../components/DashboardShell';
import { EmptyState, Skeleton, ExpiryBadge, DiscountBadge, DemoBadge } from '../../components/ui/Bits';
import { useToast } from '../../components/ui/Toast';
import Icon from '../../components/ui/Icon';
import { rm, int, shortDate, dateTime } from '../../components/ui/format';
import { calculateDiscount, computeFinalPrice, toDate } from '../../utils/pricing';

// Vendors send near-expiry items to a Host Market; the market checks each one, may adjust the
// price, and approves it onto its shelves (inventory) or rejects it with a reason.
// Waiting submissions are listed oldest first: every day of delay uses up shelf life.
const TABS = [
  { key: 'pending', label: 'Waiting', queue: true },
  { key: 'approved', label: 'Approved' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'all', label: 'All' },
];
const STATUS = {
  pending: ['pill-warn', 'Waiting'],
  approved: ['pill-good', 'Approved'],
  rejected: ['pill-bad', 'Rejected'],
};
const time = (s) => toDate(s.createdAt)?.getTime() || 0;

function SubmissionRow({ s, open, onToggle, price, onPrice, reason, onReason, onApprove, onReject, busy }) {
  const { daysLeft, discountPercentage } = calculateDiscount(s.expiryDate);
  const [pill, label] = STATUS[s.status] || ['pill-neutral', s.status];
  const typed = parseFloat(price);
  const base = Number.isFinite(typed) && typed > 0 ? typed : s.originalPrice || 0;
  const today = computeFinalPrice(base, discountPercentage);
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
          <span className="order-meta">{s.vendorName || 'Vendor'} · {s.category} · {int(s.quantity)} units · sent {dateTime(s.createdAt)}</span>
        </button>
        <div>
          <ExpiryBadge daysLeft={daysLeft} />
          <div className="cell-sub">Expires {shortDate(s.expiryDate)}</div>
        </div>
        <div className="order-side">
          <div className="order-total">
            <strong>{rm(s.originalPrice)}</strong>
            <span className="cell-sub">Vendor’s price</span>
          </div>
          <span className={`pill ${pill}`}>{label}</span>
          {pending && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={onToggle} aria-expanded={open}>
              {open ? 'Close' : 'Review'}
            </button>
          )}
        </div>
      </div>

      {open && (
        <div className="order-detail review-detail">
          <div>
            {s.imageUrl && <img className="review-photo" src={s.imageUrl} alt={s.name} onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
            <p className="review-desc">{s.description || 'No description from the vendor.'}</p>
            {s.status === 'rejected' && s.rejectionReason && (
              <div className="alert alert-error" style={{ marginTop: '0.75rem' }}><Icon name="alert" size={16} /> Rejected: {s.rejectionReason}</div>
            )}
            {s.status === 'approved' && (
              <div className="alert alert-success" style={{ marginTop: '0.75rem' }}><Icon name="checkCircle" size={16} /> Approved{s.reviewedAt ? ` on ${shortDate(s.reviewedAt)}` : ''}. It is in your inventory.</div>
            )}
          </div>

          {pending && (
            <div className="review-panel">
              <label className="label" htmlFor={`price-${s.id}`}>Your price before discount (RM)</label>
              <input id={`price-${s.id}`} type="number" step="0.10" min="0.10" inputMode="decimal" className="form-control"
                placeholder={(s.originalPrice || 0).toFixed(2)} value={price} onChange={(e) => onPrice(e.target.value)} />
              <div className="review-price">
                <span className="cell-sub">Customers pay today</span>
                <div><strong>{rm(today)}</strong> <DiscountBadge percent={discountPercentage} /></div>
                <span className="cell-sub">The discount follows the expiry date automatically: 20% from 7 days left, up to 70% on the last day.</span>
              </div>
              <button type="button" className="btn btn-primary btn-block" disabled={busy} onClick={() => onApprove(base)}>
                <Icon name="check" size={16} /> {busy ? 'Saving…' : 'Approve and put on sale'}
              </button>
              <label className="label" htmlFor={`reason-${s.id}`} style={{ marginTop: '0.9rem' }}>Reason, if you reject it</label>
              <input id={`reason-${s.id}`} className="form-control" placeholder="e.g. Packaging damaged" value={reason} onChange={(e) => onReason(e.target.value)} />
              <button type="button" className="btn btn-danger-ghost btn-block" disabled={busy} onClick={onReject} style={{ marginTop: '0.5rem' }}>
                <Icon name="x" size={16} /> Reject
              </button>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

export default function ReviewSubmissions() {
  const { userProfile } = useAuth();
  const uid = userProfile?.id;
  const toast = useToast();
  const subs = useLive(() => (uid ? query(collection(db, 'submissions'), where('hostMarketId', '==', uid)) : null), [uid]);
  const [tab, setTab] = useState('pending');
  const [open, setOpen] = useState(null);
  const [prices, setPrices] = useState({});
  const [reasons, setReasons] = useState({});
  const [busyId, setBusyId] = useState(null);

  const counts = useMemo(() => {
    const c = { all: subs.data.length, pending: 0, approved: 0, rejected: 0 };
    subs.data.forEach((s) => { if (c[s.status] !== undefined) c[s.status] += 1; });
    return c;
  }, [subs.data]);
  const current = TABS.find((t) => t.key === tab);
  const visible = subs.data
    .filter((s) => tab === 'all' || s.status === tab)
    .sort((a, b) => (current.queue ? time(a) - time(b) : time(b) - time(a)));

  async function approve(s, approvedPrice) {
    const { daysLeft, discountPercentage, status } = calculateDiscount(s.expiryDate);
    if (status === 'invalid' || status === 'expired') {
      toast.show({ tone: 'bad', title: 'Check the expiry date', message: 'This item needs a valid expiry date that has not passed. Reject it and ask the vendor to resubmit.' });
      return;
    }
    setBusyId(s.id);
    try {
      const market = await getDoc(doc(db, 'hostMarkets', uid));
      const pickupLocation = market.data()?.location?.trim();
      if (!pickupLocation) {
        toast.show({ tone: 'bad', title: 'Your pickup address is missing', message: 'Ask an administrator to set your market’s pickup address, then approve again.' });
        return;
      }
      const discountedPrice = computeFinalPrice(approvedPrice, discountPercentage);
      const batch = writeBatch(db);
      batch.set(doc(collection(db, 'inventory')), {
        submissionId: s.id,
        vendorId: s.vendorId,
        vendorName: s.vendorName,
        hostMarketId: uid,
        name: s.name,
        description: s.description,
        category: s.category,
        imageUrl: s.imageUrl || '',
        approvedPrice,
        discountedPrice,
        discountPercentage,
        quantity: s.quantity,
        initialQuantity: s.quantity, // lets the vendor see how much has sold
        expiryDate: s.expiryDate,
        daysLeft,
        status: 'available',
        pickupLocation,
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, 'submissions', s.id), { status: 'approved', reviewedAt: serverTimestamp(), reviewedBy: uid });
      await batch.commit();
      setOpen(null);
      toast.show({ tone: 'good', title: `${s.name} is on sale`, message: `${int(s.quantity)} units at ${rm(discountedPrice)} today${discountPercentage ? ` (${discountPercentage}% off ${rm(approvedPrice)})` : ''}.` });
    } catch (err) {
      toast.show({ tone: 'bad', title: 'Could not approve the item', message: err.message });
    } finally {
      setBusyId(null);
    }
  }

  async function reject(s) {
    const reason = reasons[s.id]?.trim();
    if (!reason) {
      toast.show({ tone: 'info', title: 'Add a reason first', message: 'The vendor sees it, so they know what to fix.' });
      document.getElementById(`reason-${s.id}`)?.focus();
      return;
    }
    setBusyId(s.id);
    try {
      await updateDoc(doc(db, 'submissions', s.id), { status: 'rejected', rejectionReason: reason, reviewedAt: serverTimestamp(), reviewedBy: uid });
      setOpen(null);
      toast.show({ tone: 'good', title: `${s.name} rejected`, message: 'The vendor can see your reason.' });
    } catch (err) {
      toast.show({ tone: 'bad', title: 'Could not reject the item', message: err.message });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <DashboardShell
      role="host_market"
      title="Submissions"
      subtitle="Vendors send near-expiry items to your market. Check each one, set the price and approve it onto your shelves."
      actions={<DemoBadge show={subs.data.some((s) => s.seed)} />}
    >
      <section className="card" aria-label="Submissions">
        <div className="chart-head" style={{ alignItems: 'center' }}>
          <div className="tabs" role="tablist" aria-label="Submission status" style={{ marginBottom: 0, borderBottom: 0, flex: '1 1 auto' }}>
            {TABS.map((t) => (
              <button key={t.key} type="button" role="tab" className="tab" aria-selected={tab === t.key} onClick={() => { setTab(t.key); setOpen(null); }}>
                {t.label} <span className="count">{counts[t.key]}</span>
              </button>
            ))}
          </div>
        </div>
        {subs.loading ? (
          <div className="card-body"><Skeleton height={200} /></div>
        ) : visible.length === 0 ? (
          <EmptyState icon="inbox" title={tab === 'pending' ? 'Nothing waiting for review' : 'No submissions here'}>
            {tab === 'pending' ? 'When a vendor sends you an item, it appears here, oldest first.' : 'Reviewed submissions are listed here.'}
          </EmptyState>
        ) : (
          <ul className="order-list">
            {visible.map((s) => (
              <SubmissionRow
                key={s.id} s={s} open={open === s.id} busy={busyId === s.id}
                onToggle={() => setOpen(open === s.id ? null : s.id)}
                price={prices[s.id] || ''} onPrice={(v) => setPrices((p) => ({ ...p, [s.id]: v }))}
                reason={reasons[s.id] || ''} onReason={(v) => setReasons((r) => ({ ...r, [s.id]: v }))}
                onApprove={(price) => approve(s, price)} onReject={() => reject(s)}
              />
            ))}
          </ul>
        )}
      </section>
    </DashboardShell>
  );
}
