import { describe, it, expect } from 'vitest';
import {
  employerContributions,
  computeFixedCosts,
  breakEvenGmv,
  breakEvenOrdersPerDay,
  requiredCommissionRate,
  recommendCommissionRate,
  monthlyProfit,
  pilotTargetGmv,
  SCENARIOS,
  PILOT_TARGET,
} from './businessModel';

describe('employerContributions', () => {
  it('charges EPF 13%, SOCSO 1.75% and EIS 0.2% on wages up to RM5,000', () => {
    const c = employerContributions(2500);
    expect(c.epf).toBeCloseTo(325, 2);
    expect(c.socso).toBeCloseTo(43.75, 2);
    expect(c.eis).toBeCloseTo(5, 2);
    expect(c.total).toBeCloseTo(373.75, 2);
  });

  it('uses the 12% EPF rate above RM5,000 and caps SOCSO/EIS at the RM6,000 ceiling', () => {
    const c = employerContributions(8000);
    expect(c.epf).toBeCloseTo(960, 2);
    expect(c.socso).toBeCloseTo(105, 2); // 1.75% of 6,000
    expect(c.eis).toBeCloseTo(12, 2); // 0.2% of 6,000
  });

  it('returns zero for no wage', () => {
    expect(employerContributions(0).total).toBe(0);
  });
});

describe('computeFixedCosts', () => {
  it('adds pro-rated wages, statutory contributions and other costs', () => {
    const result = computeFixedCosts({
      staff: [
        { role: 'A', monthlyWage: 2500, fte: 1 },
        { role: 'B', monthlyWage: 1700, fte: 0.5 },
      ],
      other: [{ item: 'Marketing', monthly: 500 }],
    });
    expect(result.wages).toBeCloseTo(3350, 2);
    expect(result.statutory).toBeCloseTo(500.825, 2);
    expect(result.other).toBeCloseTo(500, 2);
    expect(result.total).toBeCloseTo(4350.825, 2);
  });

  it('matches the documented totals for the three Sibu scenarios', () => {
    expect(computeFixedCosts(SCENARIOS.lean).total).toBeCloseTo(4750.83, 1);
    expect(computeFixedCosts(SCENARIOS.base).total).toBeCloseTo(12458.13, 1);
    expect(computeFixedCosts(SCENARIOS.growth).total).toBeCloseTo(16331.88, 1);
  });

  it('ignores negative or missing numbers instead of producing NaN', () => {
    const result = computeFixedCosts({
      staff: [{ role: 'A', monthlyWage: -100, fte: 1 }, { role: 'B' }],
      other: [{ item: 'X', monthly: 'abc' }],
    });
    expect(result.total).toBe(0);
  });
});

describe('break-even helpers', () => {
  it('computes break-even GMV as fixed costs divided by the contribution margin', () => {
    expect(breakEvenGmv(4500, 0.15)).toBeCloseTo(30000, 2);
    expect(breakEvenGmv(4500, 0.15, 0.03)).toBeCloseTo(37500, 2);
  });

  it('returns Infinity when the commission does not cover variable costs', () => {
    expect(breakEvenGmv(4500, 0.02, 0.03)).toBe(Infinity);
    expect(breakEvenGmv(4500, 0)).toBe(Infinity);
  });

  it('converts break-even GMV into orders per day', () => {
    // 30,000 / RM20 = 1,500 orders a month = 50 a day
    expect(breakEvenOrdersPerDay(4500, 0.15, 20)).toBeCloseTo(50, 5);
    expect(breakEvenOrdersPerDay(4500, 0.15, 0)).toBe(Infinity);
  });

  it('finds the commission rate needed to break even at a target GMV', () => {
    expect(requiredCommissionRate(4500, 30000)).toBeCloseTo(0.15, 6);
    expect(requiredCommissionRate(4500, 30000, 0.02)).toBeCloseTo(0.17, 6);
    expect(requiredCommissionRate(4500, 0)).toBe(Infinity);
  });

  it('computes monthly operating profit', () => {
    expect(monthlyProfit(40000, 0.15, 4500)).toBeCloseTo(1500, 2);
    expect(monthlyProfit(20000, 0.15, 4500)).toBeCloseTo(-1500, 2);
  });
});

describe('recommendCommissionRate', () => {
  it('rounds the required rate up to the next whole percent', () => {
    const r = recommendCommissionRate({ fixedCosts: 4750.83, targetGmv: 32400 });
    expect(r.required).toBeCloseTo(0.1466, 3);
    expect(r.rate).toBeCloseTo(0.15, 6);
    expect(r.capped).toBe(false);
  });

  it('caps the rate at the benchmark ceiling and flags it', () => {
    const r = recommendCommissionRate({ fixedCosts: 12458.13, targetGmv: 32400, max: 0.25 });
    expect(r.rate).toBeCloseTo(0.25, 6);
    expect(r.capped).toBe(true);
  });

  it('never goes below the floor', () => {
    const r = recommendCommissionRate({ fixedCosts: 100, targetGmv: 100000, min: 0.05 });
    expect(r.rate).toBeCloseTo(0.05, 6);
  });

  it('does not round 15% up to 16% because of floating-point error', () => {
    const r = recommendCommissionRate({ fixedCosts: 4500, targetGmv: 30000 });
    expect(r.rate).toBeCloseTo(0.15, 6);
  });
});

describe('pilot target', () => {
  it('derives monthly GMV from markets, orders per market per day, days and basket size', () => {
    expect(pilotTargetGmv(PILOT_TARGET)).toBeCloseTo(32400, 2);
    expect(pilotTargetGmv({ markets: 2, ordersPerMarketPerDay: 5, days: 30, aov: 10 })).toBe(3000);
  });

  it('gives the 15% default for the lean scenario', () => {
    const r = recommendCommissionRate({
      fixedCosts: computeFixedCosts(SCENARIOS.lean).total,
      targetGmv: pilotTargetGmv(PILOT_TARGET),
    });
    expect(r.rate).toBeCloseTo(0.15, 6);
  });
});
