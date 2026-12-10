// Descriptive analytics for the role dashboards. Pure functions over plain records
// (Firestore documents with Timestamp/Date fields), so they are unit-tested and reused by
// every dashboard. All dates use the Malaysia calendar (UTC+8, no daylight saving).
import { toDate, discountForDaysLeft } from './pricing';
import { malaysiaDateAfter } from './seedPlan';
import { round2 } from './ledger';

const DAY = 86_400_000;
const MY_OFFSET = 8 * 3_600_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function myDayKey(value) {
  const d = toDate(value);
  return new Date(d.getTime() + MY_OFFSET).toISOString().slice(0, 10);
}

function dayLabel(key) {
  const [, m, d] = key.split('-');
  return `${Number(d)} ${MONTHS[Number(m) - 1]}`;
}

// Whole calendar days from `now` to the expiry day (0 = expires today, negative = expired).
export function daysLeftAt(expiryDate, now = new Date()) {
  const expiry = toDate(expiryDate);
  if (!expiry || !Number.isFinite(expiry.getTime())) return null;
  return Math.round((Date.parse(myDayKey(expiry)) - Date.parse(myDayKey(now))) / DAY);
}

// "Last N days" including today, and the N days before that for comparison.
export function periodRange(days, now = new Date()) {
  const start = malaysiaDateAfter(-(days - 1), now);
  return { start, end: now, prevStart: malaysiaDateAfter(-(2 * days - 1), now), prevEnd: start };
}

export function inRange(records, start, end, field = 'createdAt') {
  return records.filter((r) => {
    const d = toDate(r[field]);
    return d && d >= start && d < end;
  });
}

export function summarizeSales(sales) {
  let gmv = 0; let commission = 0; let net = 0; let units = 0; let savings = 0;
  const orders = new Set();
  for (const s of sales) {
    gmv += s.lineTotal || 0;
    commission += s.commissionAmount || 0;
    net += s.netAmount || 0;
    units += s.qty || 0;
    savings += ((s.approvedPrice || 0) - (s.unitPrice || 0)) * (s.qty || 0);
    orders.add(s.orderId);
  }
  return {
    gmv: round2(gmv), commission: round2(commission), net: round2(net), units,
    orders: orders.size, aov: orders.size ? round2(gmv / orders.size) : 0, savings: round2(savings), lines: sales.length,
  };
}

export function pctChange(current, previous) {
  if (!previous) return null;
  return (current - previous) / previous;
}

export function compareSales(sales, days, now = new Date()) {
  const r = periodRange(days, now);
  const current = summarizeSales(inRange(sales, r.start, r.end));
  const previous = summarizeSales(inRange(sales, r.prevStart, r.prevEnd));
  const delta = Object.fromEntries(['gmv', 'commission', 'net', 'units', 'orders', 'aov', 'savings']
    .map((k) => [k, pctChange(current[k], previous[k])]));
  return { current, previous, delta, range: r };
}

// One point per Malaysia calendar day in the window (oldest first), zero-filled.
export function dailySeries(records, { days, now = new Date(), value = () => 1, field = 'createdAt' }) {
  const keys = Array.from({ length: days }, (_, i) => myDayKey(malaysiaDateAfter(-(days - 1 - i), now)));
  const totals = Object.fromEntries(keys.map((k) => [k, 0]));
  for (const r of records) {
    const d = toDate(r[field]);
    if (!d) continue;
    const k = myDayKey(d);
    if (k in totals) totals[k] += value(r);
  }
  return keys.map((k) => ({ day: k, label: dayLabel(k), value: round2(totals[k]) }));
}

export function rankBy(records, keyFn, valueFn, { limit = Infinity, label } = {}) {
  const groups = new Map();
  for (const r of records) {
    const key = keyFn(r);
    if (key === undefined || key === null || key === '') continue;
    const g = groups.get(key) || { key, label: label ? label(r) || key : key, value: 0, count: 0 };
    g.value += valueFn(r);
    g.count += 1;
    groups.set(key, g);
  }
  return [...groups.values()]
    .map((g) => ({ ...g, value: round2(g.value) }))
    .sort((a, b) => b.value - a.value)
    .slice(0, limit);
}

// A batch is over when it sold out or its expiry day has passed.
export function isClosedBatch(batch, now = new Date()) {
  if (batch.status === 'sold_out' || batch.status === 'expired') return true;
  const left = daysLeftAt(batch.expiryDate, now);
  return left !== null && left < 0;
}

