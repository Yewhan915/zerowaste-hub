import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { addDoc, collection, doc, onSnapshot, query, serverTimestamp, where } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { useAuth } from '../../contexts/AuthContext';
import { useLive, usePlatformSettings } from '../../hooks/useLive';
import DashboardShell from '../../components/DashboardShell';
import ProductImage from '../../components/ui/ProductImage';
import { ExpiryBadge, DiscountBadge, Skeleton } from '../../components/ui/Bits';
import { useToast } from '../../components/ui/Toast';
import Icon from '../../components/ui/Icon';
import { rm, rateText, shortDate } from '../../components/ui/format';
import { calculateDiscount, computeFinalPrice, PRICE_STEPS, priceStepIndex } from '../../utils/pricing';
import { CATEGORIES } from '../../utils/browse';
import { myDayKey } from '../../utils/analytics';

// Vendors send a near-expiry item to one Host Market. The market checks it, may change the
// price and puts it on sale; from then on the discount follows the expiry date automatically.
// The preview shows the item as customers will see it today if the market keeps the price.
const EMPTY = { name: '', description: '', category: '', originalPrice: '', quantity: '', expiryDate: '', imageUrl: '', hostMarketId: '' };

// A rejected submission can be sent again: everything except the expiry date is filled in.
function fromPrevious(s) {
  if (!s) return EMPTY;
  return {
    ...EMPTY,
    name: s.name || '',
    description: s.description || '',
    category: CATEGORIES.includes(s.category) ? s.category : '',
    originalPrice: s.originalPrice ? String(s.originalPrice) : '',
    quantity: s.quantity ? String(s.quantity) : '',
    imageUrl: s.imageUrl || '',
    hostMarketId: s.hostMarketId || '',
  };
}

