import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { collection } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { useLive, usePlatformSettings } from '../../hooks/useLive';
import DashboardShell from '../../components/DashboardShell';
import ChartCard from '../../components/ui/ChartCard';
import { StackedColumnChart } from '../../components/ui/charts';
import { StatTile } from '../../components/ui/Kpi';
import { RankedBars } from '../../components/ui/Lists';
import { DemoBadge, EmptyState, Skeleton } from '../../components/ui/Bits';
import { useToast } from '../../components/ui/Toast';
import Icon from '../../components/ui/Icon';
import { rm, int, compact, rateText } from '../../components/ui/format';
import { rankBy } from '../../utils/analytics';
import {
  monthKey, monthLabel, reportMonths, monthLines, vendorPayouts, monthlyTotals, payoutsCsv,
} from '../../utils/payouts';

// Monthly statement for the commission model: what customers paid, what the platform earned,
// and what each vendor is owed. Vendors are paid for collected orders only (see utils/payouts).
const SPLIT = [
  { key: 'net', name: 'Vendor net', color: '#1F7A4F' },
  { key: 'commission', name: 'Platform commission', color: '#F47230' },
];

const COLUMNS = [
  { key: 'orders', label: 'Orders', format: int },
  { key: 'units', label: 'Units', format: int },
  { key: 'gross', label: 'Gross', title: 'Gross sales: what customers paid', format: rm },
  { key: 'commission', label: 'Commission', format: rm },
  { key: 'rate', label: 'Rate', title: 'Effective commission rate', format: rateText },
  { key: 'net', label: 'Net to vendor', format: rm },
  { key: 'payable', label: 'Payable now', title: 'Net amount of collected orders', format: rm },
  { key: 'awaiting', label: 'Awaiting', title: 'Net amount of orders not picked up yet', format: rm },
];
const axisRm = (v) => `RM ${compact(v)}`;
const money = (v) => rm(v); // payouts are shown to the sen, never rounded

