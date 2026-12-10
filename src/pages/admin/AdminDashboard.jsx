import { useMemo, useState } from 'react';
import { collection } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { seedAll, clearAndReseed, backfillSalesLedger } from '../../firebase/seedData';
import { useLive, usePlatformSettings } from '../../hooks/useLive';
import DashboardShell from '../../components/DashboardShell';
import ChartCard from '../../components/ui/ChartCard';
import { TrendChart, ColumnChart } from '../../components/ui/charts';
import { KpiRow, KpiTile, StatTile } from '../../components/ui/Kpi';
import Seg, { PERIODS } from '../../components/ui/Seg';
import { RankedBars, MeterList, SegmentedBar, InsightList } from '../../components/ui/Lists';
import { DemoBadge, Skeleton } from '../../components/ui/Bits';
import { useToast } from '../../components/ui/Toast';
import Icon from '../../components/ui/Icon';
import { rm, rmCompact, int, compact, pct } from '../../components/ui/format';
import { TIER_COLORS, TIER_LABEL, tierParts, hourWindow } from '../../components/ui/tiers';
import {
  compareSales, periodRange, inRange, dailySeries, rankBy, sellThrough, discountMix, hourlyCounts,
} from '../../utils/analytics';
import { adminInsights } from '../../utils/recommendations';
import { computeFixedCosts, SCENARIOS } from '../../utils/businessModel';

// Each KPI tile selects what the main chart plots (Plausible-style metric tabs).
const METRICS = {
  gmv:        { label: 'Gross sales (GMV)', format: (v) => rmCompact(v), value: (s) => s.lineTotal || 0, chart: rm },
  commission: { label: 'Commission revenue', format: (v) => rmCompact(v), value: (s) => s.commissionAmount || 0, chart: rm },
  orders:     { label: 'Orders', format: (v) => int(Math.round(v)), chart: int },
  units:      { label: 'Items rescued', format: (v) => int(Math.round(v)), value: (s) => s.qty || 0, chart: int },
  aov:        { label: 'Avg order value', format: (v) => rm(v), chart: (v) => (v === null ? 'No orders' : rm(v)) },
  savings:    { label: 'Customer savings', format: (v) => rmCompact(v), value: (s) => ((s.approvedPrice || 0) - (s.unitPrice || 0)) * (s.qty || 0), chart: rm },
};

// Average order value per day; days without orders are gaps, not zeros.
function aovSeries(lines, opts) {
  const gmv = dailySeries(lines, { ...opts, value: (s) => s.lineTotal || 0 });
  const orders = dailySeries([...new Map(lines.map((s) => [s.orderId, s])).values()], opts);
  return gmv.map((g, i) => ({ ...g, value: orders[i].value ? Math.round((g.value / orders[i].value) * 100) / 100 : null }));
}