function validate(form, expiryDate) {
  const price = Number(form.originalPrice);
  const qty = Number(form.quantity);
  const expiry = calculateDiscount(expiryDate);
  if (!form.hostMarketId) return 'Choose the Host Market that will sell it.';
  if (form.name.trim().length < 2) return 'Enter the item name.';
  if (!form.category) return 'Choose a category.';
  if (!Number.isFinite(price) || price <= 0 || price > 10000) return 'Enter your price in ringgit, for example 7.90.';
  if (!Number.isInteger(qty) || qty < 1 || qty > 10000) return 'Enter how many units you are sending, as a whole number.';
  if (expiry.status === 'invalid' || expiry.status === 'expired') return 'Enter an expiry date that is today or later.';
  if (form.imageUrl.trim() && !/^https?:\/\//i.test(form.imageUrl.trim())) return 'The photo link must start with https://';
  return '';
}

export default function SubmitProduct() {
  const { userProfile } = useAuth();
  const uid = userProfile?.id;
  const toast = useToast();
  const location = useLocation();
  const navigate = useNavigate();
  const [again] = useState(() => location.state?.from || null);
  const [form, setForm] = useState(() => fromPrevious(location.state?.from));
  const [vendorStatus, setVendorStatus] = useState('active');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(null);
  const markets = useLive(() => query(collection(db, 'hostMarkets'), where('status', '==', 'active')), []);
  const { rate } = usePlatformSettings();

  // Forget the "send again" details once used, so a refresh starts clean.
  useEffect(() => {
    if (location.state?.from) navigate(location.pathname, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A suspended vendor cannot send items (firestore.rules refuses them too).
  useEffect(() => {
    if (!uid) return undefined;
    return onSnapshot(doc(db, 'vendors', uid), (snap) => setVendorStatus(snap.data()?.status || 'active'), () => setVendorStatus('active'));
  }, [uid]);
  const suspended = vendorStatus === 'suspended';

  function change(e) {
    setForm((f) => ({ ...f, [e.target.name]: e.target.value }));
    if (error) setError('');
  }

  const market = markets.data.find((m) => m.id === form.hostMarketId);
  const price = Number(form.originalPrice);
  const hasPrice = form.originalPrice !== '' && Number.isFinite(price) && price > 0;
  const expiry = form.expiryDate ? calculateDiscount(form.expiryDate) : null;
  const onSaleDate = expiry && expiry.status !== 'invalid' && expiry.status !== 'expired';
  const step = onSaleDate ? priceStepIndex(expiry.daysLeft) : -1;
  const today = hasPrice && onSaleDate ? computeFinalPrice(price, expiry.discountPercentage) : null;

  async function handleSubmit(e) {
    e.preventDefault();
    if (suspended) return;
    // Read the date from the form itself: some browsers fill date inputs without a change event.
    const expiryDate = new FormData(e.currentTarget).get('expiryDate') || form.expiryDate;
    const problem = validate(form, expiryDate);
    if (problem) { setError(problem); return; }
    setSaving(true);
    setError('');
    try {
      const name = form.name.trim();
      await addDoc(collection(db, 'submissions'), {
        vendorId: uid,
        vendorName: userProfile.name,
        hostMarketId: form.hostMarketId,
        hostMarketName: market?.name || '',
        name,
        description: form.description.trim(),
        category: form.category,
        imageUrl: form.imageUrl.trim(),
        originalPrice: Math.round(price * 100) / 100,
        quantity: Number(form.quantity),
        expiryDate,
        status: 'pending',
        createdAt: serverTimestamp(),
      });
      setSent({ name, market: market?.name || 'the market' });
      setForm(EMPTY);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      toast.show({ tone: 'good', title: `Sent to ${market?.name || 'the market'}`, message: `${name} is waiting for review.` });
    } catch (err) {
      const message = err.code === 'permission-denied'
        ? 'This market is not taking items right now, or your account cannot send items. Refresh and try again.'
        : err.message || 'Could not send the item. Try again.';
      setError(message);
      toast.show({ tone: 'bad', title: 'Could not send the item', message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <DashboardShell
      role="vendor"
      title="Submit item"
      subtitle="Send a near-expiry item to a Host Market. The market checks it, sets the final price and puts it on sale."
      actions={<Link to="/vendor/submissions" className="btn btn-secondary btn-sm"><Icon name="list" size={15} /> My submissions</Link>}
    >
      {suspended && (
        <div className="alert alert-warn" role="alert"><Icon name="alert" size={16} /> Your vendor account is suspended, so you cannot send new items. Contact the ZeroWaste Hub admin.</div>
      )}
      {sent && (
        <div className="alert alert-success" role="status">
          <Icon name="checkCircle" size={16} />
          <span><strong>{sent.name}</strong> was sent to {sent.market}. You will see the decision in <Link to="/vendor/submissions">Submissions</Link>.</span>
        </div>
      )}
      {again && !sent && (
        <div className="alert alert-info"><Icon name="refresh" size={16} /> Filled in from “{again.name}”. Fix what the market asked for and choose a new expiry date.</div>
      )}

      <div className="submit-layout">
        <form onSubmit={handleSubmit} noValidate>
          <fieldset className="plain-fieldset stack" disabled={suspended || saving}>
            <section className="card card-body" aria-labelledby="sec-market">
              <h2 id="sec-market" className="form-section-title"><span className="form-step">1</span> Host Market</h2>
              <p className="card-sub form-section-sub">Where the item is sold and collected.</p>
              {markets.loading ? <Skeleton height={64} /> : markets.data.length === 0 ? (
                <p className="faint">No Host Market is taking items right now.</p>
              ) : (
                <div className="choice-list" role="radiogroup" aria-labelledby="sec-market">
                  {markets.data.map((m) => (
                    <label key={m.id} className={`choice${form.hostMarketId === m.id ? ' active' : ''}`}>
                      <input type="radio" name="hostMarketId" value={m.id} checked={form.hostMarketId === m.id} onChange={change} className="sr-only" />
                      <span className="choice-icon"><Icon name="store" size={18} /></span>
                      <span className="choice-text">
                        <strong>{m.name}</strong>
                        <span>{m.location?.trim() || 'Pickup address not set yet. The market cannot approve items until it is.'}</span>
                      </span>
                      <Icon name={form.hostMarketId === m.id ? 'checkCircle' : 'chevronRight'} size={18} className="choice-check" />
                    </label>
                  ))}
                </div>
              )}
            </section>

            <section className="card card-body" aria-labelledby="sec-item">
              <h2 id="sec-item" className="form-section-title"><span className="form-step">2</span> The item</h2>
              <div className="form-row-2" style={{ marginTop: '0.9rem' }}>
                <div className="form-group">
                  <label htmlFor="sp-name">Item name</label>
                  <input id="sp-name" name="name" className="form-control" placeholder="e.g. Fresh Whole Milk 1L" maxLength={80} value={form.name} onChange={change} />
                </div>
                <div className="form-group">
                  <label htmlFor="sp-category">Category</label>
                  <select id="sp-category" name="category" className="form-control" value={form.category} onChange={change}>
                    <option value="">Choose a category</option>
                    {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label htmlFor="sp-desc">Description <span className="faint" style={{ fontWeight: 400 }}>(optional)</span></label>
                <textarea id="sp-desc" name="description" className="form-control" rows={3} maxLength={500} style={{ resize: 'vertical' }}
                  placeholder="Brand, size, how it is packed, anything a shopper should know" value={form.description} onChange={change} />
              </div>
            </section>

            <section className="card card-body" aria-labelledby="sec-price">
              <h2 id="sec-price" className="form-section-title"><span className="form-step">3</span> Price and quantity</h2>
              <p className="card-sub form-section-sub">Your normal selling price. The market may change it before the item goes on sale.</p>
              <div className="form-row-2">
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label htmlFor="sp-price">Price before discount</label>
                  <div className="input-wrap with-prefix">
                    <span className="input-prefix">RM</span>
                    <input id="sp-price" name="originalPrice" type="number" step="0.01" min="0.01" inputMode="decimal" className="form-control"
                      placeholder="0.00" value={form.originalPrice} onChange={change} />
                  </div>
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label htmlFor="sp-qty">Units</label>
                  <input id="sp-qty" name="quantity" type="number" min="1" step="1" inputMode="numeric" className="form-control"
                    placeholder="e.g. 20" value={form.quantity} onChange={change} />
                </div>
              </div>
            </section>

            <section className="card card-body" aria-labelledby="sec-expiry">
              <h2 id="sec-expiry" className="form-section-title"><span className="form-step">4</span> Expiry date</h2>
              <p className="card-sub form-section-sub">The discount follows this date automatically, from 20% off a week before up to 70% off on the last day.</p>
              <div className="form-group" style={{ maxWidth: 260 }}>
                <label htmlFor="sp-expiry">Best before or use by</label>
                <input id="sp-expiry" name="expiryDate" type="date" min={myDayKey(new Date())} className="form-control" value={form.expiryDate} onChange={change} />
              </div>
              <div className="price-steps" style={{ marginTop: 0 }}>
                <ol aria-label="Price at each step">
                  {PRICE_STEPS.map((s, i) => (
                    <li key={s.when} className={i === step ? 'current' : step >= 0 && i < step ? 'past' : undefined} aria-current={i === step ? 'step' : undefined}>
                      <span className="ps-pct">{s.percent ? `−${s.percent}%` : 'Full price'}</span>
                      <span className="ps-price">{hasPrice ? rm(computeFinalPrice(price, s.percent)) : 'RM —'}</span>
                      <span className="ps-when">{s.when}</span>
                    </li>
                  ))}
                </ol>
              </div>
              {expiry && !onSaleDate && <p className="cell-sub text-bad" style={{ marginTop: '0.6rem' }}>That date has passed. Choose today or a later date.</p>}
            </section>

            <section className="card card-body" aria-labelledby="sec-photo">
              <h2 id="sec-photo" className="form-section-title"><span className="form-step">5</span> Photo <span className="faint" style={{ fontWeight: 400, fontSize: '0.85rem' }}>(optional)</span></h2>
              <p className="card-sub form-section-sub">A link to a clear photo of the item. Without one, shoppers see the category icon.</p>
              <div className="input-wrap">
                <Icon name="file" size={15} />
                <input name="imageUrl" type="url" className="form-control" aria-label="Photo link" placeholder="https://example.com/milk.jpg" value={form.imageUrl} onChange={change} />
              </div>
            </section>

            {error && <div className="alert alert-error" role="alert" style={{ marginBottom: 0 }}><Icon name="alert" size={16} /> {error}</div>}
            <button type="submit" className="btn btn-primary btn-lg btn-block">
              {saving ? <><span className="btn-spinner" aria-hidden="true" /> Sending…</> : <>Send for review <Icon name="arrowRight" size={16} /></>}
            </button>
          </fieldset>
        </form>

        <aside className="submit-aside">
          <section className="card" aria-labelledby="preview-title">
            <div className="chart-head">
              <div>
                <h2 id="preview-title" className="card-title">Preview</h2>
                <p className="card-sub">How shoppers see it today, if the market keeps your price</p>
              </div>
            </div>
            <div className="card-body" style={{ paddingTop: 0 }}>
              <div className="preview-card">
                <div className="preview-media">
                  <ProductImage src={form.imageUrl.trim()} alt="" label={form.category || 'No photo'} iconSize={30} />
                  {onSaleDate && <span className="preview-badge"><DiscountBadge percent={expiry.discountPercentage} /></span>}
                </div>
                <div className="preview-body">
                  <div className="product-cat">{form.category || 'Category'}</div>
                  <div className="preview-name">{form.name.trim() || 'Item name'}</div>
                  <div className="preview-price">
                    <strong>{today !== null ? rm(today) : 'RM —'}</strong>
                    {today !== null && expiry.discountPercentage > 0 && <s>{rm(price)}</s>}
                  </div>
                  <div className="preview-meta">
                    {onSaleDate ? <ExpiryBadge daysLeft={expiry.daysLeft} /> : <span className="faint">Add an expiry date</span>}
                    {form.quantity && Number(form.quantity) > 0 && <span className="cell-sub" style={{ marginTop: 0 }}>{form.quantity} units</span>}
                  </div>
                  <div className="cell-sub"><Icon name="pin" size={12} /> {market?.name || 'Choose a market'}{onSaleDate ? ` · expires ${shortDate(form.expiryDate)}` : ''}</div>
                </div>
              </div>
            </div>
          </section>

          <section className="card card-body" aria-labelledby="how-title">
            <h2 id="how-title" className="card-title">What happens next</h2>
            <ol className="next-steps">
              <li><span className="next-icon"><Icon name="inbox" size={15} /></span><div><strong>The market reviews it</strong><span>It checks the item and sets the final price, or tells you why not.</span></div></li>
              <li><span className="next-icon"><Icon name="tag" size={15} /></span><div><strong>It goes on sale</strong><span>Shoppers reserve it. The price drops as the date gets closer.</span></div></li>
              <li><span className="next-icon"><Icon name="bag" size={15} /></span><div><strong>Shoppers collect and pay</strong><span>At the market counter. Track what is left in My stock.</span></div></li>
              <li><span className="next-icon"><Icon name="wallet" size={15} /></span><div><strong>You get paid</strong><span>The sale price minus the {rateText(rate)} platform commission.</span></div></li>
            </ol>
          </section>
        </aside>
      </div>
    </DashboardShell>
  );
}
