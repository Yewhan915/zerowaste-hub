import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { collection, query, where } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { useAuth } from '../../contexts/AuthContext';
import { useLive, useMarketNames } from '../../hooks/useLive';
import Navbar from '../../components/Navbar';
import SiteFooter from '../../components/SiteFooter';
import ProductCard from '../../components/ProductCard';
import { EmptyState, Skeleton, DemoBadge, DiscountBadge } from '../../components/ui/Bits';
import CountUp from '../../components/ui/CountUp';
import Icon from '../../components/ui/Icon';
import ProductImage from '../../components/ui/ProductImage';
import { rm, int, daysLeftText } from '../../components/ui/format';
import { CATEGORIES, SORTS, liveListings, browse, homeRails, topDeal, heroStats } from '../../utils/browse';

// Customer home (warm market style): a paper hero with search and live figures, category chips,
// "Last chance" and "Picked for you" rails, every deal in a grid, and how the time-decay price
// works. The listing rules live in utils/browse.js (tested).
const STEPS = [
  { title: 'Find a deal', text: 'Local shops list food that is close to its date but still good to eat. The closer the date, the lower the price.' },
  { title: 'Reserve it', text: 'Add items from one Host Market to your cart and place the order. The market sets them aside for you.' },
  { title: 'Collect and pay', text: 'Pick it up when your order is ready and pay at the market counter. No card needed online.' },
];
const LADDER = [
  { percent: 20, when: '4 to 7 days left' },
  { percent: 40, when: '3 days left' },
  { percent: 50, when: '2 days left' },
  { percent: 70, when: 'Ends tomorrow or today' },
];

function Rail({ title, sub, items, markets }) {
  const ref = useRef(null);
  if (!items.length) return null;
  const scroll = (dir) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.9, behavior: 'smooth' });
  return (
    <section className="section" aria-label={title}>
      <div className="section-head">
        <div>
          <h2>{title}</h2>
          <p className="muted">{sub}</p>
        </div>
        {items.length > 4 && (
          <div className="rail-nav">
            <button type="button" className="btn btn-secondary btn-icon btn-sm" onClick={() => scroll(-1)} aria-label={`Scroll ${title} back`}>
              <Icon name="chevronLeft" size={16} />
            </button>
            <button type="button" className="btn btn-secondary btn-icon btn-sm" onClick={() => scroll(1)} aria-label={`Scroll ${title} forward`}>
              <Icon name="chevronRight" size={16} />
            </button>
          </div>
        )}
      </div>
      <div className="rail" ref={ref}>
        {items.map((p, i) => <ProductCard key={p.id} product={p} marketName={markets[p.hostMarketId]} index={i} />)}
      </div>
    </section>
  );
}

