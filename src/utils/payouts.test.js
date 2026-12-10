import { describe, it, expect } from 'vitest';
import {
  monthKey, monthRange, shiftMonth, monthLabel, reportMonths, monthLines,
  vendorPayouts, monthlyTotals, csvCell, payoutsCsv,
} from './payouts';

const NOW = new Date('2026-12-07T04:00:00Z'); // 12:00, 7 Dec in Malaysia
const at = (iso) => new Date(iso);

const line = (o) => ({
  orderId: 'o1', lineIndex: 0, vendorId: 'v1', vendorName: 'Rajang Fresh', hostMarketId: 'm1', name: 'Bread', category: 'Bakery',
  qty: 2, unitPrice: 5, approvedPrice: 10, lineTotal: 10, commissionRate: 0.15, commissionAmount: 1.5, netAmount: 8.5,
  status: 'completed', createdAt: at('2026-12-02T04:00:00Z'), ...o,
});

describe('months (Malaysia calendar)', () => {
  it('keys a record by its Malaysia month', () => {
    expect(monthKey(at('2026-11-30T16:30:00Z'))).toBe('2026-12'); // 00:30 on 1 Dec in Malaysia
    expect(monthKey(at('2026-11-30T15:59:00Z'))).toBe('2026-11');
    expect(monthKey({ seconds: Date.parse('2026-10-15T00:00:00Z') / 1000 })).toBe('2026-10');
  });
  it('gives the UTC instants a Malaysia month starts and ends', () => {
    expect(monthRange('2026-12')).toEqual({ start: at('2026-11-30T16:00:00Z'), end: at('2026-12-31T16:00:00Z') });
    expect(monthRange('2026-01').start).toEqual(at('2025-12-31T16:00:00Z'));
  });
  it('steps months across year ends', () => {
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-05', -14)).toBe('2025-03');
  });
  it('labels months', () => {
    expect(monthLabel('2026-12')).toBe('December 2026');
    expect(monthLabel('2026-12', { short: true })).toBe('Dec 2026');
  });
  it('lists every month from the first sale to now, newest first', () => {
    const sales = [line({ createdAt: at('2026-10-03T04:00:00Z') }), line()];
    expect(reportMonths(sales, NOW)).toEqual(['2026-12', '2026-11', '2026-10']);
    expect(reportMonths([], NOW)).toEqual(['2026-12']);
  });
});

describe('monthLines', () => {
  it('keeps the month’s lines and drops cancelled ones', () => {
    const sales = [line(), line({ status: 'cancelled' }), line({ createdAt: at('2026-11-20T04:00:00Z') })];
    expect(monthLines(sales, '2026-12')).toEqual([sales[0]]);
  });
});

describe('vendorPayouts', () => {
  const sales = [
    line(), // v1, order o1, collected
    line({ orderId: 'o2', qty: 1, lineTotal: 4, commissionAmount: 0.6, netAmount: 3.4, status: 'ready' }), // v1, not collected yet
    line({ orderId: 'o2', lineIndex: 1, vendorId: 'v2', vendorName: 'Borneo Bakes', qty: 3, lineTotal: 30, commissionAmount: 4.5, netAmount: 25.5, seed: true }),
    line({ orderId: 'o3', status: 'cancelled' }), // never paid out
    line({ orderId: 'o4', createdAt: at('2026-11-20T04:00:00Z') }), // another month
  ];

  it('sums each vendor’s month and ranks by gross sales', () => {
    const { rows } = vendorPayouts(sales, '2026-12');
    expect(rows.map((r) => r.vendorId)).toEqual(['v2', 'v1']);
    expect(rows[0]).toMatchObject({ vendorName: 'Borneo Bakes', orders: 1, units: 3, gross: 30, commission: 4.5, net: 25.5, payable: 25.5, awaiting: 0, demo: true });
    expect(rows[1]).toMatchObject({ vendorName: 'Rajang Fresh', orders: 2, units: 3, gross: 14, commission: 2.1, net: 11.9, demo: false });
  });

  it('pays out collected orders and holds the rest', () => {
    const v1 = vendorPayouts(sales, '2026-12').rows[1];
    expect(v1.payable).toBe(8.5);
    expect(v1.awaiting).toBe(3.4);
    expect(v1.payable + v1.awaiting).toBeCloseTo(v1.net, 6);
  });

  it('reports the effective commission rate', () => {
    const { rows, totals } = vendorPayouts(sales, '2026-12');
    expect(rows[1].rate).toBeCloseTo(0.15, 6);
    expect(totals.rate).toBeCloseTo(0.15, 6);
  });

  it('counts an order shared by two vendors once in the totals', () => {
    const { totals } = vendorPayouts(sales, '2026-12');
    expect(totals).toMatchObject({ vendors: 2, orders: 2, units: 6, gross: 44, commission: 6.6, net: 37.4, payable: 34, awaiting: 3.4 });
  });

  it('names vendors without a name and handles an empty month', () => {
    expect(vendorPayouts([line({ vendorName: '' })], '2026-12').rows[0].vendorName).toBe('Unnamed vendor');
    const empty = vendorPayouts(sales, '2026-09');
    expect(empty.rows).toEqual([]);
    expect(empty.totals).toMatchObject({ vendors: 0, orders: 0, gross: 0, payable: 0, rate: null });
  });
});