// Share of listed units that sold, over closed batches that recorded a starting quantity.
export function sellThrough(inventory, keyFn, now = new Date(), { label } = {}) {
  const groups = new Map();
  for (const b of inventory) {
    if (typeof b.initialQuantity !== 'number' || !isClosedBatch(b, now)) continue;
    const key = keyFn(b);
    if (key === undefined || key === null || key === '') continue;
    const g = groups.get(key) || { key, label: label ? label(b) || key : key, supplied: 0, sold: 0, unsold: 0, batches: 0 };
    const remaining = Math.max(0, b.quantity || 0);
    g.supplied += b.initialQuantity;
    g.sold += Math.max(0, b.initialQuantity - remaining);
    g.unsold += remaining;
    g.batches += 1;
    groups.set(key, g);
  }
  return [...groups.values()]
    .map((g) => ({ ...g, rate: g.supplied ? g.sold / g.supplied : 0 }))
    .sort((a, b) => b.supplied - a.supplied);
}

// Current stock with what has sold so far and how close each item is to expiry.
export function stockRows(inventory, now = new Date()) {
  return inventory.map((b) => {
    const remaining = Math.max(0, b.quantity || 0);
    const initial = typeof b.initialQuantity === 'number' ? b.initialQuantity : remaining;
    const sold = Math.max(0, initial - remaining);
    const daysLeft = daysLeftAt(b.expiryDate, now);
    let state = 'on_sale';
    if (b.status === 'sold_out' || remaining === 0) state = 'sold_out';
    else if (b.status === 'expired' || (daysLeft !== null && daysLeft < 0)) state = 'expired';
    else if (daysLeft !== null && daysLeft <= 1) state = 'expiring';
    const discountPercentage = state === 'expired' ? 0 : discountForDaysLeft(daysLeft);
    return {
      id: b.id, name: b.name, category: b.category, vendorId: b.vendorId, vendorName: b.vendorName,
      hostMarketId: b.hostMarketId, approvedPrice: b.approvedPrice, expiryDate: b.expiryDate,
      initial, remaining, sold, soldPct: initial ? sold / initial : 0, daysLeft, discountPercentage,
      livePrice: round2((b.approvedPrice || 0) * (1 - discountPercentage / 100)),
      state, atRisk: state === 'expiring' && remaining > 0, seed: b.seed === true, history: b.history === true,
    };
  });
}

export const DISCOUNT_TIERS = [0, 20, 40, 50, 70];

export function discountMix(sales) {
  const units = Object.fromEntries(DISCOUNT_TIERS.map((t) => [t, 0]));
  const gmv = Object.fromEntries(DISCOUNT_TIERS.map((t) => [t, 0]));
  let total = 0;
  for (const s of sales) {
    const t = DISCOUNT_TIERS.includes(s.discountPercentage) ? s.discountPercentage : 0;
    units[t] += s.qty || 0;
    gmv[t] += s.lineTotal || 0;
    total += s.qty || 0;
  }
  return DISCOUNT_TIERS.map((t) => ({ tier: t, units: units[t], gmv: round2(gmv[t]), share: total ? units[t] / total : 0 }));
}

function hourLabel(h) {
  if (h === 0) return '12am';
  if (h === 12) return '12pm';
  return h < 12 ? `${h}am` : `${h - 12}pm`;
}

export function hourlyCounts(records, field = 'createdAt') {
  const counts = Array.from({ length: 24 }, (_, h) => ({ hour: h, label: hourLabel(h), count: 0 }));
  for (const r of records) {
    const d = toDate(r[field]);
    if (!d) continue;
    counts[new Date(d.getTime() + MY_OFFSET).getUTCHours()].count += 1;
  }
  return counts;
}

// A customer's own impact, from their orders (customers cannot read the sales ledger).
export function customerImpact(orders) {
  let items = 0; let spent = 0; let saved = 0;
  const byCategory = new Map();
  for (const o of orders) {
    spent += o.totalAmount || 0;
    for (const l of o.items || []) {
      items += l.qty || 0;
      saved += ((l.approvedPrice || 0) - (l.discountedPrice || 0)) * (l.qty || 0);
      if (l.category) byCategory.set(l.category, (byCategory.get(l.category) || 0) + (l.qty || 0));
    }
  }
  let favouriteCategory = null;
  let best = 0;
  for (const [c, n] of byCategory) if (n > best) { best = n; favouriteCategory = c; }
  return { orders: orders.length, items, spent: round2(spent), saved: round2(saved), favouriteCategory };
}
