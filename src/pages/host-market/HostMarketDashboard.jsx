import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { collection, query, where } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { useAuth } from '../../contexts/AuthContext';
import { useLive } from '../../hooks/useLive';
import DashboardShell from '../../components/DashboardShell';
import ChartCard from '../../components/ui/ChartCard';
import { TrendChart, ColumnChart } from '../../components/ui/charts';
import { KpiRow, KpiTile } from '../../components/ui/Kpi';
import Seg, { PERIODS } from '../../components/ui/Seg';
import { RankedBars, InsightList } from '../../components/ui/Lists';
import { DemoBadge, Skeleton, StockBar } from '../../components/ui/Bits';
import CountUp from '../../components/ui/CountUp';
import Icon from '../../components/ui/Icon';
import { rm, rmCompact, int, dateTime, daysLeftText } from '../../components/ui/format';
import { hourWindow } from '../../components/ui/tiers';
import { OrderStatusPill, isActiveOrder, orderCode } from '../../components/ui/OrderStatus';
import { toDate } from '../../utils/pricing';
import {
  compareSales, periodRange, inRange, dailySeries, rankBy, hourlyCounts, stockRows, isClosedBatch,
} from '../../utils/analytics';
import { marketInsights } from '../../utils/recommendations';

// Host Market overview: what needs doing now (pickups, reviews, expiring stock), how the
// market is selling, and rule-based suggestions. Figures come from the sales ledger lines of
// orders placed at this market.
const METRICS = {
  gmv:     { label: 'Sales handled', format: (v) => rmCompact(v), value: (s) => s.lineTotal || 0, chart: rm, hint: 'Gross sales of orders placed at your market' },
  orders:  { label: 'Orders', format: (v) => int(Math.round(v)), chart: int },
  units:   { label: 'Items rescued', format: (v) => int(Math.round(v)), value: (s) => s.qty || 0, chart: int },
  savings: { label: 'Customer savings', format: (v) => rmCompact(v), value: (s) => ((s.approvedPrice || 0) - (s.unitPrice || 0)) * (s.qty || 0), chart: rm, hint: 'Full price minus what customers paid' },
};

function ActionTile({ to, label, value, note, tone }) {
  return (
    <Link to={to} className="kpi kpi-link">
      <div className="kpi-label">{label} <Icon name="arrowRight" size={12} /></div>
      <div className="kpi-value"><CountUp value={value} format={int} /></div>
      <div className={`kpi-note${tone ? ` ${tone}` : ''}`}>{note}</div>
    </Link>
  );
}

