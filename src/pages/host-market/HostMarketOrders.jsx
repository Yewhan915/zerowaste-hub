import { useMemo, useState } from 'react';
import { collection, query, where, doc, getDocs, writeBatch } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { useAuth } from '../../contexts/AuthContext';
import { useLive } from '../../hooks/useLive';
import DashboardShell from '../../components/DashboardShell';
import { DemoBadge, EmptyState, Skeleton } from '../../components/ui/Bits';
import { useToast } from '../../components/ui/Toast';
import Icon from '../../components/ui/Icon';
import { rm, int, dateTime } from '../../components/ui/format';
import { toDate } from '../../utils/pricing';
import {
  ORDER_STATUS, OrderStatusPill, OrderStepper, isActiveOrder, nextStatus, orderCode,
} from '../../components/ui/OrderStatus';

// Host Market order queue. Active orders are listed oldest first (first come, first served);
// collected orders newest first. Moving an order on also moves its sales-ledger lines, so the
// payouts report knows which sales were collected.
const TABS = [
  { key: 'active', label: 'Active', match: isActiveOrder, queue: true },
  { key: 'pending', label: 'New', match: (o) => o.status === 'pending', queue: true },
  { key: 'preparing', label: 'Preparing', match: (o) => o.status === 'preparing', queue: true },
  { key: 'ready', label: 'Ready for pickup', match: (o) => o.status === 'ready', queue: true },
  { key: 'completed', label: 'Collected', match: (o) => o.status === 'completed' },
  { key: 'all', label: 'All', match: () => true },
];
const PAGE = 30;
const time = (o) => toDate(o.createdAt)?.getTime() || 0;

