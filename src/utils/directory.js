// Per-account activity for the admin's Users, Vendors and Host markets pages.
// Pure functions over plain records, so the figures are unit-tested (directory.test.js).
import { toDate } from './pricing';
import { daysLeftAt, sellThrough } from './analytics';
import { round2 } from './ledger';

const DAY = 86_400_000;
const OPEN_ORDER = new Set(['pending', 'preparing', 'ready']);

function groupBy(records, keyFn) {
  const map = new Map();
  for (const r of records) {
    const key = keyFn(r);
    if (key === undefined || key === null || key === '') continue;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(r);
  }
  return map;
}

const sum = (records, valueFn) => records.reduce((t, r) => t + (Number(valueFn(r)) || 0), 0);

function latest(records, field = 'createdAt') {
  let best = null;
  for (const r of records) {
    const d = toDate(r[field]);
    if (d && Number.isFinite(d.getTime()) && (!best || d > best)) best = d;
  }
  return best;
}

const byName = (a, b) => a.name.localeCompare(b.name);

// Vendors with their submissions, supply, sales and sell-through. Best sellers first.
export function vendorDirectory({ vendors = [], submissions = [], inventory = [], sales = [], now = new Date() }) {
  const subs = groupBy(submissions, (s) => s.vendorId);
  const batches = groupBy(inventory, (b) => b.vendorId);
  const lines = groupBy(sales, (s) => s.vendorId);
  const through = new Map(sellThrough(inventory, (b) => b.vendorId, now).map((g) => [g.key, g.rate]));

  return vendors.map((v) => {
    const own = subs.get(v.id) || [];
    const count = (status) => own.filter((s) => s.status === status).length;
    const approved = count('approved');
    const rejected = count('rejected');
    const sold = lines.get(v.id) || [];
    return {
      ...v,
      name: v.businessName || v.ownerName || 'Unnamed vendor',
      status: v.status || 'active',
      submitted: own.length,
      pending: count('pending'),
      approved,
      rejected,
      approvalRate: approved + rejected ? approved / (approved + rejected) : null,
      unitsListed: sum(batches.get(v.id) || [], (b) => b.initialQuantity ?? b.quantity),
      unitsSold: sum(sold, (s) => s.qty),
      gmv: round2(sum(sold, (s) => s.lineTotal)),
      payout: round2(sum(sold, (s) => s.netAmount)),
      sellThrough: through.has(v.id) ? through.get(v.id) : null,
      lastSaleAt: latest(sold),
    };
  }).sort((a, b) => b.gmv - a.gmv || b.unitsListed - a.unitsListed || byName(a, b));
}

// Can a customer still buy this batch today? (Same test as the storefront.)
function onSale(b, now) {
  if (b.history || b.status !== 'available' || !(b.quantity > 0)) return false;
  const left = daysLeftAt(b.expiryDate, now);
  return left !== null && left >= 0;
}

// Host markets with live stock, open orders, sales and commission. Biggest sales first.
export function marketDirectory({ markets = [], inventory = [], orders = [], sales = [], now = new Date() }) {
  const live = groupBy(inventory.filter((b) => onSale(b, now)), (b) => b.hostMarketId);
  const byMarket = groupBy(orders, (o) => o.hostMarketId);
  const lines = groupBy(sales, (s) => s.hostMarketId);

  return markets.map((m) => {
    const stock = live.get(m.id) || [];
    const own = byMarket.get(m.id) || [];
    const sold = lines.get(m.id) || [];
    return {
      ...m,
      name: m.name || 'Unnamed market',
      status: m.status || 'active',
      hasAddress: Boolean(m.location?.trim()),
      liveItems: stock.length,
      liveUnits: sum(stock, (b) => b.quantity),
      openOrders: own.filter((o) => OPEN_ORDER.has(o.status)).length,
      readyOrders: own.filter((o) => o.status === 'ready').length,
      orders: own.length,
      gmv: round2(sum(sold, (s) => s.lineTotal)),
      commission: round2(sum(sold, (s) => s.commissionAmount)),
      lastOrderAt: latest(own),
    };
  }).sort((a, b) => b.gmv - a.gmv || b.orders - a.orders || byName(a, b));
}

const ROLES = ['customer', 'vendor', 'host_market', 'admin'];

// Every account, newest first, with what it has done on the platform, plus a summary.
export function userDirectory({ users = [], orders = [], sales = [], now = new Date() }) {
  const weekAgo = now.getTime() - 7 * DAY;
  const monthAgo = now.getTime() - 30 * DAY;
  const placed = groupBy(orders, (o) => o.customerId);
  const handled = groupBy(orders, (o) => o.hostMarketId);
  const sold = groupBy(sales, (s) => s.vendorId);

  function activity(u) {
    if (u.role === 'customer') {
      const own = placed.get(u.id) || [];
      return { count: own.length, label: 'orders placed', lastAt: latest(own) };
    }
    if (u.role === 'vendor') {
      const own = sold.get(u.id) || [];
      return { count: sum(own, (s) => s.qty), label: 'units sold', lastAt: latest(own) };
    }
    if (u.role === 'host_market') {
      const own = handled.get(u.id) || [];
      return { count: own.length, label: 'orders handled', lastAt: latest(own) };
    }
    return null;
  }

  const rows = users.map((u) => {
    const joined = toDate(u.createdAt);
    const joinedAt = joined && Number.isFinite(joined.getTime()) ? joined : null;
    return {
      ...u,
      name: u.name || 'Unnamed',
      joinedAt,
      isNew: Boolean(joinedAt && joinedAt.getTime() > weekAgo),
      activity: activity(u),
    };
  }).sort((a, b) => (b.joinedAt?.getTime() ?? -Infinity) - (a.joinedAt?.getTime() ?? -Infinity) || byName(a, b));

  const byRole = Object.fromEntries(ROLES.map((r) => [r, rows.filter((u) => u.role === r).length]));
  const activeCustomers = rows.filter((u) => u.role === 'customer'
    && (placed.get(u.id) || []).some((o) => (toDate(o.createdAt)?.getTime() ?? 0) > monthAgo)).length;

  return {
    rows,
    summary: { total: rows.length, byRole, newThisWeek: rows.filter((u) => u.isNew).length, activeCustomers },
  };
}
