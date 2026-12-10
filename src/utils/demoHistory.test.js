import { describe, it, expect } from 'vitest';
import { generateDemoHistory, mulberry32 } from './demoHistory';
import { discountForDaysLeft, computeFinalPrice } from './pricing';
import { malaysiaDateAfter } from './seedPlan';
import { round2 } from './ledger';

const NOW = new Date('2026-12-05T04:00:00Z'); // 12:00 in Malaysia
const CATALOGUE = [
  { name: 'Bread', category: 'Bakery', approvedPrice: 6.5, quantity: 12, expiryDays: 2, vendorId: 'v1', vendorName: 'Farm' },
  { name: 'Milk', category: 'Dairy', approvedPrice: 7.9, quantity: 18, expiryDays: 5, vendorId: 'v1', vendorName: 'Farm' },
  { name: 'Juice', category: 'Beverages', approvedPrice: 7.5, quantity: 20, expiryDays: 6, vendorId: 'v2', vendorName: 'Borneo' },
  { name: 'Kale', category: 'Fruits & Vegetables', approvedPrice: 4.5, quantity: 22, expiryDays: 3, vendorId: 'v2', vendorName: 'Borneo' },
  { name: 'Prawns', category: 'Meat & Seafood', approvedPrice: 28.5, quantity: 7, expiryDays: 2, vendorId: 'v3', vendorName: '' },
];
const MARKETS = [
  { id: 'm1', name: 'Market One', location: 'Lot 1', weight: 0.5 },
  { id: 'm2', name: 'Market Two', location: 'Lot 2', weight: 0.3 },
  { id: 'm3', name: 'Market Three', location: 'Lot 3', weight: 0.2 },
];
const CUSTOMERS = [{ id: 'realDemoCustomer', name: 'Customer User', weight: 4 }];

const run = (extra = {}) =>
  generateDemoHistory({ now: NOW, days: 60, catalogue: CATALOGUE, markets: MARKETS, customers: CUSTOMERS, rate: 0.15, seed: 11, stamp: 't', ...extra });

describe('mulberry32', () => {
  it('is deterministic and in [0, 1)', () => {
    const a = mulberry32(5); const b = mulberry32(5);
    for (let i = 0; i < 100; i++) {
      const x = a();
      expect(x).toBe(b());
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });
});

describe('generateDemoHistory', () => {
  const h = run();
  const todayStart = malaysiaDateAfter(0, NOW);
  const start = malaysiaDateAfter(-60, NOW);

  it('is repeatable for the same seed', () => {
    const again = run();
    expect(again.orders.length).toBe(h.orders.length);
    expect(again.sales.length).toBe(h.sales.length);
    expect(again.orders[0]).toEqual(h.orders[0]);
  });

  it('produces a realistic volume', () => {
    expect(h.orders.length).toBeGreaterThan(150);
    expect(h.orders.length).toBeLessThan(600);
    expect(h.batches.length).toBeGreaterThan(60);
  });

  it('flags every record as demo data', () => {
    expect(h.orders.every((o) => o.data.seed === true)).toBe(true);
    expect(h.sales.every((s) => s.data.seed === true)).toBe(true);
    expect(h.batches.every((b) => b.data.seed === true && b.data.history === true)).toBe(true);
  });

  it('keeps everything inside the window, before today, and completed', () => {
    for (const o of h.orders) {
      expect(o.data.createdAt >= start).toBe(true);
      expect(o.data.createdAt < todayStart).toBe(true);
      expect(o.data.status).toBe('completed');
    }
    expect(h.sales.every((s) => s.data.status === 'completed')).toBe(true);
  });

  it('never sells more than a batch had, and closes every batch', () => {
    const sold = {};
    for (const s of h.sales) sold[s.data.inventoryId] = (sold[s.data.inventoryId] || 0) + s.data.qty;
    for (const b of h.batches) {
      const left = b.data.initialQuantity - (sold[b.id] || 0);
      expect(left).toBeGreaterThanOrEqual(0);
      expect(b.data.quantity).toBe(left);
      expect(b.data.status).toBe(left === 0 ? 'sold_out' : 'expired');
      // The whole expiry day (still sellable at 70% off) is over before today.
      expect(b.data.expiryDate.getTime() + 86400000 <= todayStart.getTime()).toBe(true);
    }
  });

  it('sells only between listing and expiry, at the time-decay price for that day', () => {
    const batches = Object.fromEntries(h.batches.map((b) => [b.id, b.data]));
    const orders = Object.fromEntries(h.orders.map((o) => [o.id, o.data]));
    for (const s of h.sales) {
      const b = batches[s.data.inventoryId];
      const o = orders[s.data.orderId];
      expect(o.createdAt >= b.createdAt).toBe(true);
      expect(o.createdAt.getTime() < b.expiryDate.getTime() + 86400000).toBe(true);
      const daysLeft = Math.round((b.expiryDate - malaysiaDateAfter(0, o.createdAt)) / 86400000);
      expect(daysLeft).toBeGreaterThanOrEqual(0);
      expect(s.data.discountPercentage).toBe(discountForDaysLeft(daysLeft));
      expect(s.data.unitPrice).toBe(computeFinalPrice(b.approvedPrice, s.data.discountPercentage));
      expect(s.data.vendorId).toBe(b.vendorId);
      expect(s.data.hostMarketId).toBe(o.hostMarketId);
    }
  });

  it('keeps order totals, ledger lines and commission consistent', () => {
    const byOrder = {};
    for (const s of h.sales) (byOrder[s.data.orderId] ||= []).push(s.data);
    for (const o of h.orders) {
      const lines = byOrder[o.id];
      expect(lines.length).toBe(o.data.items.length);
      expect(round2(lines.reduce((t, l) => t + l.lineTotal, 0))).toBe(o.data.totalAmount);
      for (const l of lines) {
        expect(l.commissionRate).toBe(0.15);
        expect(round2(l.commissionAmount + l.netAmount)).toBe(l.lineTotal);
      }
    }
  });

  it('shows growth: the last fortnight is busier than the first', () => {
    const dayMs = 86400000;
    const first = h.orders.filter((o) => o.data.createdAt < new Date(start.getTime() + 15 * dayMs)).length;
    const last = h.orders.filter((o) => o.data.createdAt >= new Date(todayStart.getTime() - 15 * dayMs)).length;
    expect(last).toBeGreaterThan(first);
  });

  it('gives some orders to the real demo customer and the rest to pseudonymous demo customers', () => {
    const mine = h.orders.filter((o) => o.data.customerId === 'realDemoCustomer').length;
    expect(mine).toBeGreaterThan(5);
    const others = h.orders.filter((o) => o.data.customerId !== 'realDemoCustomer');
    expect(others.every((o) => o.data.customerId.startsWith('demo_customer_'))).toBe(true);
    expect(others.every((o) => o.data.customerEmail === '')).toBe(true);
  });

  it('uses every market', () => {
    const used = new Set(h.orders.map((o) => o.data.hostMarketId));
    expect(used).toEqual(new Set(['m1', 'm2', 'm3']));
  });

  it('gives distinct ids', () => {
    const ids = [...h.orders, ...h.sales, ...h.batches].map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