export default function AdminDashboard() {
  const toast = useToast();
  const [days, setDays] = useState(30);
  const [metric, setMetric] = useState('gmv');
  const [vendorView, setVendorView] = useState('supply');
  const [busy, setBusy] = useState('');
  const sales = useLive(() => collection(db, 'sales'), []);
  const inventory = useLive(() => collection(db, 'inventory'), []);
  const users = useLive(() => collection(db, 'users'), []);
  const markets = useLive(() => collection(db, 'hostMarkets'), []);
  const { rate, settings } = usePlatformSettings();
  const fixedCosts = settings?.costModel?.fixedCosts || computeFixedCosts(SCENARIOS.lean).total;
  const loading = sales.loading || inventory.loading;

  const view = useMemo(() => {
    const now = new Date();
    const range = periodRange(days, now);
    const current = inRange(sales.data, range.start, range.end);
    const cmp = compareSales(sales.data, days, now);
    const orderFirstLines = [...new Map(current.map((s) => [s.orderId, s])).values()];
    const m = METRICS[metric];
    let series;
    if (metric === 'orders') series = dailySeries(orderFirstLines, { days, now });
    else if (metric === 'aov') series = aovSeries(current, { days, now });
    else series = dailySeries(current, { days, now, value: m.value });
    const batches = inRange(inventory.data, range.start, range.end);
    const marketNames = Object.fromEntries(markets.data.map((x) => [x.id, x.name]));
    return {
      cmp,
      series,
      topProducts: rankBy(current, (s) => s.name, (s) => s.qty, { limit: 6 }),
      supply: rankBy(batches, (b) => b.vendorId, (b) => b.initialQuantity ?? b.quantity ?? 0, { limit: 6, label: (b) => b.vendorName || 'Unnamed vendor' }),
      vendorSales: rankBy(current, (s) => s.vendorId, (s) => s.lineTotal, { limit: 6, label: (s) => s.vendorName || 'Unnamed vendor' }),
      topMarkets: rankBy(current, (s) => s.hostMarketId, (s) => s.lineTotal, { limit: 5, label: (s) => marketNames[s.hostMarketId] || 'Unknown market' }),
      sellThrough: sellThrough(batches, (b) => b.category, now).sort((a, b) => b.rate - a.rate),
      mix: discountMix(current),
      hours: hourWindow(hourlyCounts(orderFirstLines)),
      insights: adminInsights({ sales: sales.data, inventory: inventory.data, now, fixedCosts, rate, days }),
      hasDemo: current.some((s) => s.seed) || batches.some((b) => b.seed),
      liveItems: inventory.data.filter((b) => b.status === 'available' && !b.history).length,
    };
  }, [sales.data, inventory.data, markets.data, days, metric, fixedCosts, rate]);

  const roles = users.data.reduce((acc, u) => ({ ...acc, [u.role]: (acc[u.role] || 0) + 1 }), {});
  const periodLabel = `${days} days`;
  const c = view.cmp.current;
  const d = view.cmp.delta;

  async function run(kind) {
    const labels = { seed: 'Seeding demo data', reseed: 'Reseeding demo data', backfill: 'Building the sales ledger' };
    if (kind === 'reseed' && !window.confirm('Replace all demo data (stock, simulated orders and sales) with a fresh set dated from today? Real orders are kept.')) return;
    setBusy(kind);
    try {
      if (kind === 'backfill') {
        const r = await backfillSalesLedger();
        toast.show({ tone: 'good', title: 'Sales ledger updated', message: `${r.lines} ledger lines added for ${r.orders} older orders.` });
      } else {
        const r = kind === 'seed' ? await seedAll() : await clearAndReseed();
        const removed = r.deleted.inventory + r.deleted.orders + r.deleted.sales;
        toast.show({
          tone: 'good',
          title: kind === 'seed' ? 'Demo data ready' : 'Demo data refreshed',
          message: `${r.created} items on sale under ${r.marketName || 'the demo markets'}; ${r.history.orders} simulated orders over 60 days.${removed ? ` Removed ${removed} old demo records.` : ''}`,
        });
      }
    } catch (err) {
      toast.show({ tone: 'bad', title: `${labels[kind]} failed`, message: err.message });
    } finally {
      setBusy('');
    }
  }

  return (
    <DashboardShell
      role="admin"
      title="Platform analytics"
      subtitle="Sales, supply and waste across every market, with recommendations."
      actions={<><DemoBadge show={view.hasDemo} /><Seg label="Period" options={PERIODS} value={days} onChange={setDays} /></>}
    >
      <div className="stack">
        {loading ? <Skeleton height={112} /> : (
          <KpiRow>
            {Object.entries(METRICS).map(([key, m]) => (
              <KpiTile key={key} label={m.label} value={c[key]} format={m.format}
                delta={d[key]} periodLabel={periodLabel} active={metric === key} onClick={() => setMetric(key)} />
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

          <section className="card" aria-label="Recommendations">
            <div className="chart-head">
              <div>
                <h3 className="card-title">Recommendations</h3>
                <p className="card-sub">Rule-based, from the last {days} days</p>
              </div>
              <Icon name="sparkles" size={18} style={{ color: 'var(--brand)' }} />
            </div>
            <InsightList items={view.insights} />
          </section>
        </div>

        <div className="grid grid-3">
          <ChartCard title="Best-selling products" subtitle="Units sold" padded>
            <RankedBars rows={view.topProducts} format={(v) => `${int(v)} units`} />
          </ChartCard>
          <ChartCard
            title={vendorView === 'supply' ? 'Top suppliers' : 'Top vendors by sales'}
            subtitle={vendorView === 'supply' ? 'Units listed in the period' : 'Gross sales in the period'}
            actions={<Seg label="Vendor ranking" value={vendorView} onChange={setVendorView} options={[{ value: 'supply', label: 'Supply' }, { value: 'sales', label: 'Sales' }]} />}
            padded
          >
            {vendorView === 'supply'
              ? <RankedBars rows={view.supply} format={(v) => `${int(v)} units`} sub={(r) => `${r.count} batches`} />
              : <RankedBars rows={view.vendorSales} format={(v) => rm(v)} />}
          </ChartCard>
          <ChartCard title="Markets by sales" subtitle="Gross sales handled at pickup" padded>
            <RankedBars rows={view.topMarkets} format={(v) => rm(v)} />
          </ChartCard>
        </div>

        <div className="grid grid-3">
          <ChartCard title="Sell-through by category" subtitle="Share of listed units that sold (finished batches)" padded>
            <MeterList rows={view.sellThrough} />
          </ChartCard>
          <ChartCard
            title="When items sell"
            subtitle="Units sold at each discount tier"
            padded
            table={{ columns: [{ key: 'label', label: 'Tier' }, { key: 'units', label: 'Units', format: int }, { key: 'share', label: 'Share', format: (v) => pct(v) }], rows: view.mix.map((m) => ({ ...m, label: TIER_LABEL[m.tier] })) }}
          >
            <SegmentedBar label="Units by discount tier" colors={TIER_COLORS} parts={tierParts(view.mix)} />
            <p className="card-sub" style={{ marginTop: '0.75rem' }}>
              Deeper tiers mean items sold closer to expiry. The time-decay discount sets the tier automatically.
            </p>
          </ChartCard>
          <ChartCard
            title="Orders by hour"
            subtitle="Malaysia time"
            table={{ columns: [{ key: 'label', label: 'Hour' }, { key: 'value', label: 'Orders', format: int }], rows: view.hours }}
          >
            <ColumnChart data={view.hours} name="Orders" format={int} height={190} />
          </ChartCard>
        </div>

        <div className="grid grid-2">
          <section className="card">
            <div className="chart-head"><div><h3 className="card-title">Platform</h3><p className="card-sub">Accounts and live listings</p></div></div>
            <div className="kpi-row">
              <StatTile format={compact} label="Customers" value={roles.customer || 0} />
              <StatTile format={compact} label="Vendors" value={roles.vendor || 0} />
              <StatTile format={compact} label="Host markets" value={markets.data.length} />
              <StatTile format={compact} label="Items on sale now" value={view.liveItems} />
            </div>
          </section>

          <section className="card">
            <div className="chart-head">
              <div>
                <h3 className="card-title">Demo data</h3>
                <p className="card-sub">Reseed before every demo or UAT session. Simulated records are labelled “Demo” and are never real results.</p>
              </div>
            </div>
            <div className="card-body" style={{ paddingTop: '0.5rem', display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
              <button className="btn btn-primary btn-sm" disabled={!!busy} onClick={() => run('reseed')}>
                <Icon name="refresh" size={15} /> {busy === 'reseed' ? 'Reseeding…' : 'Reseed (today + 60-day history)'}
              </button>
              <button className="btn btn-secondary btn-sm" disabled={!!busy} onClick={() => run('seed')}>
                <Icon name="database" size={15} /> {busy === 'seed' ? 'Seeding…' : 'First-time seed'}
              </button>
              <button className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => run('backfill')} title="Create ledger lines for orders placed before the sales ledger existed">
                <Icon name="file" size={15} /> {busy === 'backfill' ? 'Working…' : 'Backfill sales ledger'}
              </button>
            </div>
          </section>
        </div>
      </div>
    </DashboardShell>
  );
}
