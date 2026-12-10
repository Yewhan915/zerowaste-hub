import { Link, useNavigate } from 'react-router-dom';
import Navbar from '../../components/Navbar';
import SiteFooter from '../../components/SiteFooter';
import CheckoutSteps from '../../components/CheckoutSteps';
import { useCart } from '../../contexts/CartContext';
import { useMarketNames } from '../../hooks/useLive';
import { useToast } from '../../components/ui/Toast';
import { EmptyState, ExpiryBadge, DiscountBadge } from '../../components/ui/Bits';
import ProductImage from '../../components/ui/ProductImage';
import Icon from '../../components/ui/Icon';
import { rm, int } from '../../components/ui/format';

// Cart: what is reserved from one Host Market, at today's prices (the cart re-prices every item
// from its expiry date on each render), with what the customer saves and pays at pickup.
export default function Cart() {
  const { cartItems, removeFromCart, updateQty, cartTotal, cartCount } = useCart();
  const markets = useMarketNames();
  const toast = useToast();
  const navigate = useNavigate();

  if (cartItems.length === 0) {
    return (
      <>
        <Navbar />
        <main className="container shop-page">
          <CheckoutSteps current={0} />
          <div className="card">
            <EmptyState icon="cart" title="Your cart is empty" action={<Link to="/home" className="btn btn-primary">Browse deals</Link>}>
              Near-expiry food from local shops, up to 70% off. Add something to rescue.
            </EmptyState>
          </div>
        </main>
        <SiteFooter />
      </>
    );
  }

  const market = markets[cartItems[0].hostMarketId] || 'your Host Market';
  const fullPrice = cartItems.reduce((t, i) => t + (i.approvedPrice || 0) * i.qty, 0);
  const savings = fullPrice - cartTotal;
  const expired = cartItems.filter((i) => i.expired);

  function remove(item) {
    removeFromCart(item.id);
    toast.show({ tone: 'info', title: `${item.name} removed`, duration: 2500 });
  }

  return (
    <>
      <Navbar />
      <main className="container shop-page animate-fade-up">
        <CheckoutSteps current={0} />
        <h1 className="shop-title">Your cart</h1>
        <p className="shop-sub">{int(cartCount)} {cartCount === 1 ? 'item' : 'items'} from <strong>{market}</strong>. You collect and pay at the market.</p>

        <div className="checkout-layout">
          <section className="card" aria-label="Items in your cart">
            <ul className="cart-lines">
              {cartItems.map((item) => {
                const max = item.quantity || item.qty;
                return (
                  <li key={item.id} className="cart-line">
                    <Link to={`/product/${item.id}`} className="cart-thumb" tabIndex={-1} aria-hidden="true">
                      <ProductImage src={item.imageUrl} iconSize={22} />
                    </Link>
                    <div style={{ minWidth: 0 }}>
                      <Link to={`/product/${item.id}`} className="cart-line-name">{item.name}</Link>
                      <div className="cart-line-meta">
                        {item.expired ? <span className="pill pill-bad">Past its date</span> : <ExpiryBadge daysLeft={item.daysLeft} />}
                        <DiscountBadge percent={item.discountPercentage} />
                      </div>
                      <div className="cart-line-price">
                        {rm(item.discountedPrice)} each{item.discountPercentage > 0 && <s>{rm(item.approvedPrice)}</s>}
                      </div>
                      <button type="button" className="cart-remove" onClick={() => remove(item)}>Remove</button>
                    </div>
                    <div className="qty qty-sm" role="group" aria-label={`Quantity of ${item.name}`}>
                      <button type="button" onClick={() => updateQty(item.id, item.qty - 1)} aria-label={item.qty === 1 ? `Remove ${item.name}` : 'One fewer'}>
                        <Icon name={item.qty === 1 ? 'x' : 'minus'} size={14} />
                      </button>
                      <output aria-live="polite">{item.qty}</output>
                      <button type="button" onClick={() => updateQty(item.id, Math.min(max, item.qty + 1))} disabled={item.qty >= max} aria-label="One more">
                        <Icon name="plus" size={14} />
                      </button>
                    </div>
                    <div className="cart-line-total">
                      {rm(item.discountedPrice * item.qty)}
                      {item.discountPercentage > 0 && <div className="cell-sub">Save {rm((item.approvedPrice - item.discountedPrice) * item.qty)}</div>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          <aside className="checkout-confirm">
            <section className="card summary-card" aria-label="Order summary">
              <h2 className="card-title">Summary</h2>
              <div className="summary-rows" style={{ marginTop: '0.85rem' }}>
                <div className="summary-row"><span>Full price</span><strong>{rm(fullPrice)}</strong></div>
                {savings > 0.005 && <div className="summary-row saving"><span>Near-expiry discount</span><strong>−{rm(savings)}</strong></div>}
              </div>
              <div className="summary-total"><span>To pay at pickup</span><strong>{rm(cartTotal)}</strong></div>
              <div className="pay-note"><Icon name="wallet" size={16} /><span>Nothing is charged online. You pay at the {market} counter when you collect.</span></div>
              {expired.length > 0 && (
                <div className="alert alert-error" style={{ marginTop: '1rem', marginBottom: 0 }}>
                  <Icon name="alert" size={16} /> Remove {expired.length === 1 ? `${expired[0].name}, which is` : `${expired.length} items that are`} past {expired.length === 1 ? 'its' : 'their'} date, to continue.
                </div>
              )}
              <button type="button" className="btn btn-primary btn-lg btn-block" style={{ marginTop: '1rem' }} disabled={expired.length > 0} onClick={() => navigate('/checkout')}>
                Review order <Icon name="arrowRight" size={16} />
              </button>
              <Link to="/home" className="btn btn-ghost btn-block" style={{ marginTop: '0.4rem' }}>Keep browsing</Link>
              <div className="impact-note"><Icon name="leaf" size={15} /> This order rescues {int(cartCount)} {cartCount === 1 ? 'item' : 'items'} from going to waste.</div>
            </section>
          </aside>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
