// Monthly vendor payouts from the `sales` ledger (one record per order line).
// Payout rule: a vendor is paid the net amount (line total minus the platform commission) of
// order lines that were collected (status "completed"). Lines still pending, being prepared or
// waiting for pickup show as "awaiting collection" and become payable once collected.
// Cancelled lines are never paid. Months follow the Malaysia calendar (UTC+8, no daylight
// saving), like the rest of the analytics. Pure functions, unit-tested in payouts.test.js.
import { toDate } from './pricing';
import { round2 } from './ledger';

const MY_OFFSET = 8 * 3_600_000;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const isCancelled = (line) => line.status === 'cancelled';
export const isPayable = (line) => line.status === 'completed';

// 'YYYY-MM' of the Malaysia calendar month the value falls in (null when there is no date).
export function monthKey(value) {
  const d = toDate(value);
  if (!d || !Number.isFinite(d.getTime())) return null;
  return new Date(d.getTime() + MY_OFFSET).toISOString().slice(0, 7);
}

function parts(key) {
  const [y, m] = key.split('-').map(Number);
  return { y, m };
}

export function shiftMonth(key, n) {
  const { y, m } = parts(key);
  const index = y * 12 + (m - 1) + n;
  const year = Math.floor(index / 12);
  return `${year}-${String(index - year * 12 + 1).padStart(2, '0')}`;
}

// The instants a Malaysia month starts (inclusive) and ends (exclusive).
export function monthRange(key) {
  const { y, m } = parts(key);
  return { start: new Date(Date.UTC(y, m - 1, 1) - MY_OFFSET), end: new Date(Date.UTC(y, m, 1) - MY_OFFSET) };
}

export function monthLabel(key, { short = false } = {}) {
  const { y, m } = parts(key);
  const name = MONTHS[m - 1];
  return `${short ? name.slice(0, 3) : name} ${y}`;
}

function firstMonth(sales) {
  let first = null;
  for (const s of sales) {
    const k = monthKey(s.createdAt);
    if (k && (!first || k < first)) first = k;
  }
  return first;
}

// Every month from the first sale to the current month, newest first (at most `max`).
function monthSpan(sales, now, max) {
  const first = firstMonth(sales);
  const keys = [];
  for (let k = monthKey(now); keys.length < max; k = shiftMonth(k, -1)) {
    keys.push(k);
    if (!first || k <= first) break;
  }
  return keys;
}

export function reportMonths(sales, now = new Date(), max = 24) {
  return monthSpan(sales, now, max);
}

// The month's ledger lines that count for reporting (cancelled lines left out).
export function monthLines(sales, month) {
  return sales.filter((s) => !isCancelled(s) && monthKey(s.createdAt) === month);
}

function blank() {
  return { orderIds: new Set(), units: 0, gross: 0, commission: 0, net: 0, payable: 0, awaiting: 0, demo: false };
}

function add(acc, s) {
  const net = s.netAmount || 0;
  acc.orderIds.add(s.orderId);
  acc.units += s.qty || 0;
  acc.gross += s.lineTotal || 0;
  acc.commission += s.commissionAmount || 0;
  acc.net += net;
  if (isPayable(s)) acc.payable += net;
  else acc.awaiting += net;
  if (s.seed) acc.demo = true;
}

function finish(acc) {
  const gross = round2(acc.gross);
  const commission = round2(acc.commission);
  return {
    orders: acc.orderIds.size, units: acc.units, gross, commission, net: round2(acc.net),
    payable: round2(acc.payable), awaiting: round2(acc.awaiting), rate: gross ? commission / gross : null, demo: acc.demo,
  };
}

// One payout row per vendor for the month (largest gross sales first) plus the month's totals.
// An order with items from two vendors counts once for each vendor but once in the totals.
export function vendorPayouts(sales, month) {
  const vendors = new Map();
  const all = blank();
  for (const s of monthLines(sales, month)) {
    const key = s.vendorId || '(none)';
    let v = vendors.get(key);
    if (!v) {
      v = { vendorId: s.vendorId || '', vendorName: '', acc: blank() };
      vendors.set(key, v);
    }
    if (!v.vendorName && s.vendorName) v.vendorName = s.vendorName;
    add(v.acc, s);
    add(all, s);
  }
  const rows = [...vendors.values()]
    .map((v) => ({ vendorId: v.vendorId, vendorName: v.vendorName || 'Unnamed vendor', ...finish(v.acc) }))
    .sort((a, b) => b.gross - a.gross || a.vendorName.localeCompare(b.vendorName));
  return { rows, totals: { vendors: rows.length, ...finish(all) } };
}

// Month-by-month totals, oldest first, from the first sale (or the current month) to now.
export function monthlyTotals(sales, { now = new Date(), max = 12 } = {}) {
  const keys = monthSpan(sales, now, max).reverse();
  const acc = new Map(keys.map((k) => [k, { gross: 0, commission: 0, net: 0, units: 0, orderIds: new Set() }]));
  for (const s of sales) {
    if (isCancelled(s)) continue;
    const a = acc.get(monthKey(s.createdAt));
    if (!a) continue;
    a.gross += s.lineTotal || 0;
    a.commission += s.commissionAmount || 0;
    a.net += s.netAmount || 0;
    a.units += s.qty || 0;
    a.orderIds.add(s.orderId);
  }
  return keys.map((key) => {
    const a = acc.get(key);
    return {
      key, label: monthLabel(key, { short: true }),
      gross: round2(a.gross), commission: round2(a.commission), net: round2(a.net), orders: a.orderIds.size, units: a.units,
    };
  });
}

// --- CSV export -------------------------------------------------------------------------------

const FORMULA_START = /^[=+\-@\t\r]/;
const PLAIN_NUMBER = /^[-+]?\d+(\.\d+)?%?$/;

// One CSV cell (RFC 4180 quoting). Text that a spreadsheet would run as a formula (vendor names
// are typed by users) gets a leading apostrophe; plain numbers are left as they are.
export function csvCell(value) {
  if (value === null || value === undefined) return '';
  let s = String(value);
  if (typeof value === 'string' && FORMULA_START.test(s) && !PLAIN_NUMBER.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const HEADER = [
  'Month', 'Vendor', 'Vendor ID', 'Orders', 'Units', 'Gross sales (RM)', 'Commission (RM)', 'Effective commission rate',
  'Net to vendor (RM)', 'Payable now (RM)', 'Awaiting collection (RM)',
];
const money = (x) => round2(x || 0).toFixed(2);
const rateCell = (r) => (r === null || !Number.isFinite(r) ? '' : `${(r * 100).toFixed(2)}%`);

export function payoutsCsv({ month, rows, totals }) {
  const record = (name, id, r) => [
    month, name, id, r.orders, r.units, money(r.gross), money(r.commission), rateCell(r.rate),
    money(r.net), money(r.payable), money(r.awaiting),
  ];
  return [HEADER, ...rows.map((r) => record(r.vendorName, r.vendorId, r)), record('All vendors', '', totals)]
    .map((cells) => cells.map(csvCell).join(','))
    .join('\r\n');
}
