// Prescriptive layer: turns the descriptive analytics into short, rule-based recommendations
// for each role. Every rule is transparent (thresholds below) so a user can see why it fired.
// Insight shape: { id, tone: 'action' | 'warn' | 'info' | 'good', title, detail }.
import {
  periodRange, inRange, summarizeSales, compareSales, rankBy, sellThrough, discountMix,
  hourlyCounts, stockRows, customerImpact, isClosedBatch,
} from './analytics';
import { breakEvenOrdersPerDay } from './businessModel';

export const THRESHOLDS = {
  minUnits: 20, // ignore categories with fewer units listed in the window
  minProductUnits: 10,
  highSellThrough: 0.75, // demand outruns supply
  lowSellThrough: 0.65, // waste hotspot
  vendorBestSeller: 0.85,
  vendorSlow: 0.6,
  vendorShare: 0.4, // one vendor carries too much of GMV
  lastDayShare: 0.5, // most units sold at the 70% tier
  growth: 0.1,
  peakMinOrders: 5,
};

const TONE_ORDER = { action: 0, warn: 1, info: 2, good: 3 };
const byTone = (list) => list.filter(Boolean).sort((a, b) => TONE_ORDER[a.tone] - TONE_ORDER[b.tone]);
const pct = (x) => `${Math.round(x * 100)}%`;
const rm = (x) => `RM\u00a0${Number(x || 0).toFixed(2)}`;
const perDay = (x) => (x < 10 ? x.toFixed(1) : String(Math.round(x)));
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// "Others" is the catch-all category: it still counts towards averages and waste, but a
// suggestion naming it ("recruit more Others supply") tells nobody what to do.
const isCatchAll = (label) => /^others?$/i.test(String(label || '').trim());

function categoryInsights(batches, now) {
  const rows = sellThrough(batches, (b) => b.category, now).filter((r) => r.supplied >= THRESHOLDS.minUnits);
  if (rows.length === 0) return [];
  const totals = rows.reduce((t, r) => ({ s: t.s + r.supplied, sold: t.sold + r.sold }), { s: 0, sold: 0 });
  const avg = totals.s ? totals.sold / totals.s : 0;
  const best = rows.filter((r) => !isCatchAll(r.label)).sort((a, b) => b.rate - a.rate)[0];
  const worst = [...rows].sort((a, b) => a.rate - b.rate)[0];
  const out = [];
  if (best && best.rate >= THRESHOLDS.highSellThrough) {
    out.push({
      id: 'supply-gap', tone: 'action',
      title: `Recruit more ${best.label} supply`,
      detail: `${best.label} sold ${pct(best.rate)} of listed units (platform average ${pct(avg)}). Demand is outrunning supply: ask vendors to list more, or onboard another ${best.label} vendor.`,
    });
  }
  if (worst !== best && worst.rate <= THRESHOLDS.lowSellThrough) {
    out.push({
      id: 'waste-hotspot', tone: 'warn',
      title: `${worst.label} has the most unsold stock`,
      detail: `${worst.unsold} units (${pct(1 - worst.rate)}) expired unsold. Suggest smaller batches, or listing earlier so the time-decay discount has more days to work.`,
    });
  }
  return out;
}

