import { useMemo, useState } from 'react';
import { collection, doc, updateDoc } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { useLive } from '../../hooks/useLive';
import DashboardShell from '../../components/DashboardShell';
import { StatTile } from '../../components/ui/Kpi';
import { EmptyState, Skeleton, DemoBadge } from '../../components/ui/Bits';
import { useToast } from '../../components/ui/Toast';
import Icon from '../../components/ui/Icon';
import { rm, rmCompact, int, pct, fullDate } from '../../components/ui/format';
import { vendorDirectory } from '../../utils/directory';

// Vendors with what they supply and sell: who sends the most stock, who sells best, how much
// of it sells before expiry, and how many items are still waiting for a market's review.
// Suspending a vendor stops new submissions (enforced in firestore.rules).
const TABS = [
  { key: 'all', label: 'All', match: () => true },
  { key: 'active', label: 'Active', match: (v) => v.status !== 'suspended' },
  { key: 'suspended', label: 'Suspended', match: (v) => v.status === 'suspended' },
];
const SORTS = {
  gmv: { label: 'Sales', compare: (a, b) => b.gmv - a.gmv },
  supplied: { label: 'Units supplied', compare: (a, b) => b.unitsListed - a.unitsListed },
  sellThrough: { label: 'Sell-through', compare: (a, b) => (b.sellThrough ?? -1) - (a.sellThrough ?? -1) },
  waiting: { label: 'Waiting for review', compare: (a, b) => b.pending - a.pending },
  name: { label: 'Name', compare: (a, b) => a.name.localeCompare(b.name) },
};
const leader = (rows, key) => rows.reduce((best, r) => (r[key] > (best?.[key] ?? 0) ? r : best), null);