export default function Home() {
  const { userProfile } = useAuth();
  const uid = userProfile?.id;
  const markets = useMarketNames();
  const inventory = useLive(() => query(collection(db, 'inventory'), where('status', '==', 'available')), []);
  const orders = useLive(() => (uid ? query(collection(db, 'orders'), where('customerId', '==', uid)) : null), [uid]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [sort, setSort] = useState('expiry');
  const dealsRef = useRef(null);

  const listings = useMemo(() => liveListings(inventory.data), [inventory.data]);
  const stats = useMemo(() => heroStats(listings), [listings]);
  const best = useMemo(() => topDeal(listings), [listings]);
  const rails = useMemo(() => homeRails({ listings, orders: orders.data }), [listings, orders.data]);
  const { items, counts } = useMemo(
    () => browse(listings, { term: search, category, sort, marketNames: markets }),
    [listings, search, category, sort, markets],
  );

  const loading = inventory.loading;
  const term = search.trim();
  const filtering = Boolean(term) || category !== 'All';
  const firstName = userProfile?.name?.trim().split(/\s+/)[0];
  const found = `${int(items.length)} ${items.length === 1 ? 'item' : 'items'}`;
  const summary = filtering
    ? `${found}${category !== 'All' ? ` in ${category}` : ''}${term ? ` matching “${term}”` : ''}`
    : `${found} on sale today · sorted by ${SORTS[sort].label.toLowerCase()}`;

  function showDeals(e) {
    e?.preventDefault();
    dealsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function clearFilters() {
    setSearch('');
    setCategory('All');
  }

  return (
    <>
      <Navbar />

      <section className="hero" aria-labelledby="home-title">
        <div className="container hero-inner">
          <div className="animate-fade-up">
            <div className="hero-live">
              <span className="live-dot" aria-hidden="true" />
              {loading ? 'Checking today’s shelves…' : `${int(stats.deals)} ${stats.deals === 1 ? 'deal' : 'deals'} live now · prices drop daily`}
            </div>
            <h1 id="home-title" className="hero-title">Good food deserves a <em>second chance.</em></h1>
            <p className="hero-sub">
              {firstName ? `Hi ${firstName}. ` : ''}Near-expiry groceries from local shops at up to 70% off.
              Reserve online, then collect and pay at your Host Market.
            </p>
            <form className="hero-search" role="search" onSubmit={showDeals}>
              <Icon name="search" size={18} />
              <input type="search" placeholder="Search bread, milk, vegetables, shops…" aria-label="Search deals"
                value={search} onChange={(e) => setSearch(e.target.value)} />
              {search && (
                <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => setSearch('')} aria-label="Clear search">
                  <Icon name="x" size={15} />
                </button>
              )}
              <button type="submit" className="btn btn-primary">Find deals</button>
            </form>
            <div className="hero-stats">
              <div>
                <div className="hero-stat-value"><CountUp value={stats.deals} format={int} /></div>
                <div className="hero-stat-label">Deals live now</div>
              </div>
              <div>
                <div className="hero-stat-value"><CountUp value={stats.endingSoon} format={int} /></div>
                <div className="hero-stat-label">Ending by tomorrow</div>
              </div>
              <div>
                <div className="hero-stat-value">{stats.maxDiscount ? `${stats.maxDiscount}%` : '0%'}</div>
                <div className="hero-stat-label">Biggest discount today</div>
              </div>
            </div>
          </div>

          <div className="hero-art animate-fade-up" style={{ animationDelay: '80ms' }}>
            <div className="hero-art-frame">
              <img src="/brand/poster.webp" width="1086" height="1448"
                alt="Painting of a small town of local shops and a market on a stroke of green, with the ZeroWaste Hub app showing near-expiry deals" />
            </div>
            {best && (
              <Link to={`/product/${best.id}`} className="hero-deal">
                <ProductImage src={best.imageUrl} className="hero-deal-thumb" iconSize={22} />
                <span style={{ minWidth: 0 }}>
                  <span className="hero-deal-label">Best deal · {daysLeftText(best.daysLeft)}</span>
                  <span className="hero-deal-name">{best.name}</span>
                  <span className="hero-deal-price">
                    <strong>{rm(best.discountedPrice)}</strong> <s>{rm(best.approvedPrice)}</s> · {best.discountPercentage}% off
                  </span>
                </span>
              </Link>
            )}
          </div>
        </div>
      </section>

      <div className="browse-bar">
        <div className="container browse-bar-inner">
          <div className="chip-row" role="group" aria-label="Category">
            {['All', ...CATEGORIES].map((c) => (
              <button key={c} type="button" aria-pressed={category === c} onClick={() => setCategory(c)}
                className={`chip${counts[c] || category === c ? '' : ' chip-empty'}`}>
                {c === 'All' ? 'All deals' : c} <span className="count">{int(counts[c] || 0)}</span>
              </button>
            ))}
          </div>
          <label className="sort-select">
            <Icon name="list" size={15} />
            <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort deals">
              {Object.entries(SORTS).map(([key, s]) => <option key={key} value={key}>{s.label}</option>)}
            </select>
          </label>
        </div>
      </div>

      <main>
        {!filtering && !loading && (
          <div className="container">
            <Rail title="Last chance" sub="70% off. These end today or tomorrow." items={rails.lastChance} markets={markets} />
            <Rail
              title={rails.personal ? `More ${rails.favouriteCategory} for you` : 'Big savings this week'}
              sub={rails.personal ? 'Picked from what you usually order' : 'The deepest discounts on the shelves now'}
              items={rails.picks}
              markets={markets}
            />
          </div>
        )}

        <section className="container section deals-anchor" ref={dealsRef} aria-labelledby="deals-title">
          <div className="section-head">
            <div>
              <h2 id="deals-title">{filtering ? 'Results' : 'All deals'}</h2>
              <p className="muted">{loading ? 'Loading today’s deals…' : summary}</p>
            </div>
            <div className="row" style={{ marginLeft: 'auto', gap: '0.5rem' }}>
              <DemoBadge show={listings.some((p) => p.seed)} />
              {filtering && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={clearFilters}>
                  <Icon name="x" size={14} /> Clear filters
                </button>
              )}
            </div>
          </div>
          {loading ? (
            <div className="product-grid">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} height={330} style={{ borderRadius: 18 }} />)}</div>
          ) : listings.length === 0 ? (
            <EmptyState icon="leaf" title="No deals on the shelves right now">Shops add near-expiry food every day. Check back later today.</EmptyState>
          ) : items.length === 0 ? (
            <EmptyState icon="search" title="No deals match"
              action={<button type="button" className="btn btn-secondary btn-sm" onClick={clearFilters}>Clear filters</button>}>
              Try another word or category.
            </EmptyState>
          ) : (
            <div className="product-grid">
              {items.map((p, i) => <ProductCard key={p.id} product={p} marketName={markets[p.hostMarketId]} index={i} />)}
            </div>
          )}
        </section>

        <section className="container section" aria-labelledby="how-title">
          <div className="section-head">
            <div>
              <h2 id="how-title">How it works</h2>
              <p className="muted">Three steps. The price drops on its own as the date gets closer.</p>
            </div>
          </div>
          <div className="how-steps">
            {STEPS.map((s, i) => (
              <div key={s.title} className="how-step">
                <span className="how-num">{i + 1}</span>
                <div>
                  <h3>{s.title}</h3>
                  <p className="muted">{s.text}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="price-ladder" role="list" aria-label="Discount by days left">
            {LADDER.map((l) => (
              <div key={l.percent} className="price-ladder-step" role="listitem">
                <DiscountBadge percent={l.percent} />
                <span>{l.when}</span>
              </div>
            ))}
          </div>
        </section>
      </main>

      <SiteFooter />
    </>
  );
}
