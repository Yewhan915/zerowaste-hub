import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { collection, query, where, doc, updateDoc, deleteDoc } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { useAuth } from '../../contexts/AuthContext';
import { useLive } from '../../hooks/useLive';
import DashboardShell from '../../components/DashboardShell';
import ChartCard from '../../components/ui/ChartCard';
import { StatTile } from '../../components/ui/Kpi';
import { MeterList } from '../../components/ui/Lists';
import { StockBar, ExpiryBadge, DiscountBadge, StatePill, EmptyState, Skeleton, DemoBadge } from '../../components/ui/Bits';
import { useToast } from '../../components/ui/Toast';
import Icon from '../../components/ui/Icon';
import { rm, int, shortDate } from '../../components/ui/format';
import { stockRows, sellThrough } from '../../utils/analytics';

// Host Market inventory: every batch on its shelves, what is left, the expiry and today's
// time-decay price. Simulated history batches (demo data) are left out of the list but still
// count towards sell-through.
const TABS = [
  { key: 'live', label: 'On sale', match: (r) => r.state === 'on_sale' || r.state === 'expiring' },
  { key: 'expiring', label: 'Ends by tomorrow', match: (r) => r.state === 'expiring' },
  { key: 'sold_out', label: 'Sold out', match: (r) => r.state === 'sold_out' },
  { key: 'expired', label: 'Expired', match: (r) => r.state === 'expired' },
  { key: 'all', label: 'All', match: () => true },
];

