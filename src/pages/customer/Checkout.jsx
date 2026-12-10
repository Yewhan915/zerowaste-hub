import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { runTransaction, doc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { getLivePrice } from '../../utils/pricing';
import { buildSaleLines, resolveCommissionRate } from '../../utils/ledger';
import { useAuth } from '../../contexts/AuthContext';
import { useCart } from '../../contexts/CartContext';
import { useMarketNames } from '../../hooks/useLive';
import Navbar from '../../components/Navbar';
import SiteFooter from '../../components/SiteFooter';
import CheckoutSteps from '../../components/CheckoutSteps';
import { useToast } from '../../components/ui/Toast';
import ProductImage from '../../components/ui/ProductImage';
import { OrderStepper, orderCode } from '../../components/ui/OrderStatus';
import Icon from '../../components/ui/Icon';
import { rm, int } from '../../components/ui/format';

// Review and confirm. placeOrder() runs one Firestore transaction: it re-checks every item
// (still on sale, same market, not expired, enough stock), reprices it from its expiry date,
// reduces stock, writes the order and the sales-ledger lines with the commission in force.
// firestore.rules re-validates all of it. Payment happens at the market on pickup.
export default function Checkout() {
  const { userProfile } = useAuth();
  const { cartItems, cartTotal, cartCount, clearCart } = useCart();
  const markets = useMarketNames();
  const toast = useToast();
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { if (success) window.scrollTo(0, 0); }, [success]);

  if (cartItems.length === 0 && !success) {
    return <Navigate to="/cart" replace />;
  }

  const market = cartItems.length ? markets[cartItems[0].hostMarketId] || 'your Host Market' : success?.market;
  const fullPrice = cartItems.reduce((t, i) => t + (i.approvedPrice || 0) * i.qty, 0);
  const savings = fullPrice - cartTotal;

  async function placeOrder() {
    setLoading(true);
    setError('');
    let placed = null; // the new order, for the confirmation screen
    try {
      await runTransaction(db, async (transaction) => {
        // Firestore transactions require every read to happen before any write.
        const refs = cartItems.map((item) => doc(db, 'inventory', item.id));
        const marketId = cartItems[0].hostMarketId;
        const [market, settings, ...snaps] = await Promise.all([
          transaction.get(doc(db, 'hostMarkets', marketId)),
          transaction.get(doc(db, 'settings', 'platform')),
          ...refs.map((ref) => transaction.get(ref)),
        ]);
        // Commission in force now; firestore.rules checks the order and ledger use the same rate.
        const commissionRate = resolveCommissionRate(settings.data());
        const pickupLocation = market.data()?.location?.trim();
        if (!pickupLocation) throw new Error('This Host Market has not set a pickup address.');

        const lines = cartItems.map((item, idx) => {
          const snap = snaps[idx];
          if (!snap.exists() || snap.data().status !== 'available') {
            throw new Error(`"${item.name}" is no longer available.`);
          }
          const data = snap.data();
          if (data.hostMarketId !== marketId) throw new Error('Order items must use the same Host Market.');
          if (!Number.isSafeInteger(item.qty) || item.qty < 1) throw new Error('Invalid item quantity.');
          const live = getLivePrice(data.approvedPrice, data.expiryDate);
          if (live.expired) {
            throw new Error(`"${item.name}" has expired and can no longer be ordered.`);
          }
          if (data.quantity < item.qty) {
            throw new Error(`Only ${data.quantity} unit(s) of "${item.name}" remaining.`);
          }
          return {
            ref: refs[idx],
            data,
            newQty: data.quantity - item.qty,
            line: {
              inventoryId: item.id, vendorId: data.vendorId || '', name: data.name, category: data.category || '',
              qty: item.qty, approvedPrice: data.approvedPrice, discountedPrice: live.discountedPrice,
              discountPercentage: live.discountPercentage,
            },
          };
        });

        for (const { ref, newQty } of lines) {
          transaction.update(ref, {
            quantity: newQty,
            status: newQty === 0 ? 'sold_out' : 'available',
          });
        }

        const totalAmount = parseFloat(
          lines.reduce((sum, { line }) => sum + line.discountedPrice * line.qty, 0).toFixed(2)
        );
        const orderRef = doc(collection(db, 'orders'));
        placed = { id: orderRef.id, total: totalAmount, pickupLocation };
        transaction.set(orderRef, {
          customerId: userProfile.id,
          customerName: userProfile.name,
          customerEmail: userProfile.email,
          hostMarketId: marketId,
          pickupLocation,
          items: lines.map(({ line }) => line),
          totalAmount,
          commissionRate,
          note,
          status: 'pending',
          createdAt: serverTimestamp(),
        });

        // Sales ledger: one line per item (vendor, commission, net) for the dashboards.
        const stock = Object.fromEntries(lines.map(({ line, data }) => [line.inventoryId, data]));
        const saleLines = buildSaleLines({
          orderId: orderRef.id, hostMarketId: marketId, lines: lines.map(({ line }) => line), stock, rate: commissionRate,
        });
        for (const sale of saleLines) {
          transaction.set(doc(db, 'sales', sale.id), { ...sale.data, createdAt: serverTimestamp() });
        }
      });
      setSuccess({
        id: placed?.id || '',
        total: placed?.total ?? cartTotal,
        units: cartCount,
        saved: Math.max(0, fullPrice - cartTotal),
        market,
        pickupLocation: placed?.pickupLocation || cartItems[0]?.pickupLocation || '',
      });
      clearCart();
    } catch (err) {
      const message = err.message || 'Failed to place order. Please try again.';
      setError(message);
      toast.show({ tone: 'bad', title: 'Could not place the order', message });
    }
    setLoading(false);
  }


  if (success) {
    return (
      <>
        <Navbar />
        <main className="container shop-page">
          <CheckoutSteps current={2} />
          <div className="order-done animate-fade-up">
            <div className="order-done-icon"><Icon name="check" size={30} strokeWidth={3} /></div>
            <h1 className="shop-title">Order placed</h1>
            <p className="shop-sub">
              {success.id ? <>Order <strong className="mono">{orderCode(success.id)}</strong>. </> : null}
              {success.market} is setting your items aside.
            </p>
            <section className="card" aria-label="What happens next">
              <div className="card-body">
                <OrderStepper status="pending" />
                <div className="pd-pickup" style={{ marginTop: '1.25rem' }}>
                  <div className="pd-pickup-row">
                    <Icon name="pin" size={17} />
                    <div><strong>Collect at {success.market}</strong>{success.pickupLocation || 'The address is on your order.'}</div>
                  </div>
                  <div className="pd-pickup-row">
                    <Icon name="wallet" size={17} />
                    <div><strong>Pay {rm(success.total)} when you collect</strong>Wait until the order shows Ready for pickup in My orders, then show the order code at the counter.</div>
                  </div>
                </div>
                <div className="impact-note" style={{ marginTop: '1rem' }}>
                  <Icon name="leaf" size={15} /> You rescued {int(success.units)} {success.units === 1 ? 'item' : 'items'}{success.saved > 0.005 ? ` and saved ${rm(success.saved)}` : ''}.
                </div>
              </div>
            </section>
            <div className="order-done-actions">
              <Link to="/orders" className="btn btn-primary btn-lg">Track my order <Icon name="arrowRight" size={16} /></Link>
              <Link to="/home" className="btn btn-secondary btn-lg">Keep browsing</Link>
            </div>
          </div>
        </main>
        <SiteFooter />
      </>
    );
  }

  return (
    <>
      <Navbar />
      <main className="container shop-page animate-fade-up">
        <CheckoutSteps current={1} />
        <h1 className="shop-title">Review and confirm</h1>
        <p className="shop-sub">Check your items and pickup point. You pay at the market when you collect.</p>

        <div className="checkout-layout">
          <div className="stack">
            <section className="card" aria-labelledby="pickup-title">
              <div className="card-body">
                <h2 id="pickup-title" className="card-title">Pickup</h2>
                <div className="pd-pickup" style={{ marginTop: '0.85rem' }}>
                  <div className="pd-pickup-row">
                    <Icon name="pin" size={17} />
                    <div><strong>{market}</strong>{cartItems[0]?.pickupLocation || 'The market confirms the address on your order.'}</div>
                  </div>
                  <div className="pd-pickup-row">
                    <Icon name="clock" size={17} />
                    <div><strong>Self-pickup only</strong>The market prepares your order. My orders shows when it is ready to collect.</div>
                  </div>
                </div>
              </div>
            </section>

            <section className="card" aria-labelledby="items-title">
              <div className="card-body" style={{ paddingBottom: '0.5rem' }}>
                <h2 id="items-title" className="card-title">Items ({int(cartCount)})</h2>
              </div>
              <ul className="cart-lines compact">
                {cartItems.map((item) => (
                  <li key={item.id} className="cart-line">
                    <span className="cart-thumb"><ProductImage src={item.imageUrl} iconSize={18} /></span>
                    <div style={{ minWidth: 0 }}>
                      <div className="cart-line-name">{item.name}</div>
                      <div className="cart-line-price"><span>{int(item.qty)} × {rm(item.discountedPrice)}</span><wbr />{item.discountPercentage > 0 && <s>{rm(item.approvedPrice)}</s>}</div>
                    </div>
                    <div className="cart-line-total">{rm(item.discountedPrice * item.qty)}</div>
                  </li>
                ))}
              </ul>
              <div className="card-body" style={{ paddingTop: '0.25rem' }}>
                <Link to="/cart" className="btn btn-ghost btn-sm"><Icon name="chevronLeft" size={14} /> Edit cart</Link>
              </div>
            </section>

            <section className="card" aria-labelledby="note-title">
              <div className="card-body">
                <label id="note-title" htmlFor="order-note" className="card-title" style={{ display: 'block' }}>Note for the market <span className="muted" style={{ fontWeight: 400 }}>(optional)</span></label>
                <textarea id="order-note" className="form-control" rows={3} maxLength={300} style={{ marginTop: '0.6rem', resize: 'vertical' }}
                  placeholder="e.g. I will collect after 6 pm" value={note} onChange={(e) => setNote(e.target.value)} />
              </div>
            </section>
          </div>

          <aside className="checkout-confirm">
            <section className="card summary-card" aria-label="Order summary">
              <h2 className="card-title">Summary</h2>
              <div className="summary-rows" style={{ marginTop: '0.85rem' }}>
                <div className="summary-row"><span>Name</span><strong>{userProfile?.name}</strong></div>
                <div className="summary-row"><span>Email</span><strong className="truncate">{userProfile?.email}</strong></div>
                <div className="summary-row"><span>Full price</span><strong>{rm(fullPrice)}</strong></div>
                {savings > 0.005 && <div className="summary-row saving"><span>Near-expiry discount</span><strong>−{rm(savings)}</strong></div>}
              </div>
              <div className="summary-total"><span>To pay at pickup</span><strong>{rm(cartTotal)}</strong></div>
              <div className="pay-note"><Icon name="wallet" size={16} /><span>Nothing is charged online. Pay at the market counter when you collect.</span></div>
              {error && <div className="alert alert-error" role="alert" style={{ marginTop: '1rem', marginBottom: 0 }}><Icon name="alert" size={16} /> {error}</div>}
              <button type="button" className="btn btn-primary btn-lg btn-block" style={{ marginTop: '1rem' }} onClick={placeOrder} disabled={loading}>
                {loading ? <><span className="btn-spinner" aria-hidden="true" /> Placing order…</> : <><Icon name="check" size={18} /> Confirm order</>}
              </button>
              <p className="cell-sub" style={{ marginTop: '0.6rem', textAlign: 'center' }}>Prices are checked again when you confirm.</p>
            </section>
          </aside>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
