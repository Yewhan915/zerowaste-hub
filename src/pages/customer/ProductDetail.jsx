import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../../firebase/config';
import Navbar from '../../components/Navbar';
import SiteFooter from '../../components/SiteFooter';
import ProductCard from '../../components/ProductCard';
import { useCart } from '../../contexts/CartContext';
import { useLive, useMarketNames } from '../../hooks/useLive';
import { useToast } from '../../components/ui/Toast';
import { DiscountBadge, ExpiryBadge, EmptyState, Skeleton, StockBar } from '../../components/ui/Bits';
import ProductImage from '../../components/ui/ProductImage';
import Icon from '../../components/ui/Icon';
import { rm, shortDate } from '../../components/ui/format';
import { calculateDiscount, computeFinalPrice, PRICE_STEPS, priceStepIndex } from '../../utils/pricing';
import { liveListings, relatedListings, nextPriceDrop } from '../../utils/browse';

// Product page: photo, today's price and saving, stock left, the five-step price schedule with
// this item's price at each step (and when it drops next), pickup and payment, and more deals at
// the same market (one cart = one market).
const STEPS = PRICE_STEPS;

function soldOutText(p) {
  if (p.daysLeft === null) return 'This item has no valid expiry date, so it is not on sale.';
  if (p.daysLeft < 0) return 'This item has passed its date and is off sale.';
  if (!(p.quantity > 0)) return 'Sold out. Every unit has been reserved.';
  return 'The market has taken this item off sale.';
}

