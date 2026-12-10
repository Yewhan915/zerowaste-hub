import { calculateDiscount, computeFinalPrice, discountForDaysLeft } from './pricing';
import { customerSuggestions } from './recommendations';

// Customer browsing: which inventory is on sale today, at what price, and how the Home page
// searches, sorts and groups it. Pure functions; the page only wires them to Firestore.

export const CATEGORIES = ['Fruits & Vegetables', 'Dairy', 'Bakery', 'Meat & Seafood', 'Beverages', 'Snacks', 'Others'];

// Inventory docs (status 'available') → listings priced with today's time-decay discount.
// Simulated history batches, items without a valid date, expired items and empty batches are
// left out. `status` becomes the pricing status ('active' / 'expiring_today'), as before.
export function liveListings(docs) {
  return docs
    .filter((d) => !d.history)
    .map((d) => {
      const { daysLeft, discountPercentage, status } = calculateDiscount(d.expiryDate);
      return {
        ...d,
        daysLeft,
        discountPercentage,
        originalPrice: d.approvedPrice,
        discountedPrice: computeFinalPrice(d.approvedPrice, discountPercentage),
        status,
      };
    })
    .filter((p) => p.daysLeft !== null && p.status !== 'expired' && p.quantity > 0);
}

const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''));
const bySoonest = (a, b) => a.daysLeft - b.daysLeft;
const byDiscount = (a, b) => b.discountPercentage - a.discountPercentage;
const byPrice = (a, b) => a.discountedPrice - b.discountedPrice;
const chain = (...fns) => (a, b) => {
  for (const fn of fns) {
    const d = fn(a, b);
    if (d) return d;
  }
  return 0;
};

export const SORTS = {
  expiry: { label: 'Ending soonest', compare: chain(bySoonest, byDiscount, byPrice, byName) },
  discount: { label: 'Biggest discount', compare: chain(byDiscount, bySoonest, byPrice, byName) },
  price_asc: { label: 'Price: low to high', compare: chain(byPrice, bySoonest, byName) },
  price_desc: { label: 'Price: high to low', compare: chain((a, b) => byPrice(b, a), bySoonest, byName) },
};

// Every word of the search has to appear in the item's name, category, vendor or market.
export function matchesSearch(p, term, marketName = '') {
  const words = String(term || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = [p.name, p.category, p.vendorName, marketName].map((v) => String(v || '')).join(' ').toLowerCase();
  return words.every((w) => hay.includes(w));
}

// Search → category counts (so the chips show what the search found) → category → sort.
export function browse(listings, { term = '', category = 'All', sort = 'expiry', marketNames = {} } = {}) {
  const searched = listings.filter((p) => matchesSearch(p, term, marketNames[p.hostMarketId]));
  const counts = { All: searched.length };
  CATEGORIES.forEach((c) => { counts[c] = 0; });
  searched.forEach((p) => { counts[p.category] = (counts[p.category] || 0) + 1; });
  const compare = (SORTS[sort] || SORTS.expiry).compare;
  const items = searched.filter((p) => category === 'All' || p.category === category).sort(compare);
  return { items, counts };
}

// Home page rails. "Last chance" = ends by tomorrow (70% off). "Picks" never repeat those: they
// come from the customer's favourite category (from their orders) or, failing that, are the
// biggest discounts still on the shelves.
export function homeRails({ listings, orders = [], limit = 8 }) {
  const { lastChance } = customerSuggestions({ orders: [], products: listings, limit });
  const taken = new Set(lastChance.map((p) => p.id));
  const rest = listings.filter((p) => !taken.has(p.id));
  const mine = customerSuggestions({ orders, products: rest, limit });
  const personal = Boolean(mine.favouriteCategory) && mine.picks.length > 0;
  const picks = personal
    ? mine.picks
    : rest.filter((p) => p.discountPercentage > 0).sort(chain(byDiscount, bySoonest)).slice(0, limit);
  return { lastChance, picks, personal, favouriteCategory: mine.favouriteCategory };
}

// The single best deal right now (biggest discount, then soonest), or null.
export function topDeal(listings) {
  return [...listings].filter((p) => p.discountPercentage > 0).sort(SORTS.discount.compare)[0] || null;
}

export function heroStats(listings) {
  return {
    deals: listings.length,
    units: listings.reduce((t, p) => t + (p.quantity || 0), 0),
    endingSoon: listings.filter((p) => p.daysLeft <= 1).length,
    maxDiscount: listings.reduce((m, p) => Math.max(m, p.discountPercentage || 0), 0),
  };
}

// "More at this market" on a product page: other items at the same Host Market (a cart holds one
// market's items), same category first, then the biggest discounts.
export function relatedListings(listings, product, limit = 4) {
  if (!product) return [];
  const sameCategory = (a, b) => (b.category === product.category) - (a.category === product.category);
  return listings
    .filter((p) => p.id !== product.id && p.hostMarketId === product.hostMarketId)
    .sort(chain(sameCategory, SORTS.discount.compare))
    .slice(0, limit);
}

// When the time-decay discount next goes up for this listing: { inDays, percent, price }, or null
// on the last day (already 70%) and for items without a valid date.
export function nextPriceDrop(p) {
  if (!p || typeof p.daysLeft !== 'number' || p.daysLeft < 0) return null;
  for (let d = p.daysLeft - 1; d >= 0; d -= 1) {
    const percent = discountForDaysLeft(d);
    if (percent > (p.discountPercentage || 0)) {
      return { inDays: p.daysLeft - d, percent, price: computeFinalPrice(p.approvedPrice, percent) };
    }
  }
  return null;
}