export function adminInsights({ sales, inventory, now = new Date(), fixedCosts, rate, days = 30 }) {
  const r = periodRange(days, now);
  const recent = inRange(sales, r.start, r.end);
  const s = summarizeSales(recent);
  const out = [];

  if (fixedCosts > 0) {
    // Scale the window to a 30-day month so 7- and 90-day views compare with monthly costs.
    const monthly = s.commission * (30 / days);
    const coverage = monthly / fixedCosts;
    const need = s.aov > 0 ? breakEvenOrdersPerDay(fixedCosts, rate, s.aov) : null;
    out.push({
      id: 'break-even',
      tone: coverage >= 1 ? 'good' : coverage < 0.5 ? 'warn' : 'info',
      title: `Commission covers ${pct(coverage)} of monthly fixed costs`,
      detail: `${rm(s.commission)} earned in the last ${days} days`
        + (days === 30 ? '' : ` (about ${rm(monthly)} a month)`)
        + ` against ${rm(fixedCosts)} of monthly costs.`
        + (need ? ` Break-even needs about ${perDay(need)} orders a day at the current basket (${rm(s.aov)}).` : ' No sales yet in this period.'),
    });
  }

  const g = compareSales(sales, days, now).delta.gmv;
  if (g !== null && Math.abs(g) >= THRESHOLDS.growth) {
    out.push({
      id: 'growth', tone: g > 0 ? 'good' : 'warn',
      title: `GMV ${g > 0 ? 'up' : 'down'} ${pct(Math.abs(g))} on the previous ${days} days`,
      detail: g > 0 ? 'Keep onboarding vendors so supply keeps pace with demand.' : 'Check whether supply fell (fewer listings) or demand fell (fewer orders).',
    });
  }

  out.push(...categoryInsights(inRange(inventory, r.start, r.end), now));

  const vendors = rankBy(recent, (x) => x.vendorId, (x) => x.lineTotal, { label: (x) => x.vendorName });
  const top = vendors[0];
  if (top && s.gmv > 0 && top.value / s.gmv > THRESHOLDS.vendorShare) {
    out.push({
      id: 'vendor-concentration', tone: 'warn',
      title: `${top.label} supplies ${pct(top.value / s.gmv)} of GMV`,
      detail: 'The platform depends heavily on one vendor. Recruit more vendors to reduce the risk if this one stops listing.',
    });
  }

  const lastDay = discountMix(recent).find((m) => m.tier === 70);
  if (lastDay && lastDay.share >= THRESHOLDS.lastDayShare) {
    out.push({
      id: 'last-day', tone: 'info',
      title: `${pct(lastDay.share)} of units sell only on their last day`,
      detail: 'Most items sell at the 70% tier. Listing earlier lets more items sell at 20–40% off, so vendors recover more of their cost.',
    });
  }
  return byTone(out);
}

export function vendorInsights({ sales, inventory, now = new Date(), days = 30 }) {
  const out = [];
  const live = stockRows(inventory.filter((b) => !b.history && !isClosedBatch(b, now)), now);
  const risky = live.filter((row) => row.atRisk);
  if (risky.length) {
    const units = risky.reduce((t, row) => t + row.remaining, 0);
    out.push({
      id: 'at-risk', tone: 'action',
      title: `${plural(units, 'unit')} expire by tomorrow`,
      detail: `${risky.map((row) => row.name).join(', ')}. They are already at the 70% tier; ask the market to display them prominently, and donate what is left.`,
    });
  }

  const products = sellThrough(inventory, (b) => b.name, now).filter((p) => p.supplied >= THRESHOLDS.minProductUnits);
  const best = [...products].sort((a, b) => b.rate - a.rate)[0];
  const slow = [...products].sort((a, b) => a.rate - b.rate)[0];
  if (best && best.rate >= THRESHOLDS.vendorBestSeller) {
    out.push({ id: 'best-seller', tone: 'good', title: `${best.label} sells out`, detail: `${pct(best.rate)} of listed units sold. List more of it next time.` });
  }
  if (slow && slow !== best && slow.rate <= THRESHOLDS.vendorSlow) {
    out.push({
      id: 'slow-mover', tone: 'warn', title: `${slow.label} is slow to sell`,
      detail: `Only ${pct(slow.rate)} sold and ${slow.unsold} units expired. List smaller batches, or submit it earlier while it is still fresh.`,
    });
  }

  const r = periodRange(days, now);
  const s = summarizeSales(inRange(sales, r.start, r.end));
  if (s.lines > 0) {
    out.push({
      id: 'payout', tone: 'info', title: `${rm(s.net)} net sales in the last ${days} days`,
      detail: `${rm(s.gmv)} gross from ${plural(s.units, 'unit')}, less ${rm(s.commission)} platform commission.`,
    });
  } else if (inventory.length === 0) {
    out.push({ id: 'get-started', tone: 'info', title: 'No sales yet', detail: 'Submit near-expiry items to a Host Market; once approved they go on sale with automatic discounts.' });
  }
  return byTone(out);
}

