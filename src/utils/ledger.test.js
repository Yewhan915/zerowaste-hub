import { describe, it, expect } from 'vitest';
import { round2, saleId, commissionSplit, buildSaleLines, resolveCommissionRate } from './ledger';

describe('round2', () => {
  it('rounds to sen', () => {
    expect(round2(3 * 2.35)).toBe(7.05);
    expect(round2(1.005)).toBe(1.01);
    expect(round2(0)).toBe(0);
  });
});

describe('saleId', () => {
  it('is orderId_lineIndex (matches firestore.rules)', () => {
    expect(saleId('abc', 0)).toBe('abc_0');
    expect(saleId('abc', 12)).toBe('abc_12');
  });
});

describe('commissionSplit', () => {
  it('splits a line into commission and vendor net', () => {
    expect(commissionSplit(10, 0.15)).toEqual({ commissionAmount: 1.5, netAmount: 8.5 });
  });
  it('rounds commission to sen and keeps net + commission = line total', () => {
    const { commissionAmount, netAmount } = commissionSplit(7.05, 0.15);
    expect(commissionAmount).toBe(1.06);
    expect(round2(commissionAmount + netAmount)).toBe(7.05);
  });
  it('stays within the 1 sen tolerance the rules allow', () => {
    for (let cents = 1; cents < 5000; cents += 37) {
      const total = cents / 100;
      for (const rate of [0.1, 0.12, 0.15, 0.175, 0.2, 0.25]) {
        const { commissionAmount, netAmount } = commissionSplit(total, rate);
        expect(Math.abs(commissionAmount - total * rate)).toBeLessThan(0.01);
        expect(Math.abs(netAmount - (total - commissionAmount))).toBeLessThan(0.01);
      }
    }
  });
});

describe('resolveCommissionRate', () => {
  it('uses the saved rate', () => expect(resolveCommissionRate({ commissionRate: 0.12 })).toBe(0.12));
  it('falls back to 15% when nothing is saved', () => {
    expect(resolveCommissionRate(undefined)).toBe(0.15);
    expect(resolveCommissionRate({})).toBe(0.15);
  });
  it('ignores invalid values', () => {
    expect(resolveCommissionRate({ commissionRate: '15%' })).toBe(0.15);
    expect(resolveCommissionRate({ commissionRate: 2 })).toBe(0.15);
  });
});

describe('buildSaleLines', () => {
  const orderLines = [
    { inventoryId: 'a', name: 'Bread', qty: 2, approvedPrice: 5, discountedPrice: 2.5, discountPercentage: 50 },
    { inventoryId: 'b', name: 'Milk', qty: 1, approvedPrice: 7.9, discountedPrice: 6.32, discountPercentage: 20 },
  ];
  const stock = {
    a: { vendorId: 'v1', vendorName: 'Farm', name: 'Bread', category: 'Bakery' },
    b: { vendorId: 'v2', name: 'Milk', category: 'Dairy' },
  };

  it('creates one ledger line per order line with commission and net', () => {
    const lines = buildSaleLines({ orderId: 'o1', hostMarketId: 'm1', lines: orderLines, stock, rate: 0.15 });
    expect(lines).toHaveLength(2);
    expect(lines[0]).toEqual({
      id: 'o1_0',
      data: {
        orderId: 'o1', lineIndex: 0, inventoryId: 'a', vendorId: 'v1', vendorName: 'Farm', hostMarketId: 'm1',
        name: 'Bread', category: 'Bakery', qty: 2, unitPrice: 2.5, approvedPrice: 5, discountPercentage: 50,
        lineTotal: 5, commissionRate: 0.15, commissionAmount: 0.75, netAmount: 4.25,
        status: 'pending', seed: false,
      },
    });
  });

  it('uses empty strings when the stock item has no vendor name or category', () => {
    const lines = buildSaleLines({ orderId: 'o1', hostMarketId: 'm1', lines: orderLines, stock, rate: 0.15 });
    expect(lines[1].data.vendorName).toBe('');
    expect(lines[1].data.lineTotal).toBe(6.32);
  });
});
