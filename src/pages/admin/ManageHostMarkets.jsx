import { Fragment, useMemo, useState } from 'react';
import { collection, doc, updateDoc } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { useLive } from '../../hooks/useLive';
import DashboardShell from '../../components/DashboardShell';
import { StatTile } from '../../components/ui/Kpi';
import { EmptyState, Skeleton, DemoBadge } from '../../components/ui/Bits';
import { useToast } from '../../components/ui/Toast';
import Icon from '../../components/ui/Icon';
import { rm, rmCompact, int, fullDate } from '../../components/ui/format';
import { marketDirectory } from '../../utils/directory';

// Host markets: the pickup points. The admin sets each market's pickup address (a market
// cannot approve items or take orders without one), and can suspend a market so vendors
// stop sending it new items. Live stock, open orders and sales show how each one is doing.
const TABS = [
  { key: 'all', label: 'All', match: () => true },
  { key: 'active', label: 'Active', match: (m) => m.status !== 'suspended' },
  { key: 'no_address', label: 'No pickup address', match: (m) => !m.hasAddress },
  { key: 'suspended', label: 'Suspended', match: (m) => m.status === 'suspended' },
];

export default function ManageHostMarkets() {
  const toast = useToast();
  const markets = useLive(() => collection(db, 'hostMarkets'), []);
  const inventory = useLive(() => collection(db, 'inventory'), []);
  const orders = useLive(() => collection(db, 'orders'), []);
  const sales = useLive(() => collection(db, 'sales'), []);
  const [tab, setTab] = useState('all');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null);
  const [address, setAddress] = useState('');
  const [busyId, setBusyId] = useState(null);

  const rows = useMemo(() => marketDirectory({
    markets: markets.data, inventory: inventory.data, orders: orders.data, sales: sales.data, now: new Date(),
  }), [markets.data, inventory.data, orders.data, sales.data]);

  const totals = useMemo(() => ({
    suspended: rows.filter(TABS[3].match).length,
    noAddress: rows.filter(TABS[2].match).length,
    open: rows.reduce((t, r) => t + r.openOrders, 0),
    ready: rows.reduce((t, r) => t + r.readyOrders, 0),
    gmv: rows.reduce((t, r) => t + r.gmv, 0),
    commission: rows.reduce((t, r) => t + r.commission, 0),
  }), [rows]);

  const counts = Object.fromEntries(TABS.map((t) => [t.key, rows.filter(t.match).length]));
  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const visible = rows
    .filter(TABS.find((t) => t.key === tab).match)
    .filter((m) => words.every((w) => `${m.name} ${m.location || ''} ${m.contact || ''}`.toLowerCase().includes(w)));
  const loading = markets.loading || inventory.loading || orders.loading || sales.loading;
  const hasDemo = orders.data.some((o) => o.seed) || sales.data.some((s) => s.seed);

  function startEdit(m) {
    setEditing(m.id);
    setAddress(m.location || '');
  }

  async function saveAddress(e, m) {
    e.preventDefault();
    const location = address.trim();
    if (location.length < 5) {
      toast.show({ tone: 'info', title: 'Add the full address', message: 'Customers use it to find the market, so include the street and town.' });
      return;
    }
    setBusyId(m.id);
    try {
      await updateDoc(doc(db, 'hostMarkets', m.id), { location });
      setEditing(null);
      toast.show({ tone: 'good', title: `Pickup address saved for ${m.name}`, message: 'New orders use it from now on.' });
    } catch (err) {
      toast.show({ tone: 'bad', title: 'Could not save the address', message: err.message });
    } finally {
      setBusyId(null);
    }
  }

  async function toggle(m) {
    const suspend = m.status !== 'suspended';
    if (suspend && !window.confirm(`Suspend ${m.name}?\n\nVendors will not be able to send it new items. Items already on sale and open orders are not affected.`)) return;
    setBusyId(m.id);
    try {
      await updateDoc(doc(db, 'hostMarkets', m.id), { status: suspend ? 'suspended' : 'active' });
      toast.show(suspend
        ? { tone: 'good', title: `${m.name} suspended`, message: 'Vendors no longer see it when they submit items.' }
        : { tone: 'good', title: `${m.name} reactivated`, message: 'Vendors can send it items again.' });
    } catch (err) {
      toast.show({ tone: 'bad', title: 'Could not change the status', message: err.message });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <DashboardShell
      role="admin"
      title="Host markets"
      subtitle="The pickup points. Set each market’s pickup address and see its stock, open orders and sales."
      actions={<DemoBadge show={hasDemo} />}
    >
      <div className="stack">
        <section className="card" aria-label="Host market summary">
          <div className="kpi-row">
            <StatTile label="Host markets" value={rows.length} format={int}
              note={totals.suspended ? `${int(totals.suspended)} suspended` : 'All active'} tone={totals.suspended ? 'bad' : undefined} />
            <StatTile label="Missing pickup address" value={totals.noAddress} format={int}
              note={totals.noAddress ? 'Cannot approve items or take orders yet' : 'Every market has one'} tone={totals.noAddress ? 'bad' : 'good'} />
            <StatTile label="Open orders" value={totals.open} format={int}
              note={`${int(totals.ready)} ready for pickup`} />
            <StatTile label="Market sales" value={totals.gmv} format={rmCompact}
              note={`${rm(totals.commission)} commission`} />
          </div>
        </section>

        <section className="card" aria-label="Host markets">
          <div className="chart-head" style={{ flexWrap: 'wrap', alignItems: 'center' }}>
            <div className="tabs" role="tablist" aria-label="Market status" style={{ marginBottom: 0, borderBottom: 0, flex: '1 1 auto' }}>
              {TABS.map((t) => (
                <button key={t.key} type="button" role="tab" className="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}>
                  {t.label} <span className="count">{int(counts[t.key])}</span>
                </button>
              ))}
            </div>
            <div className="input-wrap" style={{ flex: '0 1 240px' }}>
              <Icon name="search" size={15} />
              <input className="form-control" type="search" placeholder="Search name or address" aria-label="Search host markets"
                value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
          </div>

          {markets.error ? (
            <div className="card-body"><div className="alert alert-error" role="alert"><Icon name="alert" size={16} /> Could not load host markets: {markets.error.message}</div></div>
          ) : loading && rows.length === 0 ? (
            <div className="card-body"><Skeleton height={220} /></div>
          ) : rows.length === 0 ? (
            <EmptyState icon="map" title="No host markets yet">Markets appear here when they sign up as a Host Market.</EmptyState>
          ) : visible.length === 0 ? (
            <EmptyState icon="search" title="No matching markets">Try another name or filter.</EmptyState>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Market</th>
                    <th scope="col">Pickup address</th>
                    <th scope="col" className="num">On sale</th>
                    <th scope="col" className="num">Open orders</th>
                    <th scope="col" className="num">Sales</th>
                    <th scope="col">Last order</th>
                    <th scope="col">Status</th>
                    <th scope="col"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((m) => {
                    const suspended = m.status === 'suspended';
                    const isEditing = editing === m.id;
                    return (
                      <Fragment key={m.id}>
                        <tr className={isEditing ? 'row-editing' : undefined}>
                          <td><strong>{m.name}</strong><div className="cell-sub">{m.contact || 'No contact'}</div></td>
                          <td style={{ maxWidth: 260 }}>
                            {m.hasAddress ? m.location : <span className="pill pill-warn"><Icon name="alert" size={12} /> Missing</span>}
                          </td>
                          <td className="num"><strong>{int(m.liveItems)}</strong><div className="cell-sub">{int(m.liveUnits)} units</div></td>
                          <td className="num"><strong>{int(m.openOrders)}</strong><div className="cell-sub">{int(m.readyOrders)} ready</div></td>
                          <td className="num"><strong>{rm(m.gmv)}</strong><div className="cell-sub">{rm(m.commission)} commission</div></td>
                          <td className="nowrap">{m.lastOrderAt ? fullDate(m.lastOrderAt) : <span className="faint">No orders yet</span>}</td>
                          <td><span className={`pill ${suspended ? 'pill-bad' : 'pill-good'}`}>{suspended ? 'Suspended' : 'Active'}</span></td>
                          <td>
                            <div className="row" style={{ justifyContent: 'flex-end', gap: '0.4rem', flexWrap: 'nowrap' }}>
                              <button type="button" className="btn btn-ghost btn-sm" onClick={() => (isEditing ? setEditing(null) : startEdit(m))}
                                aria-expanded={isEditing} disabled={busyId === m.id}>
                                <Icon name="pin" size={14} /> {m.hasAddress ? 'Edit address' : 'Add address'}
                              </button>
                              <button type="button" className={`btn btn-sm ${suspended ? 'btn-secondary' : 'btn-danger-ghost'}`}
                                disabled={busyId === m.id} onClick={() => toggle(m)}>
                                {suspended ? 'Reactivate' : 'Suspend'}
                              </button>
                            </div>
                          </td>
                        </tr>
                        {isEditing && (
                          <tr className="row-edit">
                            <td colSpan={8}>
                              <form className="row-edit-form" onSubmit={(e) => saveAddress(e, m)}>
                                <label className="label" htmlFor={`address-${m.id}`}>Pickup address for {m.name}</label>
                                <div className="row-edit-fields">
                                  <input id={`address-${m.id}`} className="form-control" value={address} maxLength={250} autoFocus
                                    placeholder="e.g. Lot 12, Jalan Market, 96000 Sibu, Sarawak" onChange={(e) => setAddress(e.target.value)} disabled={busyId === m.id} />
                                  <button type="submit" className="btn btn-primary btn-sm" disabled={busyId === m.id}>{busyId === m.id ? 'Saving…' : 'Save address'}</button>
                                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(null)} disabled={busyId === m.id}>Cancel</button>
                                </div>
                                <p className="cell-sub" style={{ marginTop: '0.45rem' }}>
                                  Customers see it at checkout and on their orders. Orders already placed keep the address they were placed with.
                                </p>
                              </form>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </DashboardShell>
  );
}
