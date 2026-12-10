import { useMemo, useState } from 'react';
import { collection } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { useLive } from '../../hooks/useLive';
import DashboardShell from '../../components/DashboardShell';
import { StatTile } from '../../components/ui/Kpi';
import { EmptyState, Skeleton, DemoBadge } from '../../components/ui/Bits';
import Icon from '../../components/ui/Icon';
import { int, fullDate } from '../../components/ui/format';
import { userDirectory } from '../../utils/directory';

// Every account on ZeroWaste Hub: who joined, as what, and what they have done since.
// Roles are chosen at sign-up and firestore.rules lets nobody change them from the app,
// so this page only reads.
const ROLE_INFO = {
  customer: { label: 'Customer', plural: 'Customers', icon: 'bag' },
  vendor: { label: 'Vendor', plural: 'Vendors', icon: 'store' },
  host_market: { label: 'Host Market', plural: 'Host Markets', icon: 'pin' },
  admin: { label: 'Admin', plural: 'Admins', icon: 'grid' },
};
const TABS = [{ key: 'all', label: 'All' }, ...Object.entries(ROLE_INFO).map(([key, r]) => ({ key, label: r.plural }))];
const PAGE = 25;

export default function ManageUsers() {
  const users = useLive(() => collection(db, 'users'), []);
  const orders = useLive(() => collection(db, 'orders'), []);
  const sales = useLive(() => collection(db, 'sales'), []);
  const [role, setRole] = useState('all');
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(PAGE);

  const { rows, summary } = useMemo(
    () => userDirectory({ users: users.data, orders: orders.data, sales: sales.data, now: new Date() }),
    [users.data, orders.data, sales.data],
  );
  const counts = { all: summary.total, ...summary.byRole };
  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const visible = rows
    .filter((u) => role === 'all' || u.role === role)
    .filter((u) => words.every((w) => `${u.name} ${u.email || ''}`.toLowerCase().includes(w)));
  const hasDemo = orders.data.some((o) => o.seed) || sales.data.some((s) => s.seed);

  function pickRole(key) { setRole(key); setLimit(PAGE); }

  return (
    <DashboardShell
      role="admin"
      title="Users"
      subtitle="Every account on ZeroWaste Hub, newest first, with what each one has done so far. Roles are chosen at sign-up."
      actions={<DemoBadge show={hasDemo} />}
    >
      <div className="stack">
        <section className="card" aria-label="Accounts summary">
          <div className="kpi-row">
            <StatTile label="Accounts" value={summary.total} format={int}
              note={summary.newThisWeek ? `${int(summary.newThisWeek)} joined in the last 7 days` : 'Nobody new in the last 7 days'} />
            <StatTile label="Customers" value={summary.byRole.customer} format={int}
              note={`${int(summary.activeCustomers)} ordered in the last 30 days`} />
            <StatTile label="Vendors" value={summary.byRole.vendor} format={int} note="Send near-expiry stock" />
            <StatTile label="Host Markets" value={summary.byRole.host_market} format={int} note="Pickup points that sell it" />
          </div>
        </section>

        <section className="card" aria-label="Accounts">
          <div className="chart-head" style={{ flexWrap: 'wrap', alignItems: 'center' }}>
            <div className="tabs" role="tablist" aria-label="Account type" style={{ marginBottom: 0, borderBottom: 0, flex: '1 1 auto' }}>
              {TABS.map((t) => (
                <button key={t.key} type="button" role="tab" className="tab" aria-selected={role === t.key} onClick={() => pickRole(t.key)}>
                  {t.label} <span className="count">{int(counts[t.key] || 0)}</span>
                </button>
              ))}
            </div>
            <div className="input-wrap" style={{ flex: '0 1 240px' }}>
              <Icon name="search" size={15} />
              <input className="form-control" type="search" placeholder="Search name or email" aria-label="Search accounts"
                value={search} onChange={(e) => { setSearch(e.target.value); setLimit(PAGE); }} />
            </div>
          </div>

          {users.error ? (
            <div className="card-body"><div className="alert alert-error" role="alert"><Icon name="alert" size={16} /> Could not load accounts: {users.error.message}</div></div>
          ) : users.loading ? (
            <div className="card-body"><Skeleton height={280} /></div>
          ) : rows.length === 0 ? (
            <EmptyState icon="users" title="No accounts yet">People appear here as soon as they sign up.</EmptyState>
          ) : visible.length === 0 ? (
            <EmptyState icon="search" title="No matching accounts">Try another name, email or account type.</EmptyState>
          ) : (
            <>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th scope="col">Account</th>
                      <th scope="col">Type</th>
                      <th scope="col" className="num">Activity</th>
                      <th scope="col">Last active</th>
                      <th scope="col">Joined</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.slice(0, limit).map((u) => {
                      const info = ROLE_INFO[u.role] || { label: u.role || 'Unknown', icon: 'user' };
                      return (
                        <tr key={u.id}>
                          <td>
                            <div className="who">
                              <span className="avatar" aria-hidden="true">{u.name.trim()[0]?.toUpperCase() || '?'}</span>
                              <div style={{ minWidth: 0 }}>
                                <strong>{u.name}</strong>
                                {u.isNew && <span className="pill pill-info" style={{ marginLeft: '0.4rem' }}>New</span>}
                                <div className="cell-sub">{u.email || 'No email'}</div>
                              </div>
                            </div>
                          </td>
                          <td><span className="pill pill-neutral"><Icon name={info.icon} size={12} /> {info.label}</span></td>
                          <td className="num">
                            {u.activity ? (
                              <><strong>{int(u.activity.count)}</strong><div className="cell-sub">{u.activity.label}</div></>
                            ) : <span className="faint">—</span>}
                          </td>
                          <td className="nowrap">{u.activity?.lastAt ? fullDate(u.activity.lastAt) : <span className="faint">—</span>}</td>
                          <td className="nowrap">{u.joinedAt ? fullDate(u.joinedAt) : <span className="faint">Not recorded</span>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="table-foot">
                <span>Showing {int(Math.min(limit, visible.length))} of {int(visible.length)}</span>
                {visible.length > limit && (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setLimit((n) => n + PAGE)}>
                    Show {int(Math.min(PAGE, visible.length - limit))} more
                  </button>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </DashboardShell>
  );
}
