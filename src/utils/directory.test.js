import { describe, it, expect } from 'vitest';
import { vendorDirectory, marketDirectory, userDirectory } from './directory';

// 12:00 on 7 Dec 2026 in Malaysia.
const NOW = new Date('2026-12-07T04:00:00Z');
const daysAgo = (n) => new Date(NOW.getTime() - n * 86_400_000);

describe('vendorDirectory', () => {
  const vendors = [
    { id: 'v1', businessName: 'Kedai Roti', ownerName: 'Ali', status: 'active' },
    { id: 'v2', ownerName: 'Mei' },
    { id: 'v3' },
  ];
  const submissions = [
    ...['approved', 'approved', 'approved', 'rejected', 'pending', 'pending'].map((status) => ({ vendorId: 'v1', status })),
    { vendorId: 'v2', status: 'pending' },
    { vendorId: 'gone', status: 'approved' },
  ];
  const inventory = [
    { vendorId: 'v1', initialQuantity: 10, quantity: 0, status: 'sold_out', expiryDate: '2026-12-10' },
    { vendorId: 'v1', initialQuantity: 10, quantity: 4, status: 'available', expiryDate: '2026-12-05' },
    { vendorId: 'v1', initialQuantity: 8, quantity: 8, status: 'available', expiryDate: '2026-12-20' },
    { vendorId: 'v1', quantity: 5, status: 'available', expiryDate: '2026-12-20' },
  ];
  const sales = [
    { vendorId: 'v1', qty: 3, lineTotal: 9, netAmount: 7.65, createdAt: daysAgo(3) },
    { vendorId: 'v1', qty: 2, lineTotal: 5.5, netAmount: 4.68, createdAt: daysAgo(1) },
    { vendorId: 'v2', qty: 10, lineTotal: 30, netAmount: 25.5, createdAt: daysAgo(2) },
  ];
  const rows = vendorDirectory({ vendors, submissions, inventory, sales, now: NOW });
  const v1 = rows.find((r) => r.id === 'v1');

  it('lists every vendor, best seller first', () => {
    expect(rows.map((r) => r.id)).toEqual(['v2', 'v1', 'v3']);
  });

  it('counts submissions and the approval rate over decided ones only', () => {
    expect(v1).toMatchObject({ submitted: 6, pending: 2, approved: 3, rejected: 1, approvalRate: 0.75 });
    expect(rows.find((r) => r.id === 'v2').approvalRate).toBeNull();
  });

  it('adds supply, sales and sell-through over finished batches', () => {
    expect(v1).toMatchObject({ unitsListed: 33, unitsSold: 5, gmv: 14.5, payout: 12.33, sellThrough: 0.8 });
    expect(v1.lastSaleAt).toEqual(daysAgo(1));
  });

  it('fills names, status and empty figures for quiet vendors', () => {
    expect(v1.name).toBe('Kedai Roti');
    expect(rows.find((r) => r.id === 'v2')).toMatchObject({ name: 'Mei', status: 'active', unitsListed: 0, sellThrough: null });
    expect(rows.find((r) => r.id === 'v3')).toMatchObject({
      name: 'Unnamed vendor', submitted: 0, unitsSold: 0, gmv: 0, payout: 0, lastSaleAt: null,
    });
  });
});

