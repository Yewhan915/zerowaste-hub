import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { collection, query, where } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { useAuth } from '../../contexts/AuthContext';
import { useLive, useMarketNames, usePlatformSettings } from '../../hooks/useLive';
import DashboardShell from '../../components/DashboardShell';
import ChartCard from '../../components/ui/ChartCard';
import { TrendChart } from '../../components/ui/charts';
import { KpiRow, KpiTile, StatTile } from '../../components/ui/Kpi';
import Seg, { PERIODS } from '../../components/ui/Seg';
import { RankedBars, MeterList, SegmentedBar, InsightList } from '../../components/ui/Lists';
import { DemoBadge, Skeleton, StockBar, ExpiryBadge } from '../../components/ui/Bits';
import Icon from '../../components/ui/Icon';
import { rm, rmCompact, int, rateText } from '../../components/ui/format';
import { TIER_COLORS, TIER_LABEL, tierParts } from '../../components/ui/tiers';
import { compareSales, periodRange, inRange, dailySeries, rankBy, sellThrough, discountMix, stockRows, isClosedBatch } from '../../utils/analytics';
import { vendorInsights } from '../../utils/recommendations';

const METRICS = {
  net:    { label: 'Net earnings', format: (v) => rmCompact(v), value: (s) => s.netAmount || 0, chart: rm, hint: 'Gross sales minus platform commission' },
  gmv:    { label: 'Gross sales', format: (v) => rmCompact(v), value: (s) => s.lineTotal || 0, chart: rm },
  units:  { label: 'Units sold', format: (v) => int(Math.round(v)), value: (s) => s.qty || 0, chart: int },
  orders: { label: 'Orders', format: (v) => int(Math.round(v)), chart: int },
};

