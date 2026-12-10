import { Link } from 'react-router-dom';
import { useCart } from '../contexts/CartContext';
import { useToast } from './ui/Toast';
import { DiscountBadge, ExpiryBadge } from './ui/Bits';
import Icon from './ui/Icon';
import ProductImage from './ui/ProductImage';
import { rm } from './ui/format';

// Deal card (warm market style): photo with the discount and time left, then name, where to
// collect it, how many are left, today's price against the full price, and a quick-add button.
export default function ProductCard({ product: p, marketName, index = 0 }) {
  const { addToCart, cartItems } = useCart();
  const toast = useToast();
  const inCart = cartItems.find((i) => i.id === p.id);
  const soldOut = !(p.quantity > 0);
  const atMax = inCart && inCart.qty >= p.quantity;
  const initial = typeof p.initialQuantity === 'number' && p.initialQuantity >= p.quantity ? p.initialQuantity : p.quantity;
  const share = initial > 0 ? p.quantity / initial : 0;
  const saving = (p.approvedPrice || 0) - (p.discountedPrice || 0);

  function add() {
    if (soldOut || atMax) return;
    let result = addToCart(p);
    if (result === 'conflict') {
      if (!window.confirm(`Your cart has items from another Host Market. Orders are collected from one market at a time.\n\nEmpty the cart and add "${p.name}"?`)) return;
      result = addToCart(p, 1, { replace: true });
    }
    toast.show({ tone: 'good', title: `${p.name} added`, message: inCart ? `${inCart.qty + 1} in your cart.` : 'Find it in your cart when you are ready.', duration: 2500 });
  }

  return (
    <article className="product-card animate-fade-up" style={{ animationDelay: `${Math.min(index, 8) * 40}ms` }}>
      <Link to={`/product/${p.id}`} className="product-media" tabIndex={-1} aria-hidden="true">
        <ProductImage src={p.imageUrl} loading="lazy" label={p.category} />
        <span className="product-badges">
          <DiscountBadge percent={p.discountPercentage} />
          <ExpiryBadge daysLeft={p.daysLeft} />
        </span>
        {soldOut && <span className="product-soldout">Sold out</span>}
      </Link>
      <div className="product-body">
        <div className="product-cat">{p.category}</div>
        <Link to={`/product/${p.id}`} className="product-name">{p.name}</Link>
        <div className="product-meta"><Icon name="store" size={13} /> {marketName || p.vendorName || 'Host Market'}</div>
        <div className="stock-line" title={`${p.quantity} of ${initial} left`}>
          <span className={`stockbar${share <= 0.25 ? ' low' : ''}`}><span style={{ width: `${Math.max(0, Math.min(1, share)) * 100}%` }} /></span>
          <span>{p.quantity} left</span>
        </div>
        <div className="product-foot">
          <div>
            <span className="price-now">{rm(p.discountedPrice)}</span>
            {p.discountPercentage > 0 && <span className="price-was">{rm(p.approvedPrice)}</span>}
            {saving > 0.005 && <div className="price-save">You save {rm(saving)}</div>}
          </div>
          <button type="button" className={`add-btn${inCart ? ' in-cart' : ''}`} onClick={add} disabled={soldOut || atMax}
            aria-label={soldOut ? `${p.name} is sold out` : atMax ? `All ${p.quantity} ${p.name} are in your cart` : `Add ${p.name} to cart`}
            title={inCart ? `${inCart.qty} in cart` : 'Add to cart'}>
            <Icon name={inCart && atMax ? 'check' : 'plus'} size={18} strokeWidth={2.5} />
            {inCart && !atMax && <span className="add-btn-count">{inCart.qty}</span>}
          </button>
        </div>
      </div>
    </article>
  );
}