function downloadText(filename, text) {
  // The byte-order mark makes Excel open the UTF-8 file with the right characters.
  const url = URL.createObjectURL(new Blob(['﻿', text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export default function Reports() {
  const toast = useToast();
  const sales = useLive(() => collection(db, 'sales'), []);
  const markets = useLive(() => collection(db, 'hostMarkets'), []);
  const { rate } = usePlatformSettings();
  const [month, setMonth] = useState(() => monthKey(new Date()));

  const view = useMemo(() => {
    const lines = monthLines(sales.data, month);
    const marketNames = Object.fromEntries(markets.data.map((m) => [m.id, m.name]));
    return {
      months: reportMonths(sales.data),
      report: vendorPayouts(sales.data, month),
      trend: monthlyTotals(sales.data, { max: 12 }),
      byMarket: rankBy(lines, (s) => s.hostMarketId, (s) => s.lineTotal || 0, { label: (s) => marketNames[s.hostMarketId] || 'Unknown market' }),
      byCategory: rankBy(lines, (s) => s.category, (s) => s.commissionAmount || 0, { limit: 6 }),
    };
  }, [sales.data, markets.data, month]);

  const { rows, totals } = view.report;
  const isCurrent = month === monthKey(new Date());
  const period = `${monthLabel(month)}${isCurrent ? ' · month to date' : ''}`;
  const loading = sales.loading;

  function exportCsv() {
    downloadText(`zerowaste-payouts-${month}${totals.demo ? '-includes-demo-data' : ''}.csv`, payoutsCsv({ month, rows, totals }));
    toast.show({ tone: 'good', title: 'CSV downloaded', message: `${rows.length} ${rows.length === 1 ? 'vendor' : 'vendors'}, ${monthLabel(month)}.` });
  }

  return (
    <DashboardShell
      role="admin"
      title="Reports & payouts"
      subtitle="Monthly sales, platform commission and what each vendor is owed."
      actions={(
        <>
          <DemoBadge show={totals.demo} />
          <label className="sr-only" htmlFor="report-month">Report month</label>
          <select id="report-month" className="form-control month-select" value={month} onChange={(e) => setMonth(e.target.value)}>
            {view.months.map((k) => <option key={k} value={k}>{monthLabel(k)}</option>)}
          </select>
        </>
      )}
    >
      <div className="stack">
        {loading ? <Skeleton height={112} /> : (
          <section className="card" aria-label={`Summary for ${period}`}>
            <div className="kpi-row">
              <StatTile label="Gross sales (GMV)" value={totals.gross} format={money}
                note={`${int(totals.orders)} orders · ${int(totals.units)} items`} />
              <StatTile label="Platform commission" value={totals.commission} format={money}
                note={totals.rate === null ? 'No sales yet' : `Effective rate ${rateText(totals.rate)}`} />
              <StatTile label="Net to vendors" value={totals.net} format={money}
                note={`${totals.vendors} ${totals.vendors === 1 ? 'vendor' : 'vendors'}`} />
              <StatTile label="Payable now" value={totals.payable} format={money} note="Collected orders" />
              <StatTile label="Awaiting collection" value={totals.awaiting} format={money} note="Not picked up yet" />
            </div>
          </section>
        )}

        <div className="grid grid-main">
          <ChartCard
            title="Where each month’s sales went"
            subtitle="Gross sales split into vendor net and platform commission"
            table={{
              columns: [
                { key: 'label', label: 'Month' },
                { key: 'gross', label: 'Gross sales', format: rm },
                { key: 'net', label: 'Vendor net', format: rm },
                { key: 'commission', label: 'Commission', format: rm },
                { key: 'orders', label: 'Orders', format: int },
              ],
              rows: [...view.trend].reverse(),
            }}
          >
            {loading ? <Skeleton height={240} /> : (
              <StackedColumnChart data={view.trend} series={SPLIT} format={rm} axisFormat={axisRm} totalKey="gross" totalName="Gross sales" />
            )}
          </ChartCard>

          <section className="card" aria-label="How payouts work">
            <div className="chart-head">
              <div>
                <h3 className="card-title">How payouts work</h3>
                <p className="card-sub">The commission business model</p>
              </div>
              <Icon name="wallet" size={18} style={{ color: 'var(--brand)' }} />
            </div>
            <ul className="why-list" style={{ margin: 0, padding: '0.25rem 1.35rem 1.25rem' }}>
              <li><Icon name="bag" size={16} /><span>Customers pay at the host market when they <strong>collect</strong> their order.</span></li>
              <li><Icon name="calculator" size={16} /><span>ZeroWaste Hub keeps <strong>{rateText(rate)} commission</strong> on each item sold. Each sale keeps the rate it was sold at. The recommended rate, and the setting to change it, are on the <Link to="/admin/business">Business model</Link> page.</span></li>
              <li><Icon name="checkCircle" size={16} /><span>Vendors are paid the <strong>net amount</strong> of collected orders every month.</span></li>
              <li><Icon name="clock" size={16} /><span>Orders not picked up yet stay <strong>awaiting collection</strong> until the market marks them completed.</span></li>
              {totals.demo && <li><Icon name="database" size={16} /><span>This month includes <strong>simulated demo history</strong>. It is not real income.</span></li>}
            </ul>
          </section>
        </div>

        <section className="card" aria-label={`Vendor payouts for ${period}`}>
          <div className="chart-head">
            <div>
              <h3 className="card-title">Vendor payouts</h3>
              <p className="card-sub">{period}</p>
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={exportCsv} disabled={!rows.length}>
              <Icon name="download" size={15} /> Export CSV
            </button>
          </div>
          {loading ? <div style={{ padding: '0 1.35rem 1.25rem' }}><Skeleton height={160} /></div> : !rows.length ? (
            <EmptyState icon="file" title={`No sales in ${monthLabel(month)}`}>
              Vendor payouts appear here once customers place orders.
            </EmptyState>
          ) : (
            <div className="table-wrap">
              <table className="table payout-table">
                <thead>
                  <tr>
                    <th scope="col">Vendor</th>
                    {COLUMNS.map((c) => <th key={c.key} scope="col" className="num" title={c.title}>{c.label}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.vendorId || r.vendorName}>
                      <th scope="row">{r.vendorName}</th>
                      {COLUMNS.map((c) => <td key={c.key} className="num">{c.format(r[c.key])}</td>)}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td>All vendors</td>
                    {COLUMNS.map((c) => <td key={c.key} className="num">{c.format(totals[c.key])}</td>)}
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </section>

        <div className="grid grid-2">
          <ChartCard title="Sales by host market" subtitle={`Gross sales · ${period}`} padded>
            <RankedBars rows={view.byMarket} format={(v) => rm(v)} empty="No sales this month" />
          </ChartCard>
          <ChartCard title="Commission by category" subtitle={`Platform revenue · ${period}`} padded>
            <RankedBars rows={view.byCategory} format={(v) => rm(v)} empty="No sales this month" />
          </ChartCard>
        </div>
      </div>
    </DashboardShell>
  );
}
