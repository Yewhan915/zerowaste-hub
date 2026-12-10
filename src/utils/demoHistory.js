// Simulated demo history for the dashboards (Reseed and the local emulator).
// Deterministic (seeded PRNG), so demos and tests are repeatable. Everything it produces is
// flagged seed: true and labelled "Demo" in the UI. It is NOT real usage data and must never
// be reported as a result in the FYP report.
//
// Model: each day, vendors list stock batches at the markets; customers place orders that pick
// from batches still on sale, preferring popular categories and bigger discounts (time-decay
// pricing). Unsold batches expire. Volume ramps up over the window to show growth.
import { discountForDaysLeft, computeFinalPrice } from './pricing';
import { malaysiaDateAfter } from './seedPlan';
import { buildSaleLines, round2 } from './ledger';

const DAY = 86_400_000;
const HOUR = 3_600_000;

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// How readily each category sells (bakery and fresh produce go first, drinks last).
export const CATEGORY_APPEAL = {
  Bakery: 1.7, 'Fruits & Vegetables': 1.3, Dairy: 1.1, 'Meat & Seafood': 0.9, Others: 0.9, Snacks: 0.6, Beverages: 0.5,
};

// Order times in Malaysia: a lunch peak and a bigger after-work peak.
const HOUR_WEIGHTS = [
  [8, 0.3], [9, 0.5], [10, 0.8], [11, 1.2], [12, 1.5], [13, 1.2], [14, 0.7],
  [15, 0.7], [16, 1.0], [17, 1.6], [18, 1.9], [19, 1.5], [20, 0.9], [21, 0.4],
];

function pickWeighted(rand, items, weightOf) {
  const total = items.reduce((sum, x) => sum + weightOf(x), 0);
  let r = rand() * total;
  for (const x of items) {
    r -= weightOf(x);
    if (r < 0) return x;
  }
  return items[items.length - 1];
}

// Rounds λ up or down at random so that the expected value is λ.
function countFor(rand, lambda) {
  const base = Math.floor(lambda);
  return base + (rand() < lambda - base ? 1 : 0);
}

