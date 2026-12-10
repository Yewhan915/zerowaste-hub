import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { liveListings, browse, homeRails, topDeal, heroStats, relatedListings, nextPriceDrop, CATEGORIES } from './browse';

// 12:00 on 7 Dec 2026 in Malaysia. Expiry dates are calendar days in Malaysia time.
const NOW = new Date('2026-12-07T04:00:00Z');

const doc = (id, over = {}) => ({
  id, name: `Item ${id}`, category: 'Dairy', vendorName: 'Kedai Ah Seng', hostMarketId: 'm1',
  approvedPrice: 10, quantity: 5, status: 'available', expiryDate: '2026-12-20', ...over,
});

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW); });
afterEach(() => { vi.useRealTimers(); });

describe('liveListings', () => {
  it('prices each item by days left and keeps its fields', () => {
    const [today, tomorrow, twoDays, threeDays, fiveDays, later] = liveListings([
      doc('a', { expiryDate: '2026-12-07' }),
      doc('b', { expiryDate: '2026-12-08' }),
      doc('c', { expiryDate: '2026-12-09' }),
      doc('d', { expiryDate: '2026-12-10' }),
      doc('e', { expiryDate: '2026-12-12' }),
      doc('f', { expiryDate: '2026-12-20' }),
    ]);
    expect([today, tomorrow, twoDays, threeDays, fiveDays, later].map((p) => p.daysLeft)).toEqual([0, 1, 2, 3, 5, 13]);
    expect([today, tomorrow, twoDays, threeDays, fiveDays, later].map((p) => p.discountPercentage)).toEqual([70, 70, 50, 40, 20, 0]);
    expect(today.discountedPrice).toBe(3);
    expect(later.discountedPrice).toBe(10);
    expect(today.originalPrice).toBe(10);
    expect(today).toMatchObject({ id: 'a', name: 'Item a', vendorName: 'Kedai Ah Seng', hostMarketId: 'm1' });
  });

  it('leaves out expired, undated, sold-out and simulated history batches', () => {
    const out = liveListings([
      doc('ok'),
      doc('expired', { expiryDate: '2026-12-06' }),
      doc('undated', { expiryDate: 'not-a-date' }),
      doc('empty', { quantity: 0 }),
      doc('history', { history: true }),
    ]);
    expect(out.map((p) => p.id)).toEqual(['ok']);
  });

  it('accepts Firestore timestamps', () => {
    const ts = { toDate: () => new Date('2026-12-08T10:00:00+08:00') };
    expect(liveListings([doc('t', { expiryDate: ts })])[0].daysLeft).toBe(1);
  });
});

describe('browse', () => {
  // Built in beforeEach, after the clock is frozen at NOW. A describe body runs while the
  // tests are being collected, before any beforeEach, so it would price items by the real date.
  let items;
  beforeEach(() => {
    items = liveListings([
      doc('milk', { name: 'Fresh Milk 1L', category: 'Dairy', approvedPrice: 8, expiryDate: '2026-12-12' }),
      doc('bread', { name: 'Wholemeal Bread', category: 'Bakery', approvedPrice: 5, expiryDate: '2026-12-08', vendorName: 'Roti Sibu' }),
      doc('spinach', { name: 'Spinach', category: 'Fruits & Vegetables', approvedPrice: 4, expiryDate: '2026-12-09', hostMarketId: 'm2' }),
      doc('yoghurt', { name: 'Greek Yoghurt', category: 'Dairy', approvedPrice: 12, expiryDate: '2026-12-08' }),
    ]);
  });
  const marketNames = { m1: 'Sibu Central Market', m2: 'Bandong Market' };

  it('searches name, category, vendor and market name, word by word, ignoring case', () => {
    expect(browse(items, { term: 'MILK' }).items.map((p) => p.id)).toEqual(['milk']);
    expect(browse(items, { term: 'dairy' }).items.map((p) => p.id).sort()).toEqual(['milk', 'yoghurt']);
    expect(browse(items, { term: 'roti' }).items.map((p) => p.id)).toEqual(['bread']);
    expect(browse(items, { term: 'bandong', marketNames }).items.map((p) => p.id)).toEqual(['spinach']);
    expect(browse(items, { term: 'greek dairy' }).items.map((p) => p.id)).toEqual(['yoghurt']);
    expect(browse(items, { term: '  ' }).items).toHaveLength(4);
  });

  it('counts categories within the search, before the category filter', () => {
    const { items: shown, counts } = browse(items, { term: 'e', category: 'Dairy' });
    expect(shown.map((p) => p.id).sort()).toEqual(['milk', 'yoghurt']);
    expect(counts.All).toBe(4);
    expect(counts.Dairy).toBe(2);
    expect(counts.Bakery).toBe(1);
    expect(counts.Snacks).toBe(0);
    CATEGORIES.forEach((c) => expect(typeof counts[c]).toBe('number'));
  });

  it('sorts by ending soonest by default, then the other orders, without touching the input', () => {
    const before = items.map((p) => p.id);
    expect(browse(items).items.map((p) => p.id)).toEqual(['bread', 'yoghurt', 'spinach', 'milk']);
    expect(browse(items, { sort: 'discount' }).items.map((p) => p.id)).toEqual(['bread', 'yoghurt', 'spinach', 'milk']);
    expect(browse(items, { sort: 'price_asc' }).items.map((p) => p.discountedPrice)).toEqual([1.5, 2, 3.6, 6.4]);
    expect(browse(items, { sort: 'price_desc' }).items.map((p) => p.discountedPrice)).toEqual([6.4, 3.6, 2, 1.5]);
    expect(browse(items, { sort: 'nonsense' }).items.map((p) => p.id)).toEqual(['bread', 'yoghurt', 'spinach', 'milk']);
    expect(items.map((p) => p.id)).toEqual(before);
  });
});