describe('marketDirectory', () => {
  const markets = [
    { id: 'm1', name: 'Sibu Central', location: 'Jalan Market', status: 'active' },
    { id: 'm2', name: 'Pasar Bandong', location: '   ', status: 'suspended' },
    { id: 'm3', name: 'New Market' },
  ];
  const inventory = [
    { hostMarketId: 'm1', status: 'available', quantity: 5, expiryDate: '2026-12-07' },
    { hostMarketId: 'm1', status: 'available', quantity: 0, expiryDate: '2026-12-09' },
    { hostMarketId: 'm1', status: 'available', quantity: 3, expiryDate: '2026-12-06' },
    { hostMarketId: 'm1', status: 'sold_out', quantity: 0, expiryDate: '2026-12-09' },
    { hostMarketId: 'm1', status: 'available', quantity: 4, expiryDate: '2026-12-12', history: true },
    { hostMarketId: 'm1', status: 'available', quantity: 2, expiryDate: '2026-12-12' },
    { hostMarketId: 'm2', status: 'available', quantity: 6, expiryDate: '2026-12-10' },
  ];
  const orders = [
    ...['pending', 'preparing', 'ready', 'completed', 'completed'].map((status, i) => ({ hostMarketId: 'm1', status, createdAt: daysAgo(i + 1) })),
    { hostMarketId: 'm2', status: 'completed', createdAt: daysAgo(9) },
  ];
  const sales = [
    { hostMarketId: 'm1', lineTotal: 20, commissionAmount: 3 },
    { hostMarketId: 'm1', lineTotal: 10, commissionAmount: 1.5 },
    { hostMarketId: 'm2', lineTotal: 50, commissionAmount: 7.5 },
  ];
  const rows = marketDirectory({ markets, inventory, orders, sales, now: NOW });
  const m1 = rows.find((r) => r.id === 'm1');

  it('lists every market, biggest sales first', () => {
    expect(rows.map((r) => r.id)).toEqual(['m2', 'm1', 'm3']);
  });

  it('counts only stock that customers can still buy', () => {
    expect(m1).toMatchObject({ liveItems: 2, liveUnits: 7 });
    expect(rows.find((r) => r.id === 'm2')).toMatchObject({ liveItems: 1, liveUnits: 6 });
  });

  it('counts open, ready and all orders, with sales and commission', () => {
    expect(m1).toMatchObject({ openOrders: 3, readyOrders: 1, orders: 5, gmv: 30, commission: 4.5 });
    expect(m1.lastOrderAt).toEqual(daysAgo(1));
  });

  it('flags a missing pickup address and defaults the status', () => {
    expect(m1.hasAddress).toBe(true);
    expect(rows.find((r) => r.id === 'm2')).toMatchObject({ hasAddress: false, status: 'suspended' });
    expect(rows.find((r) => r.id === 'm3')).toMatchObject({ hasAddress: false, status: 'active', orders: 0, gmv: 0, lastOrderAt: null });
  });
});

describe('userDirectory', () => {
  const users = [
    { id: 'c1', name: 'Aisyah', role: 'customer', createdAt: daysAgo(2) },
    { id: 'c2', name: 'Ben', role: 'customer', createdAt: daysAgo(40) },
    { id: 'c3', name: 'Chong', role: 'customer', createdAt: daysAgo(8) },
    { id: 'v1', name: 'Kedai Roti', role: 'vendor', createdAt: daysAgo(10) },
    { id: 'm1', name: 'Sibu Central', role: 'host_market', createdAt: daysAgo(1) },
    { id: 'a1', name: 'Admin', role: 'admin' },
  ];
  const orders = [
    { customerId: 'c1', hostMarketId: 'm1', createdAt: daysAgo(1) },
    { customerId: 'c1', hostMarketId: 'm1', createdAt: daysAgo(5) },
    { customerId: 'c2', hostMarketId: 'm1', createdAt: daysAgo(35) },
    { customerId: 'ghost', hostMarketId: 'm1', createdAt: daysAgo(3) },
  ];
  const sales = [
    { vendorId: 'v1', qty: 4, createdAt: daysAgo(2) },
    { vendorId: 'v1', qty: 3, createdAt: daysAgo(9) },
  ];
  const { rows, summary } = userDirectory({ users, orders, sales, now: NOW });
  const row = (id) => rows.find((r) => r.id === id);

  it('summarises accounts by role, new sign-ups and active customers', () => {
    expect(summary).toEqual({
      total: 6,
      byRole: { customer: 3, vendor: 1, host_market: 1, admin: 1 },
      newThisWeek: 2,
      activeCustomers: 1,
    });
  });

  it('lists the newest accounts first, undated ones last', () => {
    expect(rows.map((r) => r.id)).toEqual(['m1', 'c1', 'c3', 'v1', 'c2', 'a1']);
    expect(row('c1').isNew).toBe(true);
    expect(row('c3').isNew).toBe(false);
    expect(row('a1')).toMatchObject({ joinedAt: null, isNew: false });
  });

  it('describes what each kind of account has done', () => {
    expect(row('c1').activity).toEqual({ count: 2, label: 'orders placed', lastAt: daysAgo(1) });
    expect(row('v1').activity).toEqual({ count: 7, label: 'units sold', lastAt: daysAgo(2) });
    expect(row('m1').activity).toEqual({ count: 4, label: 'orders handled', lastAt: daysAgo(1) });
    expect(row('c3').activity).toEqual({ count: 0, label: 'orders placed', lastAt: null });
    expect(row('a1').activity).toBeNull();
  });
});