function OrderRow({ order, open, onToggle, onAdvance, busy }) {
  const status = ORDER_STATUS[order.status];
  const next = nextStatus(order.status);
  const items = order.items || [];
  const units = items.reduce((t, i) => t + (i.qty || 0), 0);
  const active = isActiveOrder(order);
  return (
    <li className={`order-row${open ? ' open' : ''}`}>
      <div className={`order-main${active ? '' : ' no-steps'}`}>
        <button type="button" className="order-toggle" aria-expanded={open} onClick={onToggle}>
          <span className="order-code">
            <Icon name="chevronRight" size={14} className="order-chevron" />
            {orderCode(order.id)}
            {order.seed && <span className="pill pill-demo">Demo</span>}
          </span>
          <span className="order-meta">{order.customerName || 'Customer'} · {dateTime(order.createdAt)} · {int(units)} {units === 1 ? 'item' : 'items'}</span>
        </button>
        {active && <OrderStepper status={order.status} compact />}
        <div className="order-side">
          <div className="order-total">
            <strong>{rm(order.totalAmount)}</strong>
            <span className="cell-sub">{active ? 'Pay at pickup' : 'Paid at pickup'}</span>
          </div>
          <OrderStatusPill status={order.status} />
          {next && (
            <button type="button" className={`btn btn-sm ${next === 'completed' ? 'btn-primary' : 'btn-secondary'}`} disabled={busy} onClick={onAdvance}>
              {busy ? 'Saving…' : status.action}
            </button>
          )}
        </div>
      </div>
      {open && (
        <div className="order-detail">
          <table className="order-items">
            <tbody>
              {items.map((item, i) => (
                <tr key={i}>
                  <td>{item.name}{item.discountPercentage > 0 && <span className="cell-sub"> · {item.discountPercentage}% off</span>}</td>
                  <td className="num">× {item.qty}</td>
                  <td className="num">{rm((item.discountedPrice || 0) * (item.qty || 0))}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr><td>Total</td><td /><td className="num">{rm(order.totalAmount)}</td></tr>
            </tfoot>
          </table>
          <div className="order-aside">
            <div><Icon name="pin" size={14} /> {order.pickupLocation || 'At your market counter'}</div>
            {order.note && <div className="order-note"><strong>Customer note:</strong> {order.note}</div>}
            {active && <OrderStepper status={order.status} />}
          </div>
        </div>
      )}
    </li>
  );
}

export default function HostMarketOrders() {
  const { userProfile } = useAuth();
  const uid = userProfile?.id;
  const toast = useToast();
  const orders = useLive(() => (uid ? query(collection(db, 'orders'), where('hostMarketId', '==', uid)) : null), [uid]);
  const [tab, setTab] = useState('active');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [limit, setLimit] = useState(PAGE);

  const counts = useMemo(
    () => Object.fromEntries(TABS.map((t) => [t.key, orders.data.filter(t.match).length])),
    [orders.data],
  );
  const current = TABS.find((t) => t.key === tab);
  const term = search.trim().toLowerCase();
  const visible = useMemo(() => orders.data
    .filter(current.match)
    .filter((o) => !term || `${orderCode(o.id)} ${o.customerName || ''} ${(o.items || []).map((i) => i.name).join(' ')}`.toLowerCase().includes(term))
    .sort((a, b) => (current.queue ? time(a) - time(b) : time(b) - time(a))), [orders.data, current, term]);
  const shown = visible.slice(0, limit);

  function pickTab(key) {
    setTab(key);
    setLimit(PAGE);
    setOpen(null);
  }

  async function advance(order) {
    const next = nextStatus(order.status);
    if (!next) return;
    setBusyId(order.id);
    try {
      // Keep the sales ledger lines in step with the order (older orders may have none).
      const lines = await getDocs(query(collection(db, 'sales'), where('hostMarketId', '==', uid), where('orderId', '==', order.id)));
      const batch = writeBatch(db);
      batch.update(doc(db, 'orders', order.id), { status: next });
      lines.docs.filter((d) => d.data().status === order.status).forEach((d) => batch.update(d.ref, { status: next }));
      await batch.commit();
      const who = order.customerName || 'the customer';
      toast.show({
        tone: 'good',
        title: `Order ${orderCode(order.id)} ${ORDER_STATUS[order.status].done}`,
        message: next === 'completed' ? `${rm(order.totalAmount)} collected from ${who}.`
          : next === 'ready' ? `${who} now sees it as ready in their orders.` : undefined,
      });
    } catch (err) {
      toast.show({ tone: 'bad', title: 'Could not update the order', message: err.message });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <DashboardShell
      role="host_market"
      title="Orders"
      subtitle="Prepare each order and hand it over at pickup. Customers pay when they collect."
      actions={<DemoBadge show={orders.data.some((o) => o.seed)} />}
    >
      <section className="card" aria-label="Orders">
        <div className="chart-head" style={{ flexWrap: 'wrap', alignItems: 'center' }}>
          <div className="tabs" role="tablist" aria-label="Order status" style={{ marginBottom: 0, borderBottom: 0, flex: '1 1 auto' }}>
            {TABS.map((t) => (
              <button key={t.key} type="button" role="tab" className="tab" aria-selected={tab === t.key} onClick={() => pickTab(t.key)}>
                {t.label} <span className="count">{counts[t.key]}</span>
              </button>
            ))}
          </div>
          <div className="input-wrap" style={{ flex: '0 1 230px' }}>
            <Icon name="search" size={15} />
            <input className="form-control" type="search" placeholder="Order, customer or item" aria-label="Search orders"
              value={search} onChange={(e) => { setSearch(e.target.value); setLimit(PAGE); }} />
          </div>
        </div>

        {orders.loading ? (
          <div className="card-body"><Skeleton height={220} /></div>
        ) : visible.length === 0 ? (
          <EmptyState icon="bag" title={term ? 'No matching orders' : current.queue ? 'All caught up' : 'No orders yet'}>
            {term ? 'Try another order number, name or item.' : current.queue ? 'New orders appear here as soon as customers place them.' : 'Collected orders are listed here.'}
          </EmptyState>
        ) : (
          <>
            <ul className="order-list">
              {shown.map((o) => (
                <OrderRow key={o.id} order={o} open={open === o.id} busy={busyId === o.id}
                  onToggle={() => setOpen(open === o.id ? null : o.id)} onAdvance={() => advance(o)} />
              ))}
            </ul>
            {visible.length > shown.length && (
              <div className="card-body" style={{ textAlign: 'center' }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setLimit((l) => l + PAGE)}>
                  Show {Math.min(PAGE, visible.length - shown.length)} more <span className="faint">({visible.length - shown.length} left)</span>
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </DashboardShell>
  );
}
