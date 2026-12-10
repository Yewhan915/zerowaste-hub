// Pure helpers for demo-data seeding. No Firebase imports, so they can be unit-tested.
import { calculateDiscount, computeFinalPrice } from './pricing';

const MALAYSIA_OFFSET_MS = 8 * 60 * 60 * 1000; // Asia/Kuala_Lumpur is UTC+8 with no DST

// Midnight (Malaysia time) of the Malaysia calendar day that is `days` after `now`.
export function malaysiaDateAfter(days, now = new Date()) {
  const myNow = new Date(now.getTime() + MALAYSIA_OFFSET_MS);
  const myMidnightUtc = Date.UTC(myNow.getUTCFullYear(), myNow.getUTCMonth(), myNow.getUTCDate() + days);
  return new Date(myMidnightUtc - MALAYSIA_OFFSET_MS);
}

// Turns item templates ({ expiryDays, approvedPrice, ... }) into inventory documents
// whose expiry dates and discounts are relative to `now`. expiryDate is a JS Date.
export function buildSeedInventory(items, now = new Date()) {
  const stamp = now.getTime();
  return items.map(({ expiryDays, ...rest }, i) => {
    const expiryDate = malaysiaDateAfter(expiryDays, now);
    const { discountPercentage } = calculateDiscount(expiryDate);
    return {
      ...rest,
      expiryDate,
      discountPercentage,
      discountedPrice: computeFinalPrice(rest.approvedPrice, discountPercentage),
      initialQuantity: rest.quantity,
      status: 'available',
      seed: true,
      submissionId: `seed_${stamp}_${i}`,
    };
  });
}

// True only for inventory created by the seeder (new `seed` flag or legacy "seed_" submissionId).
export function isSeedInventory(data) {
  return data?.seed === true
    || (typeof data?.submissionId === 'string' && data.submissionId.startsWith('seed_'));
}

// Puts every demo item under one host market (the demo market account that can sign in),
// so orders for demo items reach a market that can process them. Without a market that
// has an id and a pickup address, the items keep their original demo markets.
export function assignSeedMarket(items, market) {
  const location = market?.location?.trim();
  if (!market?.id || !location) return items;
  return items.map((item) => ({ ...item, hostMarketId: market.id, pickupLocation: location }));
}

// Gives every third demo item to the demo vendor account (vendor@demo.com), so that a vendor
// who can sign in has stock and sales to look at. Without that account, items are unchanged.
export function assignSeedVendor(items, vendor, every = 3) {
  if (!vendor?.id) return items;
  return items.map((item, i) => (i % every === 0 ? { ...item, vendorId: vendor.id, vendorName: vendor.name || '' } : item));
}

// Copies each vendor's business name onto its items (shown on dashboards and the sales ledger).
export function withVendorNames(items, vendors) {
  const names = Object.fromEntries(vendors.map((v) => [v.id, v.businessName || '']));
  return items.map((item) => ({ ...item, vendorName: item.vendorName || names[item.vendorId] || '' }));
}