describe('homeRails', () => {
  // Built in beforeEach for the same reason as in 'browse'.
  let items;
  beforeEach(() => {
    items = liveListings([
      doc('bread', { category: 'Bakery', expiryDate: '2026-12-08' }),
      doc('milk', { category: 'Dairy', expiryDate: '2026-12-09' }),
      doc('cheese', { category: 'Dairy', expiryDate: '2026-12-12' }),
      doc('juice', { category: 'Beverages', expiryDate: '2026-12-10' }),
      doc('rice', { category: 'Others', expiryDate: '2026-12-30' }),
    ]);
  });
  const dairyOrder = { totalAmount: 9, items: [{ category: 'Dairy', qty: 3, approvedPrice: 5, discountedPrice: 3 }] };

  it('puts items ending by tomorrow in last chance and never repeats them in picks', () => {
    const rails = homeRails({ listings: items, orders: [] });
    expect(rails.lastChance.map((p) => p.id)).toEqual(['bread']);
    expect(rails.picks.map((p) => p.id)).not.toContain('bread');
  });

  it('picks from the customer’s favourite category', () => {
    const rails = homeRails({ listings: items, orders: [dairyOrder] });
    expect(rails.personal).toBe(true);
    expect(rails.favouriteCategory).toBe('Dairy');
    expect(rails.picks.map((p) => p.id)).toEqual(['milk', 'cheese']);
  });

  it('falls back to the biggest discounts, full-price items left out', () => {
    const fresh = homeRails({ listings: items, orders: [] });
    expect(fresh.personal).toBe(false);
    expect(fresh.picks.map((p) => p.id)).toEqual(['milk', 'juice', 'cheese']);
    const bakeryFan = homeRails({ listings: items, orders: [{ items: [{ category: 'Bakery', qty: 2 }] }] });
    expect(bakeryFan.personal).toBe(false);
    expect(bakeryFan.picks.map((p) => p.id)).toEqual(['milk', 'juice', 'cheese']);
  });

  it('respects the limit', () => {
    expect(homeRails({ listings: items, orders: [], limit: 2 }).picks).toHaveLength(2);
  });
});

describe('topDeal and heroStats', () => {
  it('picks the biggest discount, soonest first, or nothing when nothing is discounted', () => {
    const items = liveListings([
      doc('a', { expiryDate: '2026-12-09' }),
      doc('b', { expiryDate: '2026-12-08' }),
      doc('c', { expiryDate: '2026-12-07' }),
    ]);
    expect(topDeal(items).id).toBe('c');
    expect(topDeal(liveListings([doc('full')]))).toBeNull();
    expect(topDeal([])).toBeNull();
  });

  it('summarises what is on sale', () => {
    const items = liveListings([
      doc('a', { expiryDate: '2026-12-07', quantity: 2 }),
      doc('b', { expiryDate: '2026-12-08', quantity: 3 }),
      doc('c', { expiryDate: '2026-12-12', quantity: 4 }),
      doc('d', { expiryDate: '2026-12-25', quantity: 1 }),
    ]);
    expect(heroStats(items)).toEqual({ deals: 4, units: 10, endingSoon: 2, maxDiscount: 70 });
    expect(heroStats([])).toEqual({ deals: 0, units: 0, endingSoon: 0, maxDiscount: 0 });
  });
});

describe('relatedListings', () => {
  // Built in beforeEach for the same reason as in 'browse'.
  let items;
  let milk;
  beforeEach(() => {
    items = liveListings([
      doc('milk', { category: 'Dairy', expiryDate: '2026-12-12' }),
      doc('cheese', { category: 'Dairy', expiryDate: '2026-12-09' }),
      doc('butter', { category: 'Dairy', expiryDate: '2026-12-20' }),
      doc('bread', { category: 'Bakery', expiryDate: '2026-12-08' }),
      doc('juice', { category: 'Beverages', expiryDate: '2026-12-10' }),
      doc('elsewhere', { category: 'Dairy', expiryDate: '2026-12-08', hostMarketId: 'm2' }),
    ]);
    milk = items.find((p) => p.id === 'milk');
  });

  it('suggests other items at the same market, same category first, then by discount', () => {
    expect(relatedListings(items, milk).map((p) => p.id)).toEqual(['cheese', 'butter', 'bread', 'juice']);
  });

  it('respects the limit and copes with a missing product', () => {
    expect(relatedListings(items, milk, 2).map((p) => p.id)).toEqual(['cheese', 'butter']);
    expect(relatedListings(items, null)).toEqual([]);
  });
});

describe('nextPriceDrop', () => {
  const at = (expiryDate) => liveListings([doc('x', { expiryDate })])[0];

  it('finds the next day the discount goes up, and that day’s price', () => {
    expect(nextPriceDrop(at('2026-12-12'))).toEqual({ inDays: 2, percent: 40, price: 6 });
    expect(nextPriceDrop(at('2026-12-09'))).toEqual({ inDays: 1, percent: 70, price: 3 });
    expect(nextPriceDrop(at('2026-12-17'))).toEqual({ inDays: 3, percent: 20, price: 8 });
  });

  it('returns null on the last day, for undated items and for nothing', () => {
    expect(nextPriceDrop(at('2026-12-08'))).toBeNull();
    expect(nextPriceDrop(at('2026-12-07'))).toBeNull();
    expect(nextPriceDrop({ daysLeft: null, approvedPrice: 10, discountPercentage: 0 })).toBeNull();
    expect(nextPriceDrop(null)).toBeNull();
  });
});
