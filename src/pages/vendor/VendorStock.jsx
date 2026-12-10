import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { collection, query, where } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { useAuth } from '../../contexts/AuthContext';
import { useLive, useMarketNames } from '../../hooks/useLive';
import DashboardShell from '../../components/DashboardShell';
import ChartCard from '../../components/ui/ChartCard';
import { StatTile } from '../../components/ui/Kpi';
import { MeterList } from '../../components/ui/Lists';
import { StockBar, ExpiryBadge, DiscountBadge, StatePill, EmptyState, Skeleton, DemoBadge } from '../../components/ui/Bits';
import Icon from '../../components/ui/Icon';
import { rm, int, shortDate } from '../../components/ui/format';
import { stockRows, sellThrough } from '../../utils/analytics';

// Vendor stock: how much of each approved batch is left at each Host Market, its expiry
// and today's time-decay price. Simulated history batches are excluded from this list.
const TABS = [
  { key: 'live', label: 'On sale', match: (r) => r.state === 'on_sale' || r.state === 'expiring' },
  { key: 'expiring', label: 'Ends by tomorrow', match: (r) => r.state === 'expiring' },
  { key: 'sold_out', label: 'Sold out', match: (r) => r.state === 'sold_out' },
  { key: 'expired', label: 'Expired', match: (r) => r.state === 'expired' },
  { key: 'all', label: 'All', match: () => true },
];

export default function VendorStock() {
  const { userProfile } = useAuth();
  const uid = userProfile?.id;
  const inv = useLive(() => (uid ? query(collection(db, 'inventory'), where('vendorId', '==', uid)) : null), [uid]);
  const markets = useMarketNames();
  const [tab, setTab] = useState('live');
  const [search, setSearch] = useState('');

  const view = useMemo(() => {
    const now = new Date();
    const rows = stockRows(inv.data.filter((b) => !b.history), now)
      .sort((a, b) => (a.daysLeft ?? 999) - (b.daysLeft ?? 999) || a.name.localeCompare(b.name));
    const live = rows.filter(TABS[0].match);
    const expiring = rows.filter(TABS[1].match);
    return {
      rows,
      counts: Object.fromEntries(TABS.map((t) => [t.key, rows.filter(t.match).length])),
      onSale: live.reduce((t, r) => t + r.remaining, 0),
      expiringUnits: expiring.reduce((t, r) => t + r.remaining, 0),
      sold: rows.reduce((t, r) => t + r.sold, 0),
      value: live.reduce((t, r) => t + r.remaining * r.livePrice, 0),
      products: sellThrough(inv.data, (b) => b.name, now).sort((a, b) => b.rate - a.rate).slice(0, 8),
      hasDemo: inv.data.some((b) => b.seed),
    };
  }, [inv.data]);

  const term = search.trim().toLowerCase();
  const visible = view.rows
    .filter(TABS.find((t) => t.key === tab).match)
    .filter((r) => !term || `${r.name} ${r.category} ${markets[r.hostMarketId] || ''}`.toLowerCase().includes(term));

  return (
    <DashboardShell
      role="vendor"
      title="My stock"
      subtitle="What is left of each approved batch, at every Host Market. Prices drop automatically as expiry nears."
      actions={<><DemoBadge show={view.hasDemo} /><Link to="/vendor/submit" className="btn btn-primary btn-sm"><Icon name="plus" size={15} /> Submit item</Link></>}
    >
      <div className="stack">
        <section className="card" aria-label="Stock summary">
          <div className="kpi-row">
            <StatTile label="Units on sale now" value={view.onSale} format={int} note={`${view.counts.live} batches`} />
            <StatTile label="Ending by tomorrow" value={view.expiringUnits} format={int}
              note={view.expiringUnits ? 'Now 70% off; ask the market to display them' : 'Nothing about to expire'} tone={view.expiringUnits ? 'bad' : undefined} />
            <StatTile label="Units sold from these batches" value={view.sold} format={int} note="Since each batch was approved" />
            <StatTile label="Value left at today’s prices" value={view.value} format={(x) => rm(x)} note="Before platform commission" />
          </div>
        </section>

        <div className="grid grid-main">
          <section className="card" aria-label="Stock list">
            <div className="chart-head" style={{ flexWrap: 'wrap', alignItems: 'center' }}>
              <div className="tabs" role="tablist" aria-label="Stock status" style={{ marginBottom: 0, borderBottom: 0, flex: '1 1 auto' }}>
                {TABS.map((t) => (
                  <button key={t.key} type="button" role="tab" className="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}>
                    {t.label} <span className="count">{view.counts[t.key]}</span>
                  </button>
                ))}
              </div>
              <div className="input-wrap" style={{ flex: '0 1 220px' }}>
                <Icon name="search" size={15} />
                <input className="form-control" type="search" placeholder="Search items" aria-label="Search items" value={search} onChange={(e) => setSearch(e.target.value)} />
              </div>
            </div>
            {inv.loading ? (
              <div className="card-body"><Skeleton height={220} /></div>
            ) : view.rows.length === 0 ? (
              <EmptyState icon="box" title="No stock yet" action={<Link to="/vendor/submit" className="btn btn-primary btn-sm">Submit your first item</Link>}>
                Submit near-expiry items to a Host Market. Once approved they appear here with live quantities.
              </EmptyState>
            ) : visible.length === 0 ? (
              <EmptyState icon="search" title="Nothing here">No items match this filter.</EmptyState>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th scope="col">Item</th>
                      <th scope="col">Host market</th>
                      <th scope="col">Stock left</th>
                      <th scope="col">Expiry</th>
                      <th scope="col" className="num">Today’s price</th>
                      <th scope="col">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((r) => {
                      const ended = r.state === 'expired' || r.state === 'sold_out';
                      return (
                        <tr key={r.id}>
                          <td><strong>{r.name}</strong><div className="cell-sub">{r.category}</div></td>
                          <td>{markets[r.hostMarketId] || '—'}</td>
                          <td style={{ minWidth: 170 }}><StockBar remaining={r.remaining} initial={r.initial} /></td>
                          <td><ExpiryBadge daysLeft={r.daysLeft} /><div className="cell-sub">{shortDate(r.expiryDate)}</div></td>
                          <td className="num">
                            {ended ? '—' : (
                              <>
                                <strong>{rm(r.livePrice)}</strong> <DiscountBadge percent={r.discountPercentage} />
                                {r.discountPercentage > 0 && <div className="cell-sub"><s>{rm(r.approvedPrice)}</s></div>}
                              </>
                            )}
                          </td>
                          <td><StatePill state={r.state} /></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <ChartCard title="Sell-through by product" subtitle="Share of each product’s listed units that sold, over finished batches" padded
            table={{ columns: [{ key: 'label', label: 'Product' }, { key: 'supplied', label: 'Listed', format: int }, { key: 'sold', label: 'Sold', format: int }, { key: 'unsold', label: 'Unsold', format: int }], rows: view.products }}>
            <MeterList rows={view.products} />
          </ChartCard>
        </div>
      </div>
    </DashboardShell>
  );
}
