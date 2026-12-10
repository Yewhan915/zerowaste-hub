import { describe, it, expect } from 'vitest';
import { adminInsights, vendorInsights, marketInsights, customerSuggestions } from './recommendations';

const NOW = new Date('2026-12-05T04:00:00Z'); // 12:00 Malaysia
const daysAgo = (n, hourUtc = 10) => new Date(Date.UTC(2026, 11, 5 - n, hourUtc));
const ids = (list) => list.map((i) => i.id);
// Malaysia midnight at the start of the given December date (how expiry dates are stored).
const myMidnight = (dec) => new Date(Date.UTC(2026, 11, dec - 1, 16));

function sale(o) {
  return {
    orderId: 'o1', vendorId: 'v1', vendorName: 'Farm', hostMarketId: 'm1', name: 'Bread', category: 'Bakery',
    qty: 1, unitPrice: 3, approvedPrice: 6, discountPercentage: 50, lineTotal: 3, commissionRate: 0.15,
    commissionAmount: 0.45, netAmount: 2.55, createdAt: daysAgo(2), ...o,
  };
}
function batch(o) {
  return {
    id: 'b', name: 'Bread', category: 'Bakery', vendorId: 'v1', initialQuantity: 20, quantity: 0,
    status: 'sold_out', expiryDate: myMidnight(3), createdAt: daysAgo(5), ...o,
  };
}

describe('adminInsights', () => {
  it('reports how much of the fixed costs the commission covers, with the break-even volume', () => {
    const sales = Array.from({ length: 10 }, (_, i) => sale({ orderId: `o${i}`, lineTotal: 20, commissionAmount: 3, createdAt: daysAgo(i + 1) }));
    const out = adminInsights({ sales, inventory: [], now: NOW, fixedCosts: 300, rate: 0.15 });
    const be = out.find((i) => i.id === 'break-even');
    expect(be.title).toContain('10%'); // RM30 of RM300
    expect(be.tone).toBe('warn');
    expect(be.detail).toContain('3.3 orders a day'); // 300 / 0.15 / RM20 / 30 days
  });

  it('marks break-even as good when commission exceeds fixed costs', () => {
    const sales = [sale({ commissionAmount: 500, lineTotal: 3000 })];
    const out = adminInsights({ sales, inventory: [], now: NOW, fixedCosts: 300, rate: 0.15 });
    expect(out.find((i) => i.id === 'break-even').tone).toBe('good');
  });

  it('flags the category where demand outruns supply and the one with the most waste', () => {
    const inventory = [
      batch({ id: 'b1', category: 'Bakery', initialQuantity: 30, quantity: 0 }),
      batch({ id: 'b2', category: 'Beverages', initialQuantity: 40, quantity: 24, status: 'expired' }),
      batch({ id: 'b3', category: 'Dairy', initialQuantity: 30, quantity: 9, status: 'expired' }),
    ];
    const out = adminInsights({ sales: [sale()], inventory, now: NOW, fixedCosts: 300, rate: 0.15 });
    const gap = out.find((i) => i.id === 'supply-gap');
    const waste = out.find((i) => i.id === 'waste-hotspot');
    expect(gap.title).toContain('Bakery');
    expect(waste.title).toContain('Beverages');
    expect(waste.detail).toContain('24 units');
  });

  it('never asks to recruit supply for the catch-all Others category', () => {
    const inventory = [
      batch({ id: 'b1', category: 'Others', initialQuantity: 30, quantity: 0 }),
      batch({ id: 'b2', category: 'Bakery', initialQuantity: 30, quantity: 1 }),
      batch({ id: 'b3', category: 'Dairy', initialQuantity: 30, quantity: 20, status: 'expired' }),
    ];
    const out = adminInsights({ sales: [sale()], inventory, now: NOW, fixedCosts: 300, rate: 0.15 });
    expect(out.find((i) => i.id === 'supply-gap').title).toBe('Recruit more Bakery supply');
  });

  it('ignores tiny samples when judging categories', () => {
    const inventory = [batch({ initialQuantity: 3, quantity: 0 })];
    const out = adminInsights({ sales: [sale()], inventory, now: NOW, fixedCosts: 300, rate: 0.15 });
    expect(out.find((i) => i.id === 'supply-gap')).toBeUndefined();
  });

  it('warns when one vendor dominates GMV', () => {
    const sales = [sale({ vendorId: 'v1', lineTotal: 80 }), sale({ orderId: 'o2', vendorId: 'v2', vendorName: 'Other', lineTotal: 20 })];
    const out = adminInsights({ sales, inventory: [], now: NOW, fixedCosts: 300, rate: 0.15 });
    expect(out.find((i) => i.id === 'vendor-concentration').title).toContain('Farm');
  });

  it('notes reliance on last-day discounts', () => {
    const sales = [sale({ discountPercentage: 70, qty: 6 }), sale({ orderId: 'o2', discountPercentage: 20, qty: 2 })];
    const out = adminInsights({ sales, inventory: [], now: NOW, fixedCosts: 300, rate: 0.15 });
    expect(out.find((i) => i.id === 'last-day').title).toContain('75%');
  });

  it('reports GMV growth against the previous 30 days', () => {
    const sales = [sale({ lineTotal: 30, createdAt: daysAgo(3) }), sale({ orderId: 'o2', lineTotal: 10, createdAt: daysAgo(40) })];
    const out = adminInsights({ sales, inventory: [], now: NOW, fixedCosts: 300, rate: 0.15 });
    const g = out.find((i) => i.id === 'growth');
    expect(g.tone).toBe('good');
    expect(g.title).toContain('200%');
  });

  it('puts actions and warnings before good news', () => {
    const sales = [sale({ commissionAmount: 500, lineTotal: 3000 })];
    const inventory = [batch({ category: 'Beverages', initialQuantity: 40, quantity: 30, status: 'expired' })];
    const out = adminInsights({ sales, inventory, now: NOW, fixedCosts: 300, rate: 0.15 });
    const order = out.map((i) => i.tone);
    expect(order.indexOf('good')).toBeGreaterThan(order.indexOf('warn'));
  });
});