export function generateDemoHistory({
  now = new Date(),
  days = 60,
  catalogue,
  markets,
  customers = [],
  rate = 0.15,
  seed = 2026,
  stamp = 'h',
  demandPerDay = 9, // orders a day at full volume, before the weekend lift
  supplyPerDay = 3.5, // new stock batches a day across all markets at full volume
}) {
  const rand = mulberry32(seed);
  const pool = [
    ...customers.map((c) => ({ id: c.id, name: c.name, weight: c.weight ?? 1 })),
    // Pseudonymous demo shoppers; a few are regulars.
    ...Array.from({ length: 40 }, (_, i) => {
      const n = String(i + 1).padStart(2, '0');
      return { id: `demo_customer_${n}`, name: `Demo customer ${n}`, weight: 1 / (1 + i * 0.15) };
    }),
  ];
  const marketById = Object.fromEntries(markets.map((m) => [m.id, m]));
  const batches = [];
  const orders = [];
  const sales = [];
  const open = Object.fromEntries(markets.map((m) => [m.id, []]));
  let nb = 0;
  let no = 0;

  for (let d = days; d >= 1; d--) {
    const dayStart = malaysiaDateAfter(-d, now);
    const progress = days > 1 ? (days - d) / (days - 1) : 1;
    const growth = 0.45 + 0.55 * progress;
    const weekday = new Date(dayStart.getTime() + 8 * HOUR).getUTCDay(); // Malaysia weekday
    const weekLift = weekday === 0 || weekday === 6 ? 1.35 : weekday === 5 ? 1.15 : 1;

    // 1. Supply: batches listed between 8 and 10 am. The whole expiry day must end before today.
    for (const m of markets) {
      const count = countFor(rand, supplyPerDay * m.weight * growth);
      for (let k = 0; k < count; k++) {
        const t = catalogue[Math.floor(rand() * catalogue.length)];
        const expiryDays = Math.min(t.expiryDays ?? 3, d - 1);
        const qty = Math.max(3, Math.round((t.quantity || 10) * (0.4 + 0.5 * rand())));
        const id = `seed_${stamp}_b${++nb}`;
        const batch = {
          id,
          listedAt: new Date(dayStart.getTime() + (8 + 2 * rand()) * HOUR),
          expiryDate: new Date(dayStart.getTime() + expiryDays * DAY),
          remaining: qty,
          initial: qty,
          market: m,
          t,
        };
        batches.push(batch);
        open[m.id].push(batch);
      }
    }

    // 2. Demand: orders in time order, so stock runs down in sequence.
    const times = Array.from({ length: countFor(rand, demandPerDay * growth * weekLift * (0.8 + 0.4 * rand())) }, () => {
      const [h] = pickWeighted(rand, HOUR_WEIGHTS, ([, w]) => w);
      return new Date(dayStart.getTime() + (h + rand()) * HOUR);
    }).sort((a, b) => a - b);

    for (const at of times) {
      const m = pickWeighted(rand, markets, (x) => x.weight);
      const onSale = open[m.id].filter((b) => b.remaining > 0 && b.listedAt <= at && at.getTime() < b.expiryDate.getTime() + DAY);
      if (onSale.length === 0) continue; // nothing left: lost demand
      const daysLeftOf = (b) => Math.round((b.expiryDate - dayStart) / DAY);
      const r0 = rand();
      const want = r0 < 0.4 ? 1 : r0 < 0.78 ? 2 : 3;
      const picked = [];
      const candidates = [...onSale];
      while (picked.length < want && candidates.length > 0) {
        const b = pickWeighted(rand, candidates, (x) =>
          (CATEGORY_APPEAL[x.t.category] ?? 1) * (1 + discountForDaysLeft(daysLeftOf(x)) / 40));
        picked.push(b);
        candidates.splice(candidates.indexOf(b), 1);
      }
      const customer = pickWeighted(rand, pool, (c) => c.weight);
      const lines = picked.map((b) => {
        const r = rand();
        const qty = Math.min(b.remaining, r < 0.5 ? 1 : r < 0.85 ? 2 : 3);
        b.remaining -= qty;
        const discountPercentage = discountForDaysLeft(daysLeftOf(b));
        return {
          inventoryId: b.id, vendorId: b.t.vendorId, name: b.t.name, category: b.t.category, qty,
          approvedPrice: b.t.approvedPrice, discountedPrice: computeFinalPrice(b.t.approvedPrice, discountPercentage),
          discountPercentage,
        };
      });
      const orderId = `seed_${stamp}_o${++no}`;
      const stock = Object.fromEntries(picked.map((b) => [b.id, { vendorId: b.t.vendorId, vendorName: b.t.vendorName || '', name: b.t.name, category: b.t.category }]));
      const saleLines = buildSaleLines({ orderId, hostMarketId: m.id, lines, stock, rate, status: 'completed', seed: true });
      orders.push({
        id: orderId,
        data: {
          customerId: customer.id,
          customerName: customer.name,
          customerEmail: '',
          hostMarketId: m.id,
          pickupLocation: m.location,
          items: lines,
          totalAmount: round2(saleLines.reduce((sum, s) => sum + s.data.lineTotal, 0)),
          commissionRate: rate,
          note: '',
          status: 'completed',
          seed: true,
          createdAt: at,
        },
      });
      for (const s of saleLines) sales.push({ id: s.id, data: { ...s.data, createdAt: at } });
    }
  }

  return {
    batches: batches.map((b, i) => ({
      id: b.id,
      data: {
        submissionId: `seed_hist_${stamp}_${i + 1}`,
        vendorId: b.t.vendorId,
        vendorName: b.t.vendorName || '',
        hostMarketId: b.market.id,
        pickupLocation: marketById[b.market.id].location,
        name: b.t.name,
        description: b.t.description || '',
        category: b.t.category,
        imageUrl: b.t.imageUrl || '',
        approvedPrice: b.t.approvedPrice,
        discountPercentage: discountForDaysLeft(0),
        discountedPrice: computeFinalPrice(b.t.approvedPrice, discountForDaysLeft(0)),
        quantity: b.remaining,
        initialQuantity: b.initial,
        expiryDate: b.expiryDate,
        status: b.remaining === 0 ? 'sold_out' : 'expired',
        seed: true,
        history: true,
        createdAt: b.listedAt,
      },
    })),
    orders,
    sales,
  };
}