export default function ManageVendors() {
  const toast = useToast();
  const vendors = useLive(() => collection(db, 'vendors'), []);
  const submissions = useLive(() => collection(db, 'submissions'), []);
  const inventory = useLive(() => collection(db, 'inventory'), []);
  const sales = useLive(() => collection(db, 'sales'), []);
  const [tab, setTab] = useState('all');
  const [sort, setSort] = useState('gmv');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState(null);

  const rows = useMemo(() => vendorDirectory({
    vendors: vendors.data, submissions: submissions.data, inventory: inventory.data, sales: sales.data, now: new Date(),
  }), [vendors.data, submissions.data, inventory.data, sales.data]);

  const totals = useMemo(() => ({
    suspended: rows.filter(TABS[2].match).length,
    pending: rows.reduce((t, r) => t + r.pending, 0),
    supplied: rows.reduce((t, r) => t + r.unitsListed, 0),
    gmv: rows.reduce((t, r) => t + r.gmv, 0),
    payout: rows.reduce((t, r) => t + r.payout, 0),
    topSupplier: leader(rows, 'unitsListed'),
    topSeller: leader(rows, 'gmv'),
  }), [rows]);

  const counts = Object.fromEntries(TABS.map((t) => [t.key, rows.filter(t.match).length]));
  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const visible = rows
    .filter(TABS.find((t) => t.key === tab).match)
    .filter((v) => words.every((w) => `${v.name} ${v.ownerName || ''} ${v.email || ''} ${v.phone || ''}`.toLowerCase().includes(w)))
    .sort((a, b) => SORTS[sort].compare(a, b) || a.name.localeCompare(b.name));
  const loading = vendors.loading || submissions.loading || inventory.loading || sales.loading;
  const hasDemo = inventory.data.some((b) => b.seed) || sales.data.some((s) => s.seed);

  async function toggle(v) {
    const suspend = v.status !== 'suspended';
    if (suspend && !window.confirm(`Suspend ${v.name}?\n\nThey will not be able to send new items. Items already on sale stay on sale until they sell or expire.`)) return;
    setBusyId(v.id);
    try {
      await updateDoc(doc(db, 'vendors', v.id), { status: suspend ? 'suspended' : 'active' });
      toast.show(suspend
        ? { tone: 'good', title: `${v.name} suspended`, message: 'They cannot send new items until you reactivate them.' }
        : { tone: 'good', title: `${v.name} reactivated`, message: 'They can send items to Host Markets again.' });
    } catch (err) {
      toast.show({ tone: 'bad', title: 'Could not change the status', message: err.message });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <DashboardShell
      role="admin"
      title="Vendors"
      subtitle="Who supplies the most, who sells best, and how much of each vendor’s stock sells before it expires."
      actions={<DemoBadge show={hasDemo} />}
    >
      <div className="stack">
        <section className="card" aria-label="Vendor summary">
          <div className="kpi-row">
            <StatTile label="Vendors" value={rows.length} format={int}
              note={totals.suspended ? `${int(totals.suspended)} suspended` : 'All active'} tone={totals.suspended ? 'bad' : undefined} />
            <StatTile label="Waiting for review" value={totals.pending} format={int}
              note={totals.pending ? 'Items not yet checked by a market' : 'Nothing waiting'} />
            <StatTile label="Units supplied" value={totals.supplied} format={int}
              note={totals.topSupplier ? `Most from ${totals.topSupplier.name}` : 'No stock yet'} />
            <StatTile label="Vendor sales" value={totals.gmv} format={rmCompact}
              note={totals.topSeller ? `Best seller: ${totals.topSeller.name}` : 'No sales yet'} />
          </div>
        </section>

        <section className="card" aria-label="Vendors">
          <div className="chart-head" style={{ flexWrap: 'wrap', alignItems: 'center' }}>
            <div className="tabs" role="tablist" aria-label="Vendor status" style={{ marginBottom: 0, borderBottom: 0, flex: '1 1 auto' }}>
              {TABS.map((t) => (
                <button key={t.key} type="button" role="tab" className="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}>
                  {t.label} <span className="count">{int(counts[t.key])}</span>
                </button>
              ))}
            </div>
            <label className="sort-select">
              <Icon name="list" size={14} />
              <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort vendors">
                {Object.entries(SORTS).map(([key, s]) => <option key={key} value={key}>Sort: {s.label}</option>)}
              </select>
            </label>
            <div className="input-wrap" style={{ flex: '0 1 220px' }}>
              <Icon name="search" size={15} />
              <input className="form-control" type="search" placeholder="Search vendors" aria-label="Search vendors"
                value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
          </div>

          {vendors.error ? (
            <div className="card-body"><div className="alert alert-error" role="alert"><Icon name="alert" size={16} /> Could not load vendors: {vendors.error.message}</div></div>
          ) : loading && rows.length === 0 ? (
            <div className="card-body"><Skeleton height={260} /></div>
          ) : rows.length === 0 ? (
            <EmptyState icon="store" title="No vendors yet">Vendors appear here when they sign up as a vendor.</EmptyState>
          ) : visible.length === 0 ? (
            <EmptyState icon="search" title="No matching vendors">Try another name or status.</EmptyState>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Vendor</th>
                    <th scope="col" className="num">Submissions</th>
                    <th scope="col" className="num">Supplied</th>
                    <th scope="col" className="num">Sold</th>
                    <th scope="col" className="num">Sales</th>
                    <th scope="col">Last sale</th>
                    <th scope="col">Status</th>
                    <th scope="col"><span className="sr-only">Action</span></th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((v) => {
                    const suspended = v.status === 'suspended';
                    const contact = [v.ownerName && v.ownerName !== v.name ? v.ownerName : null, v.phone || v.email].filter(Boolean).join(' · ');
                    return (
                      <tr key={v.id}>
                        <td>
                          <strong>{v.name}</strong>
                          {v.id === totals.topSeller?.id && <span className="pill pill-info" style={{ marginLeft: '0.4rem' }}>Top seller</span>}
                          <div className="cell-sub">{contact || 'No contact details'}</div>
                        </td>
                        <td className="num">
                          <strong>{int(v.submitted)}</strong>
                          <div className="cell-sub">
                            {v.approvalRate === null ? 'None reviewed' : `${pct(v.approvalRate)} approved`}
                            {v.pending ? ` · ${int(v.pending)} waiting` : ''}
                          </div>
                        </td>
                        <td className="num"><strong>{int(v.unitsListed)}</strong><div className="cell-sub">units</div></td>
                        <td className="num">
                          <strong>{int(v.unitsSold)}</strong>
                          {v.sellThrough === null ? <div className="cell-sub">No finished batches</div> : (
                            <>
                              <span className="mini-meter" role="img" aria-label={`${pct(v.sellThrough)} sell-through`}><span style={{ width: `${Math.round(v.sellThrough * 100)}%` }} /></span>
                              <div className="cell-sub">{pct(v.sellThrough)} sell-through</div>
                            </>
                          )}
                        </td>
                        <td className="num"><strong>{rm(v.gmv)}</strong><div className="cell-sub">{rm(v.payout)} to vendor</div></td>
                        <td className="nowrap">{v.lastSaleAt ? fullDate(v.lastSaleAt) : <span className="faint">No sales yet</span>}</td>
                        <td><span className={`pill ${suspended ? 'pill-bad' : 'pill-good'}`}>{suspended ? 'Suspended' : 'Active'}</span></td>
                        <td style={{ textAlign: 'right' }}>
                          <button type="button" className={`btn btn-sm ${suspended ? 'btn-secondary' : 'btn-danger-ghost'}`}
                            disabled={busyId === v.id} onClick={() => toggle(v)}>
                            {busyId === v.id ? 'Saving…' : suspended ? 'Reactivate' : 'Suspend'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {rows.length > 0 && (
            <div className="table-foot">
              <span>Sales are what customers paid; the vendor gets this minus the platform commission ({rm(totals.payout)} in total).</span>
            </div>
          )}
        </section>
      </div>
    </DashboardShell>
  );
}
