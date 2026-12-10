import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { collection, query, where } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { useAuth } from '../../contexts/AuthContext';
import { useLive, useMarketNames } from '../../hooks/useLive';
import Navbar from '../../components/Navbar';
import SiteFooter from '../../components/SiteFooter';
import { EmptyState, Skeleton, DemoBadge } from '../../components/ui/Bits';
import { OrderStatusPill, OrderStepper, isActiveOrder, orderCode } from '../../components/ui/OrderStatus';
import CountUp from '../../components/ui/CountUp';
import Icon from '../../components/ui/Icon';
import { rm, int, dateTime } from '../../components/ui/format';
import { customerImpact } from '../../utils/analytics';
import { toDate } from '../../utils/pricing';

// Customer orders: what is ready to collect, orders in progress (same four steps the market
// sees), past orders, and the customer's own impact from collected orders.
const PAST_PAGE = 10;
const time = (o) => toDate(o.createdAt)?.getTime() || 0;

function OrderRow({ order, market, open, onToggle }) {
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
          <span className="order-meta">{market} · {dateTime(order.createdAt)} · {int(units)} {units === 1 ? 'item' : 'items'}</span>
        </button>
        {active && <OrderStepper status={order.status} compact />}
        <div className="order-side">
          <div className="order-total">
            <strong>{rm(order.totalAmount)}</strong>
            <span className="cell-sub">{active ? 'Pay at pickup' : 'Paid at pickup'}</span>
          </div>
          <OrderStatusPill status={order.status} />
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
            <div><Icon name="pin" size={14} /> {order.pickupLocation || market}</div>
            {order.note && <div className="order-note"><strong>Your note:</strong> {order.note}</div>}
            {active && <OrderStepper status={order.status} />}
            <div className="cell-sub">Prices were fixed when you ordered. You pay at the market counter.</div>
          </div>
        </div>
      )}
    </li>
  );
}

export default function MyOrders() {
  const { userProfile } = useAuth();
  const uid = userProfile?.id;
  const markets = useMarketNames();
  const orders = useLive(() => (uid ? query(collection(db, 'orders'), where('customerId', '==', uid)) : null), [uid]);
  const [open, setOpen] = useState(null);
  const [pastLimit, setPastLimit] = useState(PAST_PAGE);

  const view = useMemo(() => {
    const sorted = [...orders.data].sort((a, b) => time(b) - time(a));
    const past = sorted.filter((o) => !isActiveOrder(o));
    return {
      active: sorted.filter(isActiveOrder),
      ready: sorted.filter((o) => o.status === 'ready'),
      past,
      impact: customerImpact(past.filter((o) => o.status === 'completed')),
      hasDemo: orders.data.some((o) => o.seed),
    };
  }, [orders.data]);

  const marketOf = (o) => markets[o.hostMarketId] || 'Host Market';
  const toggle = (id) => setOpen(open === id ? null : id);
  const { impact } = view;

  return (
    <>
      <Navbar />
      <main className="container shop-page animate-fade-up">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div>
            <h1 className="shop-title">My orders</h1>
            <p className="shop-sub" style={{ marginBottom: 0 }}>Track your pickups and see the food you have rescued.</p>
          </div>
          <DemoBadge show={view.hasDemo} />
        </div>

        {orders.loading ? (
          <div className="stack" style={{ marginTop: '1.4rem' }}><Skeleton height={96} /><Skeleton height={220} /></div>
        ) : orders.data.length === 0 ? (
          <div className="card" style={{ marginTop: '1.4rem' }}>
            <EmptyState icon="bag" title="No orders yet" action={<Link to="/home" className="btn btn-primary">Browse deals</Link>}>
              Reserve near-expiry food from a local Host Market and collect it the same day.
            </EmptyState>
          </div>
        ) : (
          <div className="stack" style={{ marginTop: '1.4rem' }}>
            <section className="impact-card four" aria-label="Your impact">
              <div className="impact-cell">
                <div className="impact-value"><CountUp value={impact.items} format={int} /></div>
                <div className="impact-label">Items rescued</div>
              </div>
              <div className="impact-cell">
                <div className="impact-value"><CountUp value={impact.saved} format={(v) => rm(v)} /></div>
                <div className="impact-label">Saved against full price</div>
              </div>
              <div className="impact-cell">
                <div className="impact-value"><CountUp value={impact.orders} format={int} /></div>
                <div className="impact-label">Orders collected</div>
              </div>
              <div className="impact-cell">
                <div className="impact-value impact-text">{impact.favouriteCategory || '—'}</div>
                <div className="impact-label">What you rescue most</div>
              </div>
            </section>

            {view.ready.map((o) => (
              <div key={o.id} className="ready-callout" role="status">
                <span className="ready-icon"><Icon name="bag" size={20} /></span>
                <div>
                  <strong>Order {orderCode(o.id)} is ready to collect</strong>
                  <div>At {marketOf(o)}{o.pickupLocation ? `, ${o.pickupLocation}` : ''}. Show the code and pay {rm(o.totalAmount)} at the counter.</div>
                </div>
              </div>
            ))}

            <section className="card" aria-labelledby="active-title">
              <div className="chart-head">
                <div>
                  <h2 id="active-title" className="card-title">In progress</h2>
                  <p className="card-sub">The market updates each step as it prepares your order</p>
                </div>
              </div>
              {view.active.length === 0 ? (
                <p className="card-body faint" style={{ paddingTop: 0 }}>Nothing in progress. <Link to="/home">Find a deal</Link></p>
              ) : (
                <ul className="order-list">
                  {view.active.map((o) => <OrderRow key={o.id} order={o} market={marketOf(o)} open={open === o.id} onToggle={() => toggle(o.id)} />)}
                </ul>
              )}
            </section>

            {view.past.length > 0 && (
              <section className="card" aria-labelledby="past-title">
                <div className="chart-head">
                  <div>
                    <h2 id="past-title" className="card-title">Past orders</h2>
                    <p className="card-sub">{int(view.past.length)} collected</p>
                  </div>
                </div>
                <ul className="order-list">
                  {view.past.slice(0, pastLimit).map((o) => <OrderRow key={o.id} order={o} market={marketOf(o)} open={open === o.id} onToggle={() => toggle(o.id)} />)}
                </ul>
                {view.past.length > pastLimit && (
                  <div className="card-body" style={{ textAlign: 'center' }}>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPastLimit((n) => n + PAST_PAGE)}>
                      Show {Math.min(PAST_PAGE, view.past.length - pastLimit)} more
                    </button>
                  </div>
                )}
              </section>
            )}
          </div>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
