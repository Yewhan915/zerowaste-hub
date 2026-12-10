// Discount tiers as an ordinal scale (deeper discount = darker orange; validated ramp).
// `ink` is the label colour that keeps ≥ 4.5:1 contrast on each fill.
export const TIER_COLORS = { 0: '#FB923C', 20: '#EA580C', 40: '#C2410C', 50: '#9A3412', 70: '#7C2D12' };
export const TIER_LABEL = { 0: 'Full price', 20: '20% off', 40: '40% off', 50: '50% off', 70: '70% off' };
export const TIER_INK = { 0: 'dark', 20: 'dark', 40: 'light', 50: 'light', 70: 'light' };

export const tierParts = (mix, field = 'units') => mix.map((m) => ({ key: m.tier, label: TIER_LABEL[m.tier], value: m[field], ink: TIER_INK[m.tier] }));

// Hours to plot for an orders-by-hour chart: at least 7am–10pm, widened to include any data.
export function hourWindow(hours) {
  const used = hours.filter((h) => h.count > 0).map((h) => h.hour);
  const lo = Math.min(7, ...used);
  const hi = Math.max(22, ...used);
  return hours.slice(lo, hi + 1).map((h) => ({ ...h, value: h.count }));
}
