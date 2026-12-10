import { describe, it, expect } from 'vitest';
import { rm, rmCompact, rateText, fullDate } from './format';

// "RM" is joined to the amount by a non-breaking space so a price never splits across lines.
const NB = '\u00a0';

describe('rm', () => {
  it('formats ringgit with two decimals by default', () => {
    expect(rm(1234.5)).toBe(`RM${NB}1,234.50`);
    expect(rm(1234.5, 0)).toBe(`RM${NB}1,235`);
  });
  // Chart tooltips call format(value, dataKey) and table views call format(value, row).
  it('ignores a second argument that is not a digit count', () => {
    expect(rm(12.5, 'value')).toBe(`RM${NB}12.50`);
    expect(rm(12.5, { label: '1 Dec' })).toBe(`RM${NB}12.50`);
    expect(rm(12.5, 2.5)).toBe(`RM${NB}12.50`);
  });
  it('shows zero for missing values', () => {
    expect(rm(undefined)).toBe(`RM${NB}0.00`);
  });
  it('has no ordinary space where a line could break', () => {
    [0, 5.9, 1234.5, 2000000].forEach((x) => expect(rm(x)).not.toContain(' '));
  });
});

describe('rmCompact and rateText', () => {
  it('keep their formats', () => {
    expect(rmCompact(25000)).toMatch(/^RM\u00a025(\.0)?K$/);
    expect(rmCompact(1500)).toBe(`RM${NB}1,500`);
    expect(rateText(0.15)).toBe('15%');
    expect(rateText(null)).toBe('—');
  });
});

describe('fullDate', () => {
  it('shows the Malaysian calendar day with the year', () => {
    expect(fullDate(new Date('2026-12-07T04:00:00Z'))).toBe('7 Dec 2026');
    expect(fullDate(new Date('2026-12-31T17:00:00Z'))).toBe('1 Jan 2027');
    expect(fullDate({ toDate: () => new Date('2025-03-02T04:00:00Z') })).toBe('2 Mar 2025');
  });
  it('shows a dash when there is no date', () => {
    expect(fullDate(null)).toBe('—');
    expect(fullDate('not a date')).toBe('—');
  });
});
