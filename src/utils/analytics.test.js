import { describe, it, expect } from 'vitest';
import {
  myDayKey, periodRange, inRange, summarizeSales, pctChange, compareSales, dailySeries,
  rankBy, sellThrough, discountMix, hourlyCounts, stockRows, customerImpact, isClosedBatch,
} from './analytics';

const NOW = new Date('2026-12-05T04:00:00Z'); // 12:00, 5 Dec in Malaysia
const at = (iso) => new Date(iso);

const sale = (o) => ({
  orderId: 'o1', vendorId: 'v1', vendorName: 'Farm', hostMarketId: 'm1', inventoryId: 'i1', name: 'Bread',
  category: 'Bakery', qty: 1, unitPrice: 3, approvedPrice: 6, discountPercentage: 50, lineTotal: 3,
  commissionAmount: 0.45, netAmount: 2.55, createdAt: at('2026-12-04T10:00:00Z'), ...o,
});

describe('dates', () => {
  it('uses the Malaysia calendar day', () => {
    expect(myDayKey(at('2026-12-04T17:30:00Z'))).toBe('2026-12-05'); // 01:30 on 5 Dec in Malaysia
    expect(myDayKey(at('2026-12-04T15:30:00Z'))).toBe('2026-12-04');
  });
  it('builds the current and previous windows', () => {
    const r = periodRange(7, NOW);
    expect(myDayKey(r.start)).toBe('2026-11-29');
    expect(r.end).toEqual(NOW);
    expect(myDayKey(r.prevStart)).toBe('2026-11-22');
    expect(r.prevEnd).toEqual(r.start);
  });
  it('filters records by createdAt (Timestamp-like values too)', () => {
    const recs = [{ createdAt: at('2026-12-01T00:00:00Z') }, { createdAt: { seconds: Date.parse('2026-11-01T00:00:00Z') / 1000 } }];
    expect(inRange(recs, at('2026-11-20T00:00:00Z'), NOW)).toHaveLength(1);
  });
});

describe('summarizeSales', () => {
  it('adds GMV, commission, vendor net and units, and counts distinct orders', () => {
    const s = summarizeSales([sale(), sale({ orderId: 'o1', qty: 2, lineTotal: 6, commissionAmount: 0.9, netAmount: 5.1 }), sale({ orderId: 'o2' })]);
    expect(s).toMatchObject({ gmv: 12, commission: 1.8, net: 10.2, units: 4, orders: 2, aov: 6 });
    expect(s.savings).toBeCloseTo(12, 6); // (6 - 3) × 4 units
  });
  it('handles no sales', () => {
    expect(summarizeSales([])).toMatchObject({ gmv: 0, orders: 0, aov: 0 });
  });
});

describe('pctChange and compareSales', () => {
  it('returns null when there is nothing to compare with', () => {
    expect(pctChange(5, 0)).toBeNull();
    expect(pctChange(15, 10)).toBeCloseTo(0.5, 6);
  });
  it('compares the current window with the previous one', () => {
    const sales = [
      sale({ createdAt: at('2026-12-04T10:00:00Z'), lineTotal: 10 }),
      sale({ orderId: 'o9', createdAt: at('2026-11-25T10:00:00Z'), lineTotal: 5 }),
    ];
    const c = compareSales(sales, 7, NOW);
    expect(c.current.gmv).toBe(10);
    expect(c.previous.gmv).toBe(5);
    expect(c.delta.gmv).toBeCloseTo(1, 6);
  });
});