export function marketInsights({ orders, inventory, submissions = [], now = new Date(), days = 30 }) {
  const out = [];
  const open = orders.filter((o) => ['pending', 'preparing', 'ready'].includes(o.status));
  if (open.length) {
    const ready = open.filter((o) => o.status === 'ready').length;
    out.push({
      id: 'pickups', tone: 'action', title: `${plural(open.length, 'order')} in progress`,
      detail: `${ready} ready for pickup, ${open.length - ready} still to prepare.`,
    });
  }

  const live = stockRows(inventory.filter((b) => !b.history && !isClosedBatch(b, now)), now);
  const expiring = live.filter((row) => row.atRisk);
  if (expiring.length) {
    out.push({
      id: 'expiring', tone: 'action', title: `${plural(expiring.length, 'item')} expire by tomorrow`,
      detail: `${expiring.map((row) => `${row.name} (${row.remaining} left)`).join(', ')}. Put them near the counter; they are at 70% off.`,
    });
  }
  if (live.filter((row) => row.state !== 'sold_out').length === 0) {
    out.push({ id: 'no-stock', tone: 'warn', title: 'Nothing on sale right now', detail: 'Review vendor submissions so customers have items to buy.' });
  }

  const pending = submissions.filter((x) => x.status === 'pending');
  if (pending.length) {
    out.push({
      id: 'reviews', tone: 'action', title: `Review ${plural(pending.length, 'submission')}`,
      detail: 'Vendors are waiting; every day of delay uses up shelf life and lowers the price customers will pay.',
    });
  }

  const r = periodRange(days, now);
  const recent = inRange(orders, r.start, r.end);
  if (recent.length >= THRESHOLDS.peakMinOrders) {
    const hours = hourlyCounts(recent);
    const peak = hours.reduce((a, b) => (b.count > a.count ? b : a));
    const before = hours[(peak.hour + 23) % 24];
    const after = hours[(peak.hour + 1) % 24];
    const startHour = before.count > after.count ? before.hour : peak.hour;
    const inWindow = hours[startHour].count + hours[(startHour + 1) % 24].count;
    const label = (h) => hours[h % 24].label;
    out.push({
      id: 'peak-hours', tone: 'info', title: `Most orders arrive ${label(startHour)}–${label(startHour + 2)}`,
      detail: `${pct(inWindow / recent.length)} of the last ${days} days' orders came in this window; have pickups packed before it starts.`,
    });
    const lines = recent.filter((o) => o.status === 'completed').flatMap((o) => o.items || []);
    const top = rankBy(lines, (l) => l.category, (l) => l.qty || 0).find((r) => !isCatchAll(r.label));
    if (top) out.push({ id: 'top-category', tone: 'good', title: `${top.label} is your best-selling category`, detail: `${plural(top.value, 'unit')} sold in the last ${days} days.` });
  }
  return byTone(out);
}

const byDeal = (a, b) => (b.discountPercentage - a.discountPercentage) || (a.daysLeft - b.daysLeft);

export function customerSuggestions({ orders, products, limit = 4 }) {
  const { favouriteCategory } = customerImpact(orders);
  const pool = favouriteCategory ? products.filter((p) => p.category === favouriteCategory) : products;
  return {
    favouriteCategory,
    picks: [...pool].sort(byDeal).slice(0, limit),
    lastChance: products.filter((p) => p.daysLeft !== null && p.daysLeft <= 1).sort(byDeal).slice(0, limit),
  };
}