describe('vendorInsights', () => {
  const current = [
    { id: 'c1', name: 'Milk', category: 'Dairy', initialQuantity: 10, quantity: 4, status: 'available', expiryDate: myMidnight(6) }, // expires tomorrow
    { id: 'c2', name: 'Rice', category: 'Others', initialQuantity: 10, quantity: 10, status: 'available', expiryDate: myMidnight(15) },
  ];
  const past = [
    batch({ id: 'p1', name: 'Kaya Bun', initialQuantity: 12, quantity: 0, history: true }),
    batch({ id: 'p2', name: 'Orange Juice', category: 'Beverages', initialQuantity: 20, quantity: 13, status: 'expired', history: true }),
  ];

  it('lists stock that expires by tomorrow', () => {
    const out = vendorInsights({ sales: [], inventory: [...current, ...past], now: NOW });
    const risk = out.find((i) => i.id === 'at-risk');
    expect(risk.tone).toBe('action');
    expect(risk.title).toContain('4 units');
    expect(risk.detail).toContain('Milk');
  });

  it('names the best and slowest sellers from finished batches', () => {
    const out = vendorInsights({ sales: [sale()], inventory: [...current, ...past], now: NOW });
    expect(out.find((i) => i.id === 'best-seller').title).toContain('Kaya Bun');
    const slow = out.find((i) => i.id === 'slow-mover');
    expect(slow.title).toContain('Orange Juice');
    expect(slow.detail).toContain('35%');
  });

  it('summarises the payout after commission', () => {
    const out = vendorInsights({ sales: [sale({ lineTotal: 10, commissionAmount: 1.5, netAmount: 8.5 })], inventory: [], now: NOW });
    const p = out.find((i) => i.id === 'payout');
    expect(p.title).toContain('RM\u00a08.50');
    expect(p.detail).toContain('RM\u00a01.50');
  });

  it('guides a vendor with no sales yet', () => {
    const out = vendorInsights({ sales: [], inventory: [], now: NOW });
    expect(out.map((i) => i.id)).toContain('get-started');
  });
});

