import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import Icon from './ui/Icon';
import { LeafMark, Wordmark } from './ui/Logo';

const NAV = {
  vendor: {
    label: 'Vendor',
    groups: [{ items: [
      { to: '/vendor', icon: 'grid', label: 'Overview', end: true },
      { to: '/vendor/stock', icon: 'box', label: 'My stock' },
      { to: '/vendor/submit', icon: 'plus', label: 'Submit item' },
      { to: '/vendor/submissions', icon: 'list', label: 'Submissions' },
    ] }],
  },
  host_market: {
    label: 'Host Market',
    groups: [{ items: [
      { to: '/host-market', icon: 'grid', label: 'Overview', end: true },
      { to: '/host-market/orders', icon: 'bag', label: 'Orders' },
      { to: '/host-market/inventory', icon: 'box', label: 'Inventory' },
      { to: '/host-market/submissions', icon: 'inbox', label: 'Submissions' },
    ] }],
  },
  admin: {
    label: 'Admin',
    groups: [
      { label: 'Insights', items: [
        { to: '/admin', icon: 'chart', label: 'Analytics', end: true },
        { to: '/admin/business', icon: 'calculator', label: 'Business model' },
        { to: '/admin/reports', icon: 'file', label: 'Reports & payouts' },
      ] },
      { label: 'Manage', items: [
        { to: '/admin/users', icon: 'users', label: 'Users' },
        { to: '/admin/vendors', icon: 'store', label: 'Vendors' },
        { to: '/admin/host-markets', icon: 'map', label: 'Host markets' },
      ] },
    ],
  },
};

export default function Sidebar({ role }) {
  const navigate = useNavigate();
  const { logout, userProfile } = useAuth();
  const nav = NAV[role] || NAV.vendor;
  const initial = userProfile?.name?.trim()?.[0]?.toUpperCase() || 'U';

  async function handleLogout() {
    await logout();
    navigate('/login');
  }

  return (
    <aside className="dash-sidebar">
      <div className="dash-brand">
        <LeafMark height={30} />
        <div className="dash-brand-text">
          <Wordmark cap={13} />
          <div className="dash-brand-role">{nav.label}</div>
        </div>
      </div>

      <nav className="dash-nav" aria-label={`${nav.label} navigation`}>
        {nav.groups.map((g, gi) => (
          <div key={gi} style={{ display: 'contents' }}>
            {g.label && <div className="dash-nav-label">{g.label}</div>}
            {g.items.map((l) => (
              <NavLink key={l.to} to={l.to} end={l.end} className={({ isActive }) => `dash-link${isActive ? ' active' : ''}`}>
                <Icon name={l.icon} size={17} />
                <span>{l.label}</span>
              </NavLink>
            ))}
          </div>
        ))}
      </nav>

      <div className="dash-user">
        <div className="dash-avatar" aria-hidden="true">{initial}</div>
        <div className="dash-user-text" style={{ minWidth: 0, flex: 1 }}>
          <div className="dash-user-name">{userProfile?.name}</div>
          <div className="dash-user-email">{userProfile?.email}</div>
        </div>
        <button type="button" className="btn btn-ghost btn-icon" onClick={handleLogout} title="Sign out" aria-label="Sign out">
          <Icon name="logout" size={17} />
        </button>
      </div>
    </aside>
  );
}