describe('dailySeries', () => {
  it('fills every day of the window, oldest first', () => {
    const series = dailySeries([sale(), sale({ createdAt: at('2026-12-02T10:00:00Z'), lineTotal: 4 })], {
      days: 5, now: NOW, value: (s) => s.lineTotal,
    });
    expect(series.map((d) => d.day)).toEqual(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
    expect(series.map((d) => d.value)).toEqual([0, 4, 0, 3, 0]);
    expect(series[0].label).toBe('1 Dec');
  });
});

describe('rankBy', () => {
  it('groups, sums and sorts descending with a limit', () => {
    const rows = rankBy([sale({ name: 'A', qty: 1 }), sale({ name: 'B', qty: 5 }), sale({ name: 'A', qty: 2 })],
      (s) => s.name, (s) => s.qty, { limit: 1 });
    expect(rows).toEqual([{ key: 'B', label: 'B', value: 5, count: 1 }]);
  });
  it('uses a label function', () => {
    const rows = rankBy([sale()], (s) => s.vendorId, (s) => s.lineTotal, { label: (s) => s.vendorName });
    expect(rows[0]).toMatchObject({ key: 'v1', label: 'Farm', value: 3 });
  });
});

describe('batches, sell-through and stock', () => {
  const inv = [
    { id: 'a', name: 'Bread', category: 'Bakery', initialQuantity: 10, quantity: 0, status: 'sold_out', expiryDate: at('2026-12-01T16:00:00Z') },
    { id: 'b', name: 'Juice', category: 'Beverages', initialQuantity: 10, quantity: 6, status: 'expired', expiryDate: at('2026-12-01T16:00:00Z') },
    { id: 'c', name: 'Milk', category: 'Dairy', initialQuantity: 8, quantity: 8, status: 'available', expiryDate: at('2026-12-04T16:00:00Z') }, // expires today
    { id: 'd', name: 'Rice', category: 'Others', quantity: 5, status: 'available', expiryDate: at('2026-12-20T16:00:00Z') }, // no initialQuantity
  ];
  it('knows which batches are over', () => {
    expect(inv.map((b) => isClosedBatch(b, NOW))).toEqual([true, true, false, false]);
  });
  it('computes sell-through and unsold units on closed batches only', () => {
    const rows = sellThrough(inv, (b) => b.category, NOW);
    expect(rows.find((r) => r.key === 'Bakery')).toMatchObject({ supplied: 10, sold: 10, unsold: 0, rate: 1 });
    expect(rows.find((r) => r.key === 'Beverages')).toMatchObject({ supplied: 10, sold: 4, unsold: 6, rate: 0.4 });
    expect(rows.find((r) => r.key === 'Dairy')).toBeUndefined();
  });
  it('builds stock rows with remaining, sold and risk', () => {
    const rows = stockRows(inv, NOW);
    const milk = rows.find((r) => r.id === 'c');
    expect(milk).toMatchObject({ initial: 8, remaining: 8, sold: 0, daysLeft: 0, state: 'expiring', atRisk: true });
    const rice = rows.find((r) => r.id === 'd');
    expect(rice).toMatchObject({ initial: 5, remaining: 5, sold: 0, state: 'on_sale', atRisk: false });
    expect(rows.find((r) => r.id === 'a').state).toBe('sold_out');
    expect(rows.find((r) => r.id === 'b').state).toBe('expired');
  });
});

describe('discountMix and hourlyCounts', () => {
  it('splits units by discount tier', () => {
    const mix = discountMix([sale({ discountPercentage: 70, qty: 3 }), sale({ discountPercentage: 20, qty: 1 })]);
    expect(mix.find((m) => m.tier === 70)).toMatchObject({ units: 3, share: 0.75 });
    expect(mix.map((m) => m.tier)).toEqual([0, 20, 40, 50, 70]);
  });
  it('counts records per Malaysia hour', () => {
    const counts = hourlyCounts([{ createdAt: at('2026-12-04T10:15:00Z') }, { createdAt: at('2026-12-04T10:45:00Z') }]);
    expect(counts).toHaveLength(24);
    expect(counts[18]).toEqual({ hour: 18, label: '6pm', count: 2 });
  });
});

describe('customerImpact', () => {
  it('sums spending, savings and items rescued from orders', () => {
    const orders = [
      { items: [{ qty: 2, approvedPrice: 6, discountedPrice: 3, category: 'Bakery' }], totalAmount: 6 },
      { items: [{ qty: 1, approvedPrice: 10, discountedPrice: 8, category: 'Dairy' }, { qty: 1, approvedPrice: 4, discountedPrice: 2, category: 'Bakery' }], totalAmount: 10 },
    ];
    expect(customerImpact(orders)).toEqual({ orders: 2, items: 4, spent: 16, saved: 10, favouriteCategory: 'Bakery' });
  });
  it('handles a new customer', () => {
    expect(customerImpact([])).toEqual({ orders: 0, items: 0, spent: 0, saved: 0, favouriteCategory: null });
  });
});
