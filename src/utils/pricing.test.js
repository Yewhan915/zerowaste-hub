import { describe, it, expect } from 'vitest';
import { discountForDaysLeft, PRICE_STEPS, priceStepIndex } from './pricing';

describe('discountForDaysLeft', () => {
  it('follows the five-tier time-decay schedule', () => {
    expect([10, 8, 7, 4, 3, 2, 1, 0].map(discountForDaysLeft)).toEqual([0, 0, 20, 20, 40, 50, 70, 70]);
  });
});

describe('PRICE_STEPS and priceStepIndex', () => {
  it('lists the five steps from full price to 70% off', () => {
    expect(PRICE_STEPS.map((s) => s.percent)).toEqual([0, 20, 40, 50, 70]);
  });
  it('finds the step for a number of days left', () => {
    expect([10, 8, 7, 4, 3, 2, 1, 0].map(priceStepIndex)).toEqual([0, 0, 1, 1, 2, 3, 4, 4]);
  });
  it('agrees with the discount schedule', () => {
    for (let d = 0; d <= 10; d += 1) expect(PRICE_STEPS[priceStepIndex(d)].percent).toBe(discountForDaysLeft(d));
  });
  it('has no step when there is no date or it has passed', () => {
    expect(priceStepIndex(null)).toBe(-1);
    expect(priceStepIndex(undefined)).toBe(-1);
    expect(priceStepIndex(-1)).toBe(-1);
  });
});