export default function VendorDashboard() {
  const { userProfile } = useAuth();
  const uid = userProfile?.id;
  const [days, setDays] = useState(30);
  const [metric, setMetric] = useState('net');
  const sales = useLive(() => (uid ? query(collection(db, 'sales'), where('vendorId', '==', uid)) : null), [uid]);
  const inv = useLive(() => (uid ? query(collection(db, 'inventory'), where('vendorId', '==', uid)) : null), [uid]);
  const subs = useLive(() => (uid ? query(collection(db, 'submissions'), where('vendorId', '==', uid)) : null), [uid]);
  const markets = useMarketNames();
  const { rate } = usePlatformSettings();

  const view = useMemo(() => {
    const now = new Date();
    const r = periodRange(days, now);
    const current = inRange(sales.data, r.start, r.end);
    const m = METRICS[metric];
    const series = metric === 'orders'
      ? dailySeries([...new Map(current.map((s) => [s.orderId, s])).values()], { days, now })
      : dailySeries(current, { days, now, value: m.value });
    const live = stockRows(inv.data.filter((b) => !b.history && !isClosedBatch(b, now)), now)
      .filter((row) => row.state === 'on_sale' || row.state === 'expiring')
      .sort((a, b) => (a.daysLeft ?? 999) - (b.daysLeft ?? 999));
    return {
      cmp: compareSales(sales.data, days, now),
      series,
      topProducts: rankBy(current, (s) => s.name, (s) => s.qty, { limit: 6 }),
      byMarket: rankBy(current, (s) => s.hostMarketId, (s) => s.netAmount, { limit: 5, label: (s) => markets[s.hostMarketId] }),
      products: sellThrough(inRange(inv.data, r.start, r.end), (b) => b.name, now).sort((a, b) => b.rate - a.rate).slice(0, 6),
      mix: discountMix(current),
      live: live.slice(0, 5),
      liveCount: live.length,
      insights: vendorInsights({ sales: sales.data, inventory: inv.data, now, days }),
      hasDemo: current.some((s) => s.seed) || inv.data.some((b) => b.seed),
    };
  }, [sales.data, inv.data, markets, days, metric]);

  const subCount = (status) => subs.data.filter((s) => s.status === status).length;
  const c = view.cmp.current;
  const loading = sales.loading || inv.loading;

  return (
    <DashboardShell
      role="vendor"
      title={`Welcome back${userProfile?.name ? `, ${userProfile.name}` : ''}`}
      subtitle={`Your sales, stock and what to list next. Earnings are after the ${rateText(rate)} platform commission.`}
      actions={<><DemoBadge show={view.hasDemo} /><Seg label="Period" options={PERIODS} value={days} onChange={setDays} /></>}
    >
      <div className="stack">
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
                <h3 className="card-title">Suggestions for you</h3>
                <p className="card-sub">Based on your stock and the last {days} days of sales</p>
              </div>
              <Icon name="sparkles" size={18} style={{ color: 'var(--brand)' }} />
            </div>
            <InsightList items={view.insights} />
          </section>
        </div>

        <div className="grid grid-3">
          <ChartCard title="Best sellers" subtitle={`Units sold, last ${days} days`} padded>
            <RankedBars rows={view.topProducts} format={(v) => `${int(v)} units`} empty="No sales in this period" />
          </ChartCard>
          <ChartCard title="Sell-through by product" subtitle="Share of listed units that sold (finished batches)" padded>
            <MeterList rows={view.products} />
          </ChartCard>
          <ChartCard
            title="When your items sell"
            subtitle="Units sold at each discount tier"
            padded
            table={{ columns: [{ key: 'label', label: 'Tier' }, { key: 'units', label: 'Units', format: int }, { key: 'gmv', label: 'Sales', format: (v) => rm(v) }], rows: view.mix.map((m) => ({ ...m, label: TIER_LABEL[m.tier] })) }}
          >
            <SegmentedBar label="Units by discount tier" colors={TIER_COLORS} parts={tierParts(view.mix)} />
            <p className="card-sub" style={{ marginTop: '0.75rem' }}>Items that sell only at 70% off were listed late. Submitting earlier keeps more of the price.</p>
          </ChartCard>
        </div>

        <div className="grid grid-main">
          <section className="card" aria-label="Stock on sale">
            <div className="chart-head">
              <div>
                <h3 className="card-title">On sale now</h3>
                <p className="card-sub">{view.liveCount} batches, closest to expiry first</p>
              </div>
              <Link to="/vendor/stock" className="btn btn-ghost btn-sm">All stock <Icon name="arrowRight" size={14} /></Link>
            </div>
            {view.live.length === 0 ? (
              <p className="card-body faint" style={{ paddingTop: 0 }}>Nothing on sale right now. <Link to="/vendor/submit">Submit an item</Link>.</p>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th scope="col">Item</th><th scope="col">Stock left</th><th scope="col">Expiry</th><th scope="col" className="num">Price now</th></tr></thead>
                  <tbody>
                    {view.live.map((r) => (
                      <tr key={r.id}>
                        <td><strong>{r.name}</strong><div className="cell-sub">{markets[r.hostMarketId] || r.category}</div></td>
                        <td style={{ minWidth: 160 }}><StockBar remaining={r.remaining} initial={r.initial} /></td>
                        <td><ExpiryBadge daysLeft={r.daysLeft} /></td>
                        <td className="num"><strong>{rm(r.livePrice)}</strong>{r.discountPercentage > 0 && <div className="cell-sub">{r.discountPercentage}% off</div>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <div className="stack">
            <section className="card" aria-label="Submissions">
              <div className="chart-head">
                <div><h3 className="card-title">Submissions</h3><p className="card-sub">Items sent to Host Markets for approval</p></div>
                <Link to="/vendor/submissions" className="btn btn-ghost btn-sm">View <Icon name="arrowRight" size={14} /></Link>
              </div>
              <div className="kpi-row">
                <StatTile label="Waiting" value={subCount('pending')} format={int} />
                <StatTile label="Approved" value={subCount('approved')} format={int} />
                <StatTile label="Rejected" value={subCount('rejected')} format={int} />
              </div>
            </section>
            <ChartCard title="Where you sell" subtitle={`Net earnings by Host Market, last ${days} days`} padded>
              <RankedBars rows={view.byMarket} format={(v) => rm(v)} empty="No sales in this period" />
            </ChartCard>
          </div>
        </div>
      </div>
    </DashboardShell>
  );
}
