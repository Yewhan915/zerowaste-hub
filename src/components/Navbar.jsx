import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useCart } from '../contexts/CartContext';
import Logo from './ui/Logo';
import Icon from './ui/Icon';

// Customer site header (vendors, markets and admins use the dashboard sidebar instead).
const LINKS = [
  { to: '/home', label: 'Browse', icon: 'search' },
  { to: '/orders', label: 'My orders', icon: 'bag' },
  { to: '/profile', label: 'Profile', icon: 'user' },
];

export default function Navbar() {
  const { currentUser, userProfile, logout } = useAuth();
  const { cartCount } = useCart();
  const navigate = useNavigate();
  const isCustomer = userProfile?.role === 'customer';
  const initial = userProfile?.name?.trim()?.[0]?.toUpperCase() || 'U';

  async function handleLogout() {
    await logout();
    navigate('/login');
  }

  return (
    <header className="site-nav">
      <div className="container site-nav-inner">
        <Link to="/" className="site-logo" aria-label="ZeroWaste Hub home">
          <Logo size={32} />
        </Link>

        {isCustomer && (
          <nav className="site-links" aria-label="Main">
            {LINKS.map((l) => (
              <NavLink key={l.to} to={l.to} className={({ isActive }) => `site-link${isActive ? ' active' : ''}`}>
                <Icon name={l.icon} size={15} /> <span className="site-link-text">{l.label}</span>
              </NavLink>
            ))}
          </nav>
        )}

        <div className="site-nav-right">
          {isCustomer && (
            <Link to="/cart" className="btn btn-ghost btn-icon cart-btn" aria-label={`Cart, ${cartCount} ${cartCount === 1 ? 'item' : 'items'}`}>
              <Icon name="cart" size={19} />
              {cartCount > 0 && <span className="cart-count">{cartCount}</span>}
            </Link>
          )}
          {currentUser ? (
            <div className="user-chip">
              <span className="dash-avatar" aria-hidden="true">{initial}</span>
              <span className="user-chip-name">{userProfile?.name?.split(' ')[0] || 'Account'}</span>
              <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={handleLogout} title="Sign out" aria-label="Sign out">
                <Icon name="logout" size={15} />
              </button>
            </div>
          ) : (
            <Link to="/login" className="btn btn-primary btn-sm">Sign in</Link>
          )}
        </div>
      </div>
    </header>
  );
}
