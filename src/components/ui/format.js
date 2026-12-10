// Display formatting shared by every dashboard. Money is Malaysian ringgit, written with a
// non-breaking space after "RM" so a price never splits across two lines.
// Chart tooltips and table views call format(value, key) / format(value, row), so a second
// argument that is not a whole number of digits (0-20) falls back to two decimals.
export const rm = (x, digits = 2) => {
  const d = Number.isInteger(digits) && digits >= 0 && digits <= 20 ? digits : 2;
  return `RM\u00a0${Number(x || 0).toLocaleString('en-MY', { minimumFractionDigits: d, maximumFractionDigits: d })}`;
};

// Auto-compact for stat tiles and axis ticks: 1,284 / 12.9K / 4.2M.
export function compact(x) {
  const n = Number(x || 0);
  const abs = Math.abs(n);
  if (abs >= 1e6) return `${(n / 1e6).toFixed(abs >= 1e7 ? 0 : 1).replace(/\.0$/, '')}M`;
  if (abs >= 1e4) return `${(n / 1e3).toFixed(abs >= 1e5 ? 0 : 1).replace(/\.0$/, '')}K`;
  return n.toLocaleString('en-MY', { maximumFractionDigits: abs < 10 && !Number.isInteger(n) ? 1 : 0 });
}

export const rmCompact = (x) => (Math.abs(x) >= 1e4 ? `RM\u00a0${compact(x)}` : rm(x, Math.abs(x) >= 1000 ? 0 : 2));
export const int = (x) => Number(x || 0).toLocaleString('en-MY', { maximumFractionDigits: 0 });
export const pct = (x, digits = 0) => (x === null || x === undefined || !Number.isFinite(x) ? '—' : `${(x * 100).toFixed(digits)}%`);
// Commission rates: 0.15 → "15%", 0.145 → "14.5%".
export const rateText = (r) => (Number.isFinite(r) ? `${Number((r * 100).toFixed(2))}%` : '—');
export const signedPct = (x) => (x === null || !Number.isFinite(x) ? null : `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(Math.abs(x) < 0.1 ? 1 : 0)}%`);

export function shortDate(value) {
  const d = value?.toDate ? value.toDate() : value instanceof Date ? value : value ? new Date(value) : null;
  if (!d || Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-MY', { day: 'numeric', month: 'short', timeZone: 'Asia/Kuala_Lumpur' });
}

// Day, month and year in Malaysia time: "7 Dec 2026" (sign-up dates, older records).
export function fullDate(value) {
  const d = value?.toDate ? value.toDate() : value instanceof Date ? value : value ? new Date(value) : null;
  if (!d || Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kuala_Lumpur' });
}

export function dateTime(value) {
  const d = value?.toDate ? value.toDate() : value instanceof Date ? value : value ? new Date(value) : null;
  if (!d || Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-MY', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kuala_Lumpur' });
}

export function daysLeftText(daysLeft) {
  if (daysLeft === null || daysLeft === undefined) return 'No date';
  if (daysLeft < 0) return 'Expired';
  if (daysLeft === 0) return 'Ends today';
  if (daysLeft === 1) return 'Ends tomorrow';
  return `${daysLeft} days left`;
}