describe('marketInsights', () => {
  const orders = [
    { id: 'a', status: 'pending', createdAt: daysAgo(0, 2) },
    { id: 'b', status: 'ready', createdAt: daysAgo(0, 3) },
    ...Array.from({ length: 8 }, (_, i) => ({ id: `h${i}`, status: 'completed', items: [{ category: 'Bakery', qty: 1 }], createdAt: daysAgo(i + 1, 10) })), // 6pm
    { id: 'x', status: 'completed', items: [{ category: 'Dairy', qty: 1 }], createdAt: daysAgo(3, 2) }, // 10am
  ];
  const inventory = [
    { id: 'i1', name: 'Bread', initialQuantity: 5, quantity: 2, status: 'available', expiryDate: myMidnight(5) }, // expires today
  ];
  const submissions = [{ id: 's1', status: 'pending', createdAt: new Date(NOW.getTime() - 30 * 3600_000) }];

  it('lists orders to prepare and items expiring', () => {
    const out = marketInsights({ orders, inventory, submissions, now: NOW });
    expect(out.find((i) => i.id === 'pickups').title).toContain('2 orders');
    expect(out.find((i) => i.id === 'expiring').detail).toContain('Bread');
    expect(out.find((i) => i.id === 'reviews').title).toContain('1 submission');
  });

  it('finds the busiest two-hour window', () => {
    const out = marketInsights({ orders, inventory: [], submissions: [], now: NOW });
    expect(out.find((i) => i.id === 'peak-hours').title).toContain('6pm');
  });

  it('names the best-selling category', () => {
    const out = marketInsights({ orders, inventory: [], submissions: [], now: NOW });
    expect(out.find((i) => i.id === 'top-category').title).toContain('Bakery');
  });

  it('names a real category, not the catch-all Others', () => {
    const withOthers = [...orders, ...Array.from({ length: 12 }, (_, i) => ({ id: `z${i}`, status: 'completed', items: [{ category: 'Others', qty: 1 }], createdAt: daysAgo(i + 1, 10) }))];
    const out = marketInsights({ orders: withOthers, inventory: [], submissions: [], now: NOW });
    expect(out.find((i) => i.id === 'top-category').title).toBe('Bakery is your best-selling category');
  });

  it('warns when nothing is on sale', () => {
    const out = marketInsights({ orders: [], inventory: [], submissions: [], now: NOW });
    expect(out.find((i) => i.id === 'no-stock')).toBeDefined();
  });
});

describe('customerSuggestions', () => {
  const products = [
    { id: 'p1', category: 'Bakery', discountPercentage: 40, daysLeft: 3 },
    { id: 'p2', category: 'Bakery', discountPercentage: 70, daysLeft: 1 },
    { id: 'p3', category: 'Dairy', discountPercentage: 70, daysLeft: 0 },
    { id: 'p4', category: 'Dairy', discountPercentage: 20, daysLeft: 6 },
  ];
  it('suggests deals in the favourite category, biggest discount first', () => {
    const orders = [{ items: [{ category: 'Bakery', qty: 3 }], totalAmount: 5 }];
    const s = customerSuggestions({ orders, products });
    expect(s.favouriteCategory).toBe('Bakery');
    expect(ids(s.picks)).toEqual(['p2', 'p1']);
    expect(ids(s.lastChance)).toEqual(['p3', 'p2']);
  });
  it('falls back to the best deals overall for a new customer', () => {
    const s = customerSuggestions({ orders: [], products, limit: 2 });
    expect(s.favouriteCategory).toBeNull();
    expect(ids(s.picks)).toEqual(['p3', 'p2']);
  });
});

describe('adminInsights over other windows', () => {
  it('scales a 7-day window to a month before comparing with monthly costs', () => {
    const sales = [sale({ commissionAmount: 70, lineTotal: 466.67, createdAt: daysAgo(2) })];
    const out = adminInsights({ sales, inventory: [], now: NOW, fixedCosts: 300, rate: 0.15, days: 7 });
    const be = out.find((i) => i.id === 'break-even');
    expect(be.title).toContain('100%'); // 70 × 30 / 7 = 300
    expect(be.detail).toContain('a month');
  });
});