export default function ProductDetail() {
  const { id } = useParams();
  const { addToCart, cartItems } = useCart();
  const toast = useToast();
  const markets = useMarketNames();
  const inventory = useLive(() => query(collection(db, 'inventory'), where('status', '==', 'available')), []);
  const [state, setState] = useState({ product: null, loading: true, error: null });
  const [qty, setQty] = useState(1);

  useEffect(() => {
    setQty(1);
    window.scrollTo(0, 0);
    setState((s) => ({ ...s, loading: true }));
    return onSnapshot(
      doc(db, 'inventory', id),
      (snap) => {
        if (!snap.exists()) { setState({ product: null, loading: false, error: null }); return; }
        const data = snap.data();
        const { daysLeft, discountPercentage } = calculateDiscount(data.expiryDate);
        setState({
          product: {
            id: snap.id, ...data, daysLeft, discountPercentage,
            originalPrice: data.approvedPrice,
            discountedPrice: computeFinalPrice(data.approvedPrice, discountPercentage),
          },
          loading: false,
          error: null,
        });
      },
      (error) => setState({ product: null, loading: false, error }),
    );
  }, [id]);

  const { product, loading, error } = state;
  const related = useMemo(() => relatedListings(liveListings(inventory.data), product, 4), [inventory.data, product]);

  if (loading) {
    return (
      <>
        <Navbar />
        <main className="container">
          <div className="pd">
            <Skeleton height={460} style={{ borderRadius: 24 }} />
            <div className="stack"><Skeleton height={18} width="30%" /><Skeleton height={44} width="80%" /><Skeleton height={190} /><Skeleton height={120} /></div>
          </div>
        </main>
      </>
    );
  }

  if (!product) {
    return (
      <>
        <Navbar />
        <main className="container" style={{ padding: '3rem 0' }}>
          <EmptyState icon={error ? 'alert' : 'search'} title={error ? 'We could not load this deal' : 'This deal is no longer here'}
            action={<Link to="/home" className="btn btn-primary btn-sm">Browse deals</Link>}>
            {error ? error.message : 'It may have sold out or been taken off sale.'}
          </EmptyState>
        </main>
        <SiteFooter />
      </>
    );
  }

  const market = markets[product.hostMarketId] || 'your Host Market';
  const inCart = cartItems.find((i) => i.id === product.id);
  const soldOut = product.status !== 'available' || !(product.quantity > 0) || product.daysLeft === null || product.daysLeft < 0;
  const room = Math.max(0, (product.quantity || 0) - (inCart?.qty || 0));
  const qtyNow = Math.min(qty, Math.max(1, room));
  const saving = ((product.approvedPrice || 0) - (product.discountedPrice || 0)) * qtyNow;
  const initial = typeof product.initialQuantity === 'number' && product.initialQuantity >= product.quantity ? product.initialQuantity : product.quantity;
  const current = soldOut ? -1 : priceStepIndex(product.daysLeft);
  const drop = nextPriceDrop(product);

  function add() {
    if (soldOut || room === 0) return;
    let result = addToCart(product, qtyNow);
    if (result === 'conflict') {
      if (!window.confirm(`Your cart has items from another Host Market. Orders are collected from one market at a time.\n\nEmpty the cart and add ${qtyNow} × ${product.name}?`)) return;
      result = addToCart(product, qtyNow, { replace: true });
    }
    toast.show({ tone: 'good', title: `${qtyNow} × ${product.name} added`, message: 'Open the cart from the top bar when you are ready to order.', duration: 3000 });
    setQty(1);
  }

  return (
    <>
      <Navbar />
      <main className="container">
        <nav className="crumbs" aria-label="Breadcrumb">
          <Link to="/home">Deals</Link>
          <Icon name="chevronRight" size={13} />
          <span>{product.category}</span>
          <Icon name="chevronRight" size={13} />
          <span aria-current="page">{product.name}</span>
        </nav>

        <div className="pd animate-fade-up">
          <div className="pd-media">
            <ProductImage src={product.imageUrl} alt={product.name} label={product.category} iconSize={56} />
            <span className="product-badges">
              <DiscountBadge percent={product.discountPercentage} />
              <ExpiryBadge daysLeft={product.daysLeft} />
            </span>
            {soldOut && <span className="product-soldout">{product.quantity > 0 ? 'Off sale' : 'Sold out'}</span>}
          </div>

          <div className="pd-info">
            <div className="product-cat">{product.category}</div>
            <h1 className="pd-title">{product.name}</h1>
            <div className="pd-by">
              <Icon name="store" size={14} /> {product.vendorName || 'Local vendor'}
              <span aria-hidden="true">·</span> collect at <strong>{market}</strong>
            </div>
            {product.description && <p className="pd-desc">{product.description}</p>}

            <section className="pd-buy" aria-label="Price and quantity">
              <div className="pd-price">
                <span className="pd-price-now">{rm(product.discountedPrice)}</span>
                {product.discountPercentage > 0 && <span className="pd-price-was">{rm(product.approvedPrice)}</span>}
                <DiscountBadge percent={product.discountPercentage} />
              </div>
              {saving > 0.005 && !soldOut && <div className="pd-save">You save {rm(saving)}{qtyNow > 1 ? ` on ${qtyNow}` : ''}</div>}
              <div className="pd-stock"><StockBar remaining={product.quantity || 0} initial={initial || 0} /></div>

              {soldOut ? (
                <div className="alert alert-error" style={{ marginTop: '1rem' }}><Icon name="alert" size={16} /> {soldOutText(product)}</div>
              ) : (
                <div className="pd-actions">
                  <div className="qty" role="group" aria-label="Quantity">
                    <button type="button" onClick={() => setQty(Math.max(1, qtyNow - 1))} disabled={qtyNow <= 1} aria-label="One fewer">
                      <Icon name="minus" size={16} />
                    </button>
                    <output aria-live="polite">{qtyNow}</output>
                    <button type="button" onClick={() => setQty(Math.min(room, qtyNow + 1))} disabled={qtyNow >= room} aria-label="One more">
                      <Icon name="plus" size={16} />
                    </button>
                  </div>
                  <button type="button" className="btn btn-primary btn-lg" onClick={add} disabled={room === 0}>
                    <Icon name="cart" size={18} /> {room === 0 ? 'All of them are in your cart' : `Add to cart · ${rm(product.discountedPrice * qtyNow)}`}
                  </button>
                </div>
              )}
              {inCart && (
                <div className="pd-incart">
                  <Icon name="checkCircle" size={16} /> {inCart.qty} in your cart.
                  <Link to="/cart">View cart <Icon name="arrowRight" size={13} /></Link>
                </div>
              )}
            </section>

            <section className="price-steps" aria-labelledby="steps-title">
              <div className="price-steps-head">
                <h2 id="steps-title" className="card-title">The price drops as the date gets closer</h2>
                <span className="cell-sub">Expires {shortDate(product.expiryDate)}</span>
              </div>
              <ol>
                {STEPS.map((s, i) => (
                  <li key={s.when} className={i === current ? 'current' : i < current ? 'past' : undefined} aria-current={i === current ? 'step' : undefined}>
                    <span className="ps-pct">{s.percent ? `−${s.percent}%` : 'Full price'}</span>
                    <span className="ps-price">{rm(computeFinalPrice(product.approvedPrice || 0, s.percent))}</span>
                    <span className="ps-when">{s.when}</span>
                  </li>
                ))}
              </ol>
              {!soldOut && (
                <p className="pd-next">
                  <Icon name="clock" size={14} />
                  {drop
                    ? `${drop.inDays === 1 ? 'Tomorrow' : `In ${drop.inDays} days`} it drops to ${rm(drop.price)} (${drop.percent}% off), if any are left.`
                    : 'This is the lowest price. It comes off sale after its date.'}
                </p>
              )}
            </section>

            <section className="pd-pickup" aria-label="Pickup and payment">
              <div className="pd-pickup-row">
                <Icon name="pin" size={17} />
                <div><strong>Collect at {market}</strong>{product.pickupLocation || 'The address is on your order.'}</div>
              </div>
              <div className="pd-pickup-row">
                <Icon name="wallet" size={17} />
                <div><strong>Pay when you collect</strong>Pay at the market counter at pickup. Nothing is charged online.</div>
              </div>
              <div className="pd-pickup-row">
                <Icon name="bag" size={17} />
                <div><strong>One market per order</strong>Your cart holds items from one Host Market at a time.</div>
              </div>
            </section>
          </div>
        </div>

        {related.length > 0 && (
          <section className="section" aria-labelledby="related-title">
            <div className="section-head">
              <div>
                <h2 id="related-title">More at {market}</h2>
                <p className="muted">Add them to the same pickup.</p>
              </div>
            </div>
            <div className="product-grid">
              {related.map((p, i) => <ProductCard key={p.id} product={p} marketName={markets[p.hostMarketId]} index={i} />)}
            </div>
          </section>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