export default function HostMarketDashboard() {
  const { userProfile } = useAuth();
  const uid = userProfile?.id;
  const [days, setDays] = useState(30);
  const [metric, setMetric] = useState('gmv');
  const mine = (name, ...extra) => (uid ? query(collection(db, name), where('hostMarketId', '==', uid), ...extra) : null);
  const sales = useLive(() => mine('sales'), [uid]);
  const orders = useLive(() => mine('orders'), [uid]);
  const inv = useLive(() => mine('inventory'), [uid]);
  const subs = useLive(() => mine('submissions', where('status', '==', 'pending')), [uid]);

  const view = useMemo(() => {
    const now = new Date();
    const r = periodRange(days, now);
    const current = inRange(sales.data, r.start, r.end);
    const firstLines = [...new Map(current.map((s) => [s.orderId, s])).values()];
    const series = metric === 'orders'
      ? dailySeries(firstLines, { days, now })
      : dailySeries(current, { days, now, value: METRICS[metric].value });
    const live = stockRows(inv.data.filter((b) => !b.history && !isClosedBatch(b, now)), now)
      .filter((row) => row.state === 'on_sale' || row.state === 'expiring');
    const active = orders.data.filter(isActiveOrder);
    return {
      cmp: compareSales(sales.data, days, now),
      series,
      categories: rankBy(current, (s) => s.category, (s) => s.qty || 0, { limit: 6 }),
      vendors: rankBy(current, (s) => s.vendorId, (s) => s.lineTotal || 0, { limit: 5, label: (s) => s.vendorName || 'Vendor' }),
      hours: hourWindow(hourlyCounts(firstLines)),
      insights: marketInsights({ orders: orders.data, inventory: inv.data, submissions: subs.data, now, days }),
      toPrepare: active.filter((o) => o.status !== 'ready').length,
      ready: active.filter((o) => o.status === 'ready').length,
      queue: active.sort((a, b) => (toDate(a.createdAt)?.getTime() || 0) - (toDate(b.createdAt)?.getTime() || 0)).slice(0, 6),
      liveUnits: live.reduce((t, row) => t + row.remaining, 0),
      liveCount: live.length,
      expiring: live.filter((row) => row.atRisk).sort((a, b) => a.daysLeft - b.daysLeft || b.remaining - a.remaining),
      hasDemo: current.some((s) => s.seed) || inv.data.some((b) => b.seed),
    };
  }, [sales.data, orders.data, inv.data, subs.data, days, metric]);

  const loading = sales.loading || orders.loading || inv.loading;
  const c = view.cmp.current;

  return (
    <DashboardShell
      role="host_market"
      title={userProfile?.name || 'Market overview'}
      subtitle="Pickups, stock and sales at your market, with suggestions."
      actions={<><DemoBadge show={view.hasDemo} /><Seg label="Period" options={PERIODS} value={days} onChange={setDays} /></>}
    >
      <div className="stack">
        <section className="card" aria-label="Right now">
          <div className="chart-head">
            <div><h3 className="card-title">Right now</h3><p className="card-sub">Live, updates as orders come in</p></div>
            <span className="live-dot" aria-hidden="true" style={{ marginTop: '0.4rem' }} />
          </div>
          {loading ? <div className="card-body" style={{ paddingTop: 0 }}><Skeleton height={80} /></div> : (
            <div className="kpi-row">
              <ActionTile to="/host-market/orders" label="Orders to prepare" value={view.toPrepare}
                note={view.toPrepare ? 'Oldest first in the queue' : 'Nothing waiting'} />
              <ActionTile to="/host-market/orders" label="Ready for pickup" value={view.ready}
                note={view.ready ? 'Customers pay when they collect' : 'No pickups waiting'} />
              <ActionTile to="/host-market/submissions" label="Submissions to review" value={subs.data.length}
                note={subs.data.length ? 'Vendors are waiting for you' : 'All reviewed'} tone={subs.data.length ? 'bad' : undefined} />
              <ActionTile to="/host-market/inventory" label="Units on sale" value={view.liveUnits}
                note={view.expiring.length ? `${view.expiring.length} ${view.expiring.length === 1 ? 'item ends' : 'items end'} by tomorrow` : `${view.liveCount} batches`}
                tone={view.expiring.length ? 'bad' : undefined} />
            </div>
          )}
        </section>

        {loading ? <Skeleton height={112} /> : (
          <KpiRow>
            {Object.entries(METRICS).map(([key, m]) => (
              <KpiTile key={key} label={m.label} value={c[key]} format={m.format} hint={m.hint}
                delta={view.cmp.delta[key]} periodLabel={`${days} days`} active={metric === key} onClick={() => setMetric(key)} />
            ))}
          </KpiRow>
        )}

        <div className="grid grid-main">
          <ChartCard
            title={`${METRICS[metric].label} per day`}
            subtitle={`Last ${days} days · Malaysia time`}
            table={{ columns: [{ key: 'label', label: 'Day' }, { key: 'value', label: METRICS[metric].label, format: METRICS[metric].chart }], rows: [...view.series].reverse() }}
          >
            {loading ? <Skeleton height={240} /> : <TrendChart data={view.series} name={METRICS[metric].label} format={METRICS[metric].chart} />}
          </ChartCard>
          <section className="card" aria-label="Suggestions">
            <div className="chart-head">
              <div>
                <h3 className="card-title">Suggestions</h3>
                <p className="card-sub">Rule-based, from your orders, stock and reviews</p>
              </div>
              <Icon name="sparkles" size={18} style={{ color: 'var(--brand)' }} />
            </div>
            <InsightList items={view.insights} />
          </section>
        </div>

        <div className="grid grid-3">
          <ChartCard title="Top categories" subtitle={`Units sold, last ${days} days`} padded>
            <RankedBars rows={view.categories} format={(v) => `${int(v)} units`} empty="No sales in this period" />
          </ChartCard>
          <ChartCard
            title="Orders by hour"
            subtitle={`Last ${days} days · Malaysia time`}
            table={{ columns: [{ key: 'label', label: 'Hour' }, { key: 'value', label: 'Orders', format: int }], rows: view.hours }}
          >
            <ColumnChart data={view.hours} name="Orders" format={int} height={190} />
          </ChartCard>
          <ChartCard title="Top vendors here" subtitle={`Gross sales, last ${days} days`} padded>
            <RankedBars rows={view.vendors} format={(v) => rm(v)} empty="No sales in this period" />
          </ChartCard>
        </div>

        <div className="grid grid-2">
          <section className="card" aria-label="Order queue">
            <div className="chart-head">
              <div><h3 className="card-title">Order queue</h3><p className="card-sub">Active orders, oldest first</p></div>
              <Link to="/host-market/orders" className="btn btn-ghost btn-sm">All orders <Icon name="arrowRight" size={14} /></Link>
            </div>
            {view.queue.length === 0 ? (
              <p className="card-body faint" style={{ paddingTop: 0 }}>No active orders. New orders appear here straight away.</p>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <tbody>
                    {view.queue.map((o) => (
                      <tr key={o.id}>
                        <td><strong className="mono">{orderCode(o.id)}</strong><div className="cell-sub">{o.customerName || 'Customer'} · {dateTime(o.createdAt)}</div></td>
                        <td className="num"><strong>{rm(o.totalAmount)}</strong></td>
                        <td style={{ textAlign: 'right' }}><OrderStatusPill status={o.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="card" aria-label="Ending by tomorrow">
            <div className="chart-head">
              <div><h3 className="card-title">Ending by tomorrow</h3><p className="card-sub">Now 70% off: put them where customers see them first</p></div>
              <Link to="/host-market/inventory" className="btn btn-ghost btn-sm">Inventory <Icon name="arrowRight" size={14} /></Link>
            </div>
            {view.expiring.length === 0 ? (
              <p className="card-body faint" style={{ paddingTop: 0 }}>Nothing on your shelves expires by tomorrow.</p>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <tbody>
                    {view.expiring.slice(0, 6).map((r) => (
                      <tr key={r.id}>
                        <td><strong>{r.name}</strong><div className="cell-sub">{r.vendorName || r.category} · {daysLeftText(r.daysLeft)}</div></td>
                        <td style={{ minWidth: 110 }}>
                          <StockBar remaining={r.remaining} initial={r.initial} showText={false} />
                          <div className="cell-sub">{r.remaining} of {r.initial} left</div>
                        </td>
                        <td className="num"><strong>{rm(r.livePrice)}</strong><div className="cell-sub">{r.discountPercentage}% off</div></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>
    </DashboardShell>
  );
}
