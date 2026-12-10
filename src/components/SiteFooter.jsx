import { Link } from 'react-router-dom';
import Logo from './ui/Logo';

// Footer for the customer pages.
export default function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="container site-footer-inner">
        <div className="site-footer-brand">
          <Logo size={28} />
          <p>Near-expiry food from local shops, reserved online and collected at a Host Market.</p>
        </div>
        <nav className="site-footer-links" aria-label="Footer">
          <Link to="/home">Browse deals</Link>
          <Link to="/orders">My orders</Link>
          <Link to="/profile">Profile</Link>
        </nav>
        <p className="site-footer-note">© 2026 ZeroWaste Hub · Sibu, Sarawak</p>
      </div>
    </footer>
  );
}