export default function ManageInventory() {
  const { userProfile } = useAuth();
  const uid = userProfile?.id;
  const toast = useToast();
  const inv = useLive(() => (uid ? query(collection(db, 'inventory'), where('hostMarketId', '==', uid)) : null), [uid]);
  const pending = useLive(() => (uid ? query(collection(db, 'submissions'), where('hostMarketId', '==', uid), where('status', '==', 'pending')) : null), [uid]);
  const [tab, setTab] = useState('live');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState(null);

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
      categories: sellThrough(inv.data, (b) => b.category, now).sort((a, b) => b.rate - a.rate),
      vendors: sellThrough(inv.data, (b) => b.vendorName || 'Vendor', now).sort((a, b) => b.rate - a.rate),
      hasDemo: inv.data.some((b) => b.seed),
    };
  }, [inv.data]);

  const term = search.trim().toLowerCase();
  const visible = view.rows
    .filter(TABS.find((t) => t.key === tab).match)
    .filter((r) => !term || `${r.name} ${r.category} ${r.vendorName || ''}`.toLowerCase().includes(term));

  async function setOnSale(row, onSale) {
    setBusyId(row.id);
    try {
      await updateDoc(doc(db, 'inventory', row.id), { status: onSale ? 'available' : 'sold_out' });
      toast.show({ tone: 'good', title: onSale ? `${row.name} is back on sale` : `${row.name} taken off sale`, message: onSale ? undefined : 'Customers can no longer order it.' });
    } catch (err) {
      toast.show({ tone: 'bad', title: 'Could not update the item', message: err.message });
    } finally {
      setBusyId(null);
    }
  }

  async function remove(row) {
    if (!window.confirm(`Remove ${row.name} (${row.remaining} left) from your inventory? This cannot be undone.`)) return;
    setBusyId(row.id);
    try {
      await deleteDoc(doc(db, 'inventory', row.id));
      toast.show({ tone: 'good', title: `${row.name} removed` });
    } catch (err) {
      toast.show({ tone: 'bad', title: 'Could not remove the item', message: err.message });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <DashboardShell
      role="host_market"
      title="Inventory"
      subtitle="Everything on sale at your market. Prices drop automatically as expiry nears."
      actions={(
        <>
          <DemoBadge show={view.hasDemo} />
          <Link to="/host-market/submissions" className="btn btn-primary btn-sm">
            <Icon name="inbox" size={15} /> Review submissions{pending.data.length ? ` (${pending.data.length})` : ''}
          </Link>
        </>
      )}
    >
      <div className="stack">
        <section className="card" aria-label="Inventory summary">
          <div className="kpi-row">
            <StatTile label="Units on sale now" value={view.onSale} format={int} note={`${view.counts.live} batches`} />
            <StatTile label="Ending by tomorrow" value={view.expiringUnits} format={int}
              note={view.expiringUnits ? 'Now 70% off; display them near the counter' : 'Nothing about to expire'} tone={view.expiringUnits ? 'bad' : undefined} />
            <StatTile label="Value on the shelf" value={view.value} format={(x) => rm(x)} note="At today’s prices" />
            <StatTile label="Units sold from these batches" value={view.sold} format={int} note="Since each batch was approved" />
          </div>
        </section>

        <section className="card" aria-label="Inventory list">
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
              <input className="form-control" type="search" placeholder="Item, category or vendor" aria-label="Search inventory" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
          </div>
          {inv.loading ? (
            <div className="card-body"><Skeleton height={220} /></div>
          ) : view.rows.length === 0 ? (
            <EmptyState icon="box" title="Your shelves are empty" action={<Link to="/host-market/submissions" className="btn btn-primary btn-sm">Review submissions</Link>}>
              Approve vendor submissions to put items on sale here.
            </EmptyState>
          ) : visible.length === 0 ? (
            <EmptyState icon="search" title="Nothing here">No items match this filter.</EmptyState>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Item</th>
                    <th scope="col">Stock left</th>
                    <th scope="col">Expiry</th>
                    <th scope="col" className="num">Today’s price</th>
                    <th scope="col">Status</th>
                    <th scope="col"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((r) => {
                    const ended = r.state === 'expired' || r.state === 'sold_out';
                    const canRelist = r.state === 'sold_out' && r.remaining > 0 && (r.daysLeft === null || r.daysLeft >= 0);
                    return (
                      <tr key={r.id}>
                        <td><strong>{r.name}</strong><div className="cell-sub">{r.category} · {r.vendorName || 'Vendor'}</div></td>
                        <td style={{ minWidth: 160 }}><StockBar remaining={r.remaining} initial={r.initial} /></td>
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
                        <td>
                          <div className="row" style={{ gap: '0.35rem', justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                            {!ended && (
                              <button type="button" className="btn btn-secondary btn-sm" disabled={busyId === r.id} onClick={() => setOnSale(r, false)}>Take off sale</button>
                            )}
                            {canRelist && (
                              <button type="button" className="btn btn-secondary btn-sm" disabled={busyId === r.id} onClick={() => setOnSale(r, true)}>Put back on sale</button>
                            )}
                            <button type="button" className="btn btn-ghost btn-icon btn-sm" disabled={busyId === r.id} onClick={() => remove(r)}
                              title={`Remove ${r.name}`} aria-label={`Remove ${r.name}`}>
                              <Icon name="x" size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <div className="grid grid-2">
          <ChartCard title="Sell-through by category" subtitle="Share of listed units that sold, over finished batches at your market" padded
            table={{ columns: [{ key: 'label', label: 'Category' }, { key: 'supplied', label: 'Listed', format: int }, { key: 'sold', label: 'Sold', format: int }, { key: 'unsold', label: 'Unsold', format: int }], rows: view.categories }}>
            <MeterList rows={view.categories} />
          </ChartCard>
          <ChartCard title="Sell-through by vendor" subtitle="Whose items sell before they expire" padded
            table={{ columns: [{ key: 'label', label: 'Vendor' }, { key: 'supplied', label: 'Listed', format: int }, { key: 'sold', label: 'Sold', format: int }, { key: 'unsold', label: 'Unsold', format: int }], rows: view.vendors }}>
            <MeterList rows={view.vendors} />
          </ChartCard>
        </div>
      </div>
    </DashboardShell>
  );
}
