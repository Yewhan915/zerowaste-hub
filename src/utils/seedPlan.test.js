import { describe, it, expect } from 'vitest';
import { malaysiaDateAfter, buildSeedInventory, isSeedInventory, assignSeedMarket, assignSeedVendor, withVendorNames } from './seedPlan';
import { calculateDiscount } from './pricing';

const ITEMS = [
  { name: 'Milk', approvedPrice: 10, quantity: 5, expiryDays: 0, hostMarketId: 'm1' },
  { name: 'Bread', approvedPrice: 10, quantity: 5, expiryDays: 1, hostMarketId: 'm1' },
  { name: 'Eggs', approvedPrice: 10, quantity: 5, expiryDays: 2, hostMarketId: 'm2' },
  { name: 'Juice', approvedPrice: 10, quantity: 5, expiryDays: 3, hostMarketId: 'm2' },
  { name: 'Nuts', approvedPrice: 10, quantity: 5, expiryDays: 6, hostMarketId: 'm2' },
  { name: 'Rice', approvedPrice: 10, quantity: 5, expiryDays: 10, hostMarketId: 'm2' },
];

describe('malaysiaDateAfter', () => {
  it('returns Malaysia midnight N days after the Malaysia calendar date of now', () => {
    // 12 Nov 2026 23:30 in Malaysia = 12 Nov 15:30 UTC
    const now = new Date('2026-11-12T15:30:00Z');
    expect(malaysiaDateAfter(0, now).toISOString()).toBe('2026-11-11T16:00:00.000Z');
    expect(malaysiaDateAfter(3, now).toISOString()).toBe('2026-11-14T16:00:00.000Z');
  });

  it('uses the Malaysia date even when UTC is still the previous day', () => {
    // 13 Nov 2026 00:30 in Malaysia = 12 Nov 16:30 UTC
    const now = new Date('2026-11-12T16:30:00Z');
    expect(malaysiaDateAfter(0, now).toISOString()).toBe('2026-11-12T16:00:00.000Z');
  });
});

describe('buildSeedInventory', () => {
  it('sets every expiry date relative to the given day', () => {
    const now = new Date('2026-11-12T04:00:00Z');
    const built = buildSeedInventory(ITEMS, now);
    expect(built.map((b) => b.expiryDate.toISOString())).toEqual([
      '2026-11-11T16:00:00.000Z',
      '2026-11-12T16:00:00.000Z',
      '2026-11-13T16:00:00.000Z',
      '2026-11-14T16:00:00.000Z',
      '2026-11-17T16:00:00.000Z',
      '2026-11-21T16:00:00.000Z',
    ]);
  });

  it('stores the same discount the storefront computes from the expiry date', () => {
    const built = buildSeedInventory(ITEMS, new Date());
    for (const b of built) {
      const live = calculateDiscount(b.expiryDate);
      expect(live.status).not.toBe('expired');
      expect(b.discountPercentage).toBe(live.discountPercentage);
      expect(b.discountedPrice).toBe(+(10 * (1 - live.discountPercentage / 100)).toFixed(2));
    }
  });

  it('marks every item as available seed data and drops expiryDays', () => {
    const built = buildSeedInventory(ITEMS, new Date('2026-11-12T04:00:00Z'));
    for (const b of built) {
      expect(b.seed).toBe(true);
      expect(b.status).toBe('available');
      expect(b.submissionId.startsWith('seed_')).toBe(true);
      expect(b).not.toHaveProperty('expiryDays');
    }
    expect(new Set(built.map((b) => b.submissionId)).size).toBe(ITEMS.length);
  });
});

describe('isSeedInventory', () => {
  it('recognises new and legacy seed items', () => {
    expect(isSeedInventory({ seed: true })).toBe(true);
    expect(isSeedInventory({ submissionId: 'seed_1730000000000_4' })).toBe(true);
  });

  it('never matches real approved items', () => {
    expect(isSeedInventory({ submissionId: 'caQcBSYNXVVFw4V1kxA2' })).toBe(false);
    expect(isSeedInventory({ submissionId: 'zZz9abc' })).toBe(false); // sorts after "seed_"
    expect(isSeedInventory({ submissionId: 'sf1abc' })).toBe(false);
    expect(isSeedInventory({})).toBe(false);
  });
});

describe('assignSeedMarket', () => {
  const items = [
    { name: 'A', hostMarketId: 'demo_market_kuching', pickupLocation: 'Kuching' },
    { name: 'B', hostMarketId: 'demo_market_tabuan', pickupLocation: 'Tabuan' },
  ];

  it('moves every item to the signed-in demo market and its pickup address', () => {
    const out = assignSeedMarket(items, { id: 'uid123', location: 'FYP2 Demo Pickup Counter' });
    expect(out.map((i) => i.hostMarketId)).toEqual(['uid123', 'uid123']);
    expect(out.map((i) => i.pickupLocation)).toEqual(['FYP2 Demo Pickup Counter', 'FYP2 Demo Pickup Counter']);
    expect(out[0].name).toBe('A');
  });

  it('keeps the original markets when no usable market is given', () => {
    expect(assignSeedMarket(items, null)).toEqual(items);
    expect(assignSeedMarket(items, { id: 'uid123', location: '  ' })).toEqual(items);
  });

  it('does not change the input array', () => {
    assignSeedMarket(items, { id: 'uid123', location: 'X' });
    expect(items[0].hostMarketId).toBe('demo_market_kuching');
  });
});

describe('assignSeedVendor', () => {
  const items = [
    { name: 'A', vendorId: 'v1' }, { name: 'B', vendorId: 'v2' }, { name: 'C', vendorId: 'v1' },
    { name: 'D', vendorId: 'v2' }, { name: 'E', vendorId: 'v1' }, { name: 'F', vendorId: 'v2' },
  ];
  it('gives every third item to the demo vendor account', () => {
    const out = assignSeedVendor(items, { id: 'me', name: 'My Farm' });
    expect(out.map((i) => i.vendorId)).toEqual(['me', 'v2', 'v1', 'me', 'v1', 'v2']);
    expect(out[0].vendorName).toBe('My Farm');
  });
  it('leaves items unchanged without a vendor account', () => {
    expect(assignSeedVendor(items, null)).toBe(items);
  });
});

describe('withVendorNames', () => {
  it('copies each vendor business name onto its items', () => {
    const out = withVendorNames([{ vendorId: 'v1' }, { vendorId: 'x' }], [{ id: 'v1', businessName: 'Farm' }]);
    expect(out).toEqual([{ vendorId: 'v1', vendorName: 'Farm' }, { vendorId: 'x', vendorName: '' }]);
  });
});