describe('monthlyTotals', () => {
  const sales = [
    line({ createdAt: at('2026-10-15T04:00:00Z') }),
    line(),
    line({ orderId: 'o2', lineTotal: 20, commissionAmount: 3, netAmount: 17 }),
    line({ orderId: 'o3', status: 'cancelled' }),
  ];

  it('gives one zero-filled row per month from the first sale to now', () => {
    const months = monthlyTotals(sales, { now: NOW });
    expect(months.map((m) => m.key)).toEqual(['2026-10', '2026-11', '2026-12']);
    expect(months[1]).toMatchObject({ label: 'Nov 2026', gross: 0, commission: 0, net: 0, orders: 0 });
    expect(months[2]).toMatchObject({ label: 'Dec 2026', gross: 30, commission: 4.5, net: 25.5, orders: 2, units: 4 });
  });

  it('keeps only the most recent months', () => {
    expect(monthlyTotals(sales, { now: NOW, max: 2 }).map((m) => m.key)).toEqual(['2026-11', '2026-12']);
  });

  it('shows the current month when there are no sales', () => {
    expect(monthlyTotals([], { now: NOW })).toEqual([{ key: '2026-12', label: 'Dec 2026', gross: 0, commission: 0, net: 0, orders: 0, units: 0 }]);
  });
});

describe('CSV export', () => {
  it('quotes cells with commas, quotes or line breaks', () => {
    expect(csvCell('Ah Seng, "Best" Farm')).toBe('"Ah Seng, ""Best"" Farm"');
    expect(csvCell('two\nlines')).toBe('"two\nlines"');
    expect(csvCell('plain')).toBe('plain');
  });

  it('stops spreadsheet formulas in text cells but leaves numbers alone', () => {
    expect(csvCell('=HYPERLINK("http://x")')).toBe('"\'=HYPERLINK(""http://x"")"');
    expect(csvCell('+60 12-345')).toBe("'+60 12-345");
    expect(csvCell('@vendor')).toBe("'@vendor");
    expect(csvCell(-1.5)).toBe('-1.5');
    expect(csvCell('-1.50')).toBe('-1.50');
    expect(csvCell(null)).toBe('');
  });

  it('writes a header, one row per vendor and a total row (CRLF)', () => {
    const report = vendorPayouts([
      line(),
      line({ orderId: 'o2', vendorId: 'v2', vendorName: 'Borneo, Bakes', lineTotal: 20, commissionAmount: 3, netAmount: 17, status: 'pending' }),
    ], '2026-12');
    const csv = payoutsCsv({ month: '2026-12', ...report });
    expect(csv.split('\r\n')).toEqual([
      'Month,Vendor,Vendor ID,Orders,Units,Gross sales (RM),Commission (RM),Effective commission rate,Net to vendor (RM),Payable now (RM),Awaiting collection (RM)',
      '2026-12,"Borneo, Bakes",v2,1,2,20.00,3.00,15.00%,17.00,0.00,17.00',
      '2026-12,Rajang Fresh,v1,1,2,10.00,1.50,15.00%,8.50,8.50,0.00',
      '2026-12,All vendors,,2,4,30.00,4.50,15.00%,25.50,8.50,17.00',
    ]);
  });
});
