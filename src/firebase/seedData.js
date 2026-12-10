/**
 * ZeroWaste Hub — Demo Data Seeder
 *
 * Used from the Admin Dashboard and by the local emulator (scripts/seed-emulator.mjs):
 *   - "Seed Demo Data": creates the 2 demo host markets + 2 demo vendors, then fresh demo data.
 *   - "Reseed": deletes old demo data and adds it again: today's stock (expiry dates counted from
 *     today, Malaysia time) plus 60 days of SIMULATED history (stock batches, orders and sales
 *     ledger lines) for the dashboards. Run it before every demo / UAT session.
 *
 * Every demo record is flagged seed: true and shown as "Demo". Only demo records are deleted;
 * real vendor items, orders and sales are never touched.
 */

import {
  collection, doc, setDoc, getDocs, getDoc, query, where, writeBatch, serverTimestamp, Timestamp,
} from 'firebase/firestore';
import { db } from './config';
import {
  buildSeedInventory, isSeedInventory, assignSeedMarket, assignSeedVendor, withVendorNames,
} from '../utils/seedPlan';
import { generateDemoHistory } from '../utils/demoHistory';
import { buildSaleLines, resolveCommissionRate } from '../utils/ledger';

// ─── Demo Host Markets ────────────────────────────────────────────────────────

const HOST_MARKETS = [
  {
    id: 'demo_market_kuching',
    name: 'Bandong Fresh Hub',
    location: 'Jalan Bandong, 96000 Sibu, Sarawak',
    contact: '+60 84-321456',
    status: 'active',
  },
  {
    id: 'demo_market_tabuan',
    name: 'Sibu Jaya Community Market',
    location: 'Pusat Bandar Sibu Jaya, 96000 Sibu, Sarawak',
    contact: '+60 84-654321',
    status: 'active',
  },
];

// ─── Demo Vendors ─────────────────────────────────────────────────────────────

const VENDORS = [
  {
    id: 'demo_vendor_greenvalley',
    businessName: 'Green Valley Farm',
    ownerName: 'Ahmad Faizal',
    email: 'greenvalley@demo.com',
    phone: '+60 12-3456789',
    address: 'Lot 7, Jalan Ulu Oya, 96000 Sibu',
    status: 'active',
  },
  {
    id: 'demo_vendor_borneo',
    businessName: 'Borneo Fresh Suppliers',
    ownerName: 'Lim Hui Ling',
    email: 'borneofresh@demo.com',
    phone: '+60 16-9876543',
    address: 'No. 12, Jalan Pahlawan, 96000 Sibu',
    status: 'active',
  },
];

// ─── Demo Inventory ───────────────────────────────────────────────────────────
// expiryDays: days from today → auto-discount tier applied at runtime

const INVENTORY_ITEMS = [
  // ── DAIRY ──────────────────────────────────────────────────────────────────
  {
    name: 'Fresh Whole Milk 1L',
    category: 'Dairy',
    description: 'Full-cream whole milk from local dairy farms. High in calcium and vitamins. Perfect for drinking or cooking.',
    approvedPrice: 7.90,
    quantity: 18,
    expiryDays: 1,
    imageUrl: 'https://images.unsplash.com/photo-1550583724-b2692b85b150?w=500&auto=format&fit=crop&q=70',
    vendorId: 'demo_vendor_greenvalley',
    hostMarketId: 'demo_market_kuching',
    pickupLocation: 'Bandong Fresh Hub, Jalan Bandong, 96000 Sibu',
  },
  {
    name: 'Greek Yoghurt Plain 500g',
    category: 'Dairy',
    description: 'Thick and creamy plain Greek yoghurt. Low fat, high protein. Great for breakfast or as a healthy snack.',
    approvedPrice: 9.50,
    quantity: 14,
    expiryDays: 2,
    imageUrl: 'https://images.unsplash.com/photo-1571212515416-fef01fc43637?w=500&auto=format&fit=crop&q=70',
    vendorId: 'demo_vendor_greenvalley',
    hostMarketId: 'demo_market_kuching',
    pickupLocation: 'Bandong Fresh Hub, Jalan Bandong, 96000 Sibu',
  },
  {
    name: 'Cheddar Cheese Slices 200g',
    category: 'Dairy',
    description: 'Individually wrapped cheddar cheese slices. Mild and creamy flavour. Ideal for sandwiches and burgers.',
    approvedPrice: 12.80,
    quantity: 10,
    expiryDays: 5,
    imageUrl: 'https://images.unsplash.com/photo-1589985270826-4b7bb135bc9d?w=500&auto=format&fit=crop&q=70',
    vendorId: 'demo_vendor_borneo',
    hostMarketId: 'demo_market_tabuan',
    pickupLocation: 'Sibu Jaya Community Market, Pusat Bandar Sibu Jaya',
  },
  {
    name: 'Unsalted Butter 250g',
    category: 'Dairy',
    description: 'Premium unsalted butter made from pure cream. Rich flavour perfect for baking, cooking, or spreading.',
    approvedPrice: 11.50,
    quantity: 8,
    expiryDays: 3,
    imageUrl: 'https://images.unsplash.com/photo-1589985269102-ff38adf6f00d?w=500&auto=format&fit=crop&q=70',
    vendorId: 'demo_vendor_greenvalley',
    hostMarketId: 'demo_market_kuching',
    pickupLocation: 'Bandong Fresh Hub, Jalan Bandong, 96000 Sibu',
  },

  // ── BAKERY ─────────────────────────────────────────────────────────────────
  {
    name: 'Artisan Sourdough Loaf',
    category: 'Bakery',
    description: 'Hand-crafted sourdough baked fresh today with 48-hour fermented starter. Crispy crust, chewy interior.',
    approvedPrice: 9.80,
    quantity: 7,
    expiryDays: 2,
    imageUrl: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?w=500&auto=format&fit=crop&q=70',
    vendorId: 'demo_vendor_greenvalley',
    hostMarketId: 'demo_market_kuching',
    pickupLocation: 'Bandong Fresh Hub, Jalan Bandong, 96000 Sibu',
  },
  {
    name: 'Butter Croissant 4pcs',
    category: 'Bakery',
    description: 'Freshly baked all-butter croissants with flaky, layered pastry. Best enjoyed warm with jam or coffee.',
    approvedPrice: 8.50,
    quantity: 6,
    expiryDays: 1,
    imageUrl: 'https://images.unsplash.com/photo-1555507036-ab1f4038808a?w=500&auto=format&fit=crop&q=70',
    vendorId: 'demo_vendor_borneo',
    hostMarketId: 'demo_market_tabuan',
    pickupLocation: 'Sibu Jaya Community Market, Pusat Bandar Sibu Jaya',
  },
  {
    name: 'Blueberry Muffins 6pcs',
    category: 'Bakery',
    description: 'Soft, fluffy muffins loaded with fresh blueberries. Baked this morning. No artificial colours or flavours.',
    approvedPrice: 12.00,
    quantity: 9,
    expiryDays: 3,
    imageUrl: 'https://images.unsplash.com/photo-1558961363-fa8fdf82db35?w=500&auto=format&fit=crop&q=70',
    vendorId: 'demo_vendor_greenvalley',
    hostMarketId: 'demo_market_kuching',
    pickupLocation: 'Bandong Fresh Hub, Jalan Bandong, 96000 Sibu',
  },
  {
    name: 'Whole Wheat Sandwich Bread',
    category: 'Bakery',
    description: 'High-fibre whole wheat sandwich bread, sliced. A healthy alternative to white bread. Good source of complex carbs.',
    approvedPrice: 6.50,
    quantity: 12,
    expiryDays: 4,
    imageUrl: 'https://images.unsplash.com/photo-1706954622635-939539dd9246?w=500&auto=format&fit=crop&q=70',
    vendorId: 'demo_vendor_borneo',
    hostMarketId: 'demo_market_tabuan',
    pickupLocation: 'Sibu Jaya Community Market, Pusat Bandar Sibu Jaya',
  },

  // ── FRUITS & VEGETABLES ────────────────────────────────────────────────────
  {
    name: 'Baby Spinach 200g',
    category: 'Fruits & Vegetables',
    description: 'Tender, pre-washed baby spinach leaves. High in iron, vitamins A and C. Ready to eat straight from the bag.',
    approvedPrice: 4.50,
    quantity: 22,
    expiryDays: 2,
    imageUrl: 'https://images.unsplash.com/photo-1576045057995-568f588f82fb?w=500&auto=format&fit=crop&q=70',
    vendorId: 'demo_vendor_greenvalley',
    hostMarketId: 'demo_market_kuching',
    pickupLocation: 'Bandong Fresh Hub, Jalan Bandong, 96000 Sibu',
  },
  {
    name: 'Ripe Bananas 1kg',
    category: 'Fruits & Vegetables',
    description: 'Sweet, fully ripe Pisang Berangan bananas from Sarawak. Perfect for eating fresh, smoothies, or banana bread.',
    approvedPrice: 5.90,
    quantity: 20,
    expiryDays: 1,
    imageUrl: 'https://images.unsplash.com/photo-1571771894821-ce9b6c11b08e?w=500&auto=format&fit=crop&q=70',
    vendorId: 'demo_vendor_greenvalley',
    hostMarketId: 'demo_market_kuching',
    pickupLocation: 'Bandong Fresh Hub, Jalan Bandong, 96000 Sibu',
  },
  {
    name: 'Cherry Tomatoes 250g',
    category: 'Fruits & Vegetables',
    description: 'Juicy, sweet cherry tomatoes. Naturally ripened on the vine. Great for salads, pasta, or snacking.',
    approvedPrice: 6.80,
    quantity: 16,
    expiryDays: 4,
    imageUrl: 'https://images.unsplash.com/photo-1558818498-28c1e002b655?w=500&auto=format&fit=crop&q=70',
    vendorId: 'demo_vendor_borneo',
    hostMarketId: 'demo_market_tabuan',
    pickupLocation: 'Sibu Jaya Community Market, Pusat Bandar Sibu Jaya',
  },
  {
    name: 'Fresh Broccoli 500g',
    category: 'Fruits & Vegetables',
    description: 'Firm, fresh broccoli crown packed with vitamins C and K. Versatile — steam, stir-fry, roast, or eat raw.',
    approvedPrice: 5.50,
    quantity: 15,
    expiryDays: 3,
    imageUrl: 'https://images.unsplash.com/photo-1459411552884-841db9b3cc2a?w=500&auto=format&fit=crop&q=70',
    vendorId: 'demo_vendor_borneo',
    hostMarketId: 'demo_market_tabuan',
    pickupLocation: 'Sibu Jaya Community Market, Pusat Bandar Sibu Jaya',
  },
  {
    name: 'Hass Avocado 2pcs',
    category: 'Fruits & Vegetables',
    description: 'Creamy Hass avocados at perfect ripeness. Rich in healthy fats and fibre. Ideal for guacamole or avocado toast.',
    approvedPrice: 8.90,
    quantity: 11,
    expiryDays: 5,
    imageUrl: 'https://images.unsplash.com/photo-1523049673857-eb18f1d7b578?w=500&auto=format&fit=crop&q=70',
    vendorId: 'demo_vendor_greenvalley',
    hostMarketId: 'demo_market_kuching',
    pickupLocation: 'Bandong Fresh Hub, Jalan Bandong, 96000 Sibu',
  },
  {
    name: 'Fresh Strawberries 300g',
    category: 'Fruits & Vegetables',
    description: 'Sweet, plump strawberries freshly harvested from Cameron Highlands. Bright red colour, delicious flavour.',
    approvedPrice: 14.50,
    quantity: 8,
    expiryDays: 2,
    imageUrl: 'https://images.unsplash.com/photo-1464965911861-746a04b4bca6?w=500&auto=format&fit=crop&q=70',
    vendorId: 'demo_vendor_borneo',
    hostMarketId: 'demo_market_tabuan',
    pickupLocation: 'Sibu Jaya Community Market, Pusat Bandar Sibu Jaya',
  },
  {
    name: 'Harum Manis Mango 2pcs',
    category: 'Fruits & Vegetables',
    description: 'Fragrant Harum Manis mangoes from Perlis — the sweetest variety in Malaysia. Perfect ripeness, no fibre.',
    approvedPrice: 9.90,
    quantity: 13,
    expiryDays: 3,
    imageUrl: 'https://images.unsplash.com/photo-1553279768-865429fa0078?w=500&auto=format&fit=crop&q=70',
    vendorId: 'demo_vendor_greenvalley',
    hostMarketId: 'demo_market_kuching',
    pickupLocation: 'Bandong Fresh Hub, Jalan Bandong, 96000 Sibu',
  },

  // ── MEAT & SEAFOOD ─────────────────────────────────────────────────────────
  {
    name: 'Boneless Chicken Breast 500g',
    category: 'Meat & Seafood',
    description: 'Fresh, chilled boneless skinless chicken breast. Hormone-free, high in lean protein. Vacuum-sealed for freshness.',
    approvedPrice: 14.90,
    quantity: 10,
    expiryDays: 1,
    imageUrl: 'https://images.unsplash.com/photo-1682991136736-a2b44623eeba?w=500&auto=format&fit=crop&q=70',
    vendorId: 'demo_vendor_greenvalley',
    hostMarketId: 'demo_market_kuching',
    pickupLocation: 'Bandong Fresh Hub, Jalan Bandong, 96000 Sibu',
  },
  {
    name: 'Norwegian Salmon Fillet 300g',
    category: 'Meat & Seafood',
    description: 'Premium Atlantic salmon fillet, skin-on. Rich in Omega-3 fatty acids. Sushi-grade freshness, chilled.',
    approvedPrice: 32.00,
    quantity: 5,
    expiryDays: 2,
    imageUrl: 'https://images.unsplash.com/photo-1519708227418-c8fd9a32b7a2?w=500&auto=format&fit=crop&q=70',
    vendorId: 'demo_vendor_borneo',
    hostMarketId: 'demo_market_tabuan',
    pickupLocation: 'Sibu Jaya Community Market, Pusat Bandar Sibu Jaya',
  },
  {
    name: 'Tiger Prawns 500g',
    category: 'Meat & Seafood',
    description: 'Fresh local tiger prawns, whole with shell. Sourced from Sarawak coastal fisheries this morning. Firm, sweet flesh.',
    approvedPrice: 28.50,
    quantity: 7,
    expiryDays: 1,
    imageUrl: 'https://images.unsplash.com/photo-1565680018434-b513d5e5fd47?w=500&auto=format&fit=crop&q=70',
    vendorId: 'demo_vendor_borneo',
    hostMarketId: 'demo_market_tabuan',
    pickupLocation: 'Sibu Jaya Community Market, Pusat Bandar Sibu Jaya',
  },
  {
    name: 'Lean Ground Beef 400g',
    category: 'Meat & Seafood',
    description: 'Fresh lean ground beef, 15% fat content. Halal-certified. Ideal for burgers, pasta bolognese, or meatballs.',
    approvedPrice: 18.90,
    quantity: 9,
    expiryDays: 3,
    imageUrl: 'https://images.unsplash.com/photo-1612078894671-f11ba41d713e?w=500&auto=format&fit=crop&q=70',
    vendorId: 'demo_vendor_greenvalley',
    hostMarketId: 'demo_market_kuching',
    pickupLocation: 'Bandong Fresh Hub, Jalan Bandong, 96000 Sibu',
  },

  // ── BEVERAGES ──────────────────────────────────────────────────────────────
  {
    name: 'Cold-Pressed Orange Juice 1L',
    category: 'Beverages',
    description: 'Pure cold-pressed orange juice, no added sugar or preservatives. 100% fresh fruit, high in vitamin C.',
    approvedPrice: 7.50,
    quantity: 20,
    expiryDays: 5,
    imageUrl: 'https://images.unsplash.com/photo-1621506289937-a8e4df240d0b?w=500&auto=format&fit=crop&q=70',
    vendorId: 'demo_vendor_greenvalley',
    hostMarketId: 'demo_market_kuching',
    pickupLocation: 'Bandong Fresh Hub, Jalan Bandong, 96000 Sibu',
  },
  {
    name: 'Young Coconut Water 1L',
    category: 'Beverages',
    description: 'Natural young coconut water, lightly sweetened. Refreshing electrolyte drink straight from Sarawak coconuts.',
    approvedPrice: 6.90,
    quantity: 18,
    expiryDays: 6,
    imageUrl: 'https://images.unsplash.com/photo-1576506295286-5cda18df43e7?w=500&auto=format&fit=crop&q=70',
    vendorId: 'demo_vendor_borneo',
    hostMarketId: 'demo_market_tabuan',
    pickupLocation: 'Sibu Jaya Community Market, Pusat Bandar Sibu Jaya',
  },
  {
    name: 'Unsweetened Soy Milk 1L',
    category: 'Beverages',
    description: 'Smooth, creamy unsweetened soy milk made from whole soybeans. Dairy-free, rich in plant protein.',
    approvedPrice: 5.80,
    quantity: 15,
    expiryDays: 4,
    imageUrl: 'https://images.unsplash.com/photo-1596151163116-98a5033814c2?w=500&auto=format&fit=crop&q=70',
    vendorId: 'demo_vendor_greenvalley',
    hostMarketId: 'demo_market_kuching',
    pickupLocation: 'Bandong Fresh Hub, Jalan Bandong, 96000 Sibu',
  },
  {
    name: 'Cold Brew Green Tea 500ml',
    category: 'Beverages',
    description: 'Refreshing cold-brewed Japanese green tea. No artificial flavouring. Naturally low in caffeine, rich in antioxidants.',
    approvedPrice: 8.90,
    quantity: 12,
    expiryDays: 3,
    imageUrl: 'https://images.unsplash.com/photo-1556679343-c7306c1976bc?w=500&auto=format&fit=crop&q=70',
    vendorId: 'demo_vendor_borneo',
    hostMarketId: 'demo_market_tabuan',
    pickupLocation: 'Sibu Jaya Community Market, Pusat Bandar Sibu Jaya',
  },

  // ── SNACKS ─────────────────────────────────────────────────────────────────
  {
    name: 'Roasted Mixed Nuts 200g',
    category: 'Snacks',
    description: 'Lightly salted mix of cashews, almonds, walnuts, and macadamia. No artificial additives. High in healthy fats.',
    approvedPrice: 16.50,
    quantity: 14,
    expiryDays: 7,
    imageUrl: 'https://images.unsplash.com/photo-1605024344839-e6e41aea6b23?w=500&auto=format&fit=crop&q=70',
    vendorId: 'demo_vendor_greenvalley',
    hostMarketId: 'demo_market_kuching',
    pickupLocation: 'Bandong Fresh Hub, Jalan Bandong, 96000 Sibu',
  },
  {
    name: 'Oat & Honey Granola Bar 6pcs',
    category: 'Snacks',
    description: 'Chewy granola bars made with whole oats, honey, and dried cranberries. A wholesome on-the-go snack.',
    approvedPrice: 11.90,
    quantity: 20,
    expiryDays: 6,
    imageUrl: 'https://images.unsplash.com/photo-1554886729-fe8d4499a108?w=500&auto=format&fit=crop&q=70',
    vendorId: 'demo_vendor_borneo',
    hostMarketId: 'demo_market_tabuan',
    pickupLocation: 'Sibu Jaya Community Market, Pusat Bandar Sibu Jaya',
  },
  {
    name: 'Seaweed Rice Crackers 150g',
    category: 'Snacks',
    description: 'Light and crispy Japanese-style rice crackers coated with seasoned seaweed. Low calorie, satisfying crunch.',
    approvedPrice: 7.90,
    quantity: 18,
    expiryDays: 5,
    imageUrl: 'https://images.unsplash.com/photo-1490645935967-10de6ba17061?w=500&auto=format&fit=crop&q=70',
    vendorId: 'demo_vendor_greenvalley',
    hostMarketId: 'demo_market_kuching',
    pickupLocation: 'Bandong Fresh Hub, Jalan Bandong, 96000 Sibu',
  },

  // ── OTHERS ─────────────────────────────────────────────────────────────────
  {
    name: 'Free-Range Eggs 10pcs',
    category: 'Others',
    description: 'Fresh free-range eggs from happy, pasture-raised hens. Rich yolk colour and superior taste. Grade A large.',
    approvedPrice: 9.90,
    quantity: 25,
    expiryDays: 5,
    imageUrl: 'https://images.unsplash.com/photo-1587486913049-53fc88980cfc?w=500&auto=format&fit=crop&q=70',
    vendorId: 'demo_vendor_borneo',
    hostMarketId: 'demo_market_tabuan',
    pickupLocation: 'Sibu Jaya Community Market, Pusat Bandar Sibu Jaya',
  },
  {
    name: 'Organic Silken Tofu 300g',
    category: 'Others',
    description: 'Soft, smooth silken tofu made from organic soybeans. No preservatives. Excellent for soups, desserts, and stir-fries.',
    approvedPrice: 3.80,
    quantity: 20,
    expiryDays: 2,
    imageUrl: 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=500&auto=format&fit=crop&q=70',
    vendorId: 'demo_vendor_greenvalley',
    hostMarketId: 'demo_market_kuching',
    pickupLocation: 'Bandong Fresh Hub, Jalan Bandong, 96000 Sibu',
  },
  {
    name: 'Ready-to-Eat Caesar Salad Kit',
    category: 'Others',
    description: 'Complete Caesar salad kit: romaine lettuce, croutons, parmesan, and creamy Caesar dressing. Ready in 2 minutes.',
    approvedPrice: 10.50,
    quantity: 8,
    expiryDays: 3,
    imageUrl: 'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?w=500&auto=format&fit=crop&q=70',
    vendorId: 'demo_vendor_borneo',
    hostMarketId: 'demo_market_tabuan',
    pickupLocation: 'Sibu Jaya Community Market, Pusat Bandar Sibu Jaya',
  },
];

// ─── Seed functions ───────────────────────────────────────────────────────────
// Errors are thrown (not swallowed) so the Admin Dashboard can show the real result.

async function seedHostMarkets() {
  for (const { id, ...data } of HOST_MARKETS) {
    await setDoc(doc(db, 'hostMarkets', id), { ...data, createdAt: serverTimestamp() }, { merge: true });
  }
}

async function seedVendors() {
  for (const { id, ...data } of VENDORS) {
    await setDoc(doc(db, 'vendors', id), { ...data, createdAt: serverTimestamp() }, { merge: true });
  }
}

// Firestore batches hold at most 500 writes.
async function commitInChunks(ops) {
  for (let i = 0; i < ops.length; i += 450) {
    const batch = writeBatch(db);
    ops.slice(i, i + 450).forEach((op) => op(batch));
    await batch.commit();
  }
}

// Deletes only demo records; vendor-submitted items, real orders and real sales are never touched.
async function clearSeedData() {
  const inventory = (await getDocs(collection(db, 'inventory'))).docs.filter((d) => isSeedInventory(d.data()));
  const orders = (await getDocs(query(collection(db, 'orders'), where('seed', '==', true)))).docs;
  const sales = (await getDocs(query(collection(db, 'sales'), where('seed', '==', true)))).docs;
  await commitInChunks([...sales, ...orders, ...inventory].map((d) => (batch) => batch.delete(d.ref)));
  return { inventory: inventory.length, orders: orders.length, sales: sales.length };
}

// The accounts used in demos. Demo stock is listed under the demo market, some of it supplied by
// the demo vendor, and part of the simulated history belongs to the demo customer, so every role
// someone can sign in as has data to look at.
const DEMO_EMAILS = { market: 'market@demo.com', vendor: 'vendor@demo.com', customer: 'customer@demo.com' };

async function findDemoUser(email, role) {
  const users = await getDocs(query(collection(db, 'users'), where('email', '==', email)));
  const user = users.docs.find((d) => d.data().role === role);
  return user ? { id: user.id, name: user.data().name || '' } : null;
}

async function findDemoAccounts() {
  const [marketUser, vendorUser, customer] = await Promise.all([
    findDemoUser(DEMO_EMAILS.market, 'host_market'),
    findDemoUser(DEMO_EMAILS.vendor, 'vendor'),
    findDemoUser(DEMO_EMAILS.customer, 'customer'),
  ]);
  let market = null;
  if (marketUser) {
    const snap = await getDoc(doc(db, 'hostMarkets', marketUser.id));
    if (snap.exists()) market = { id: marketUser.id, name: snap.data().name, location: snap.data().location };
  }
  let vendor = null;
  if (vendorUser) {
    const snap = await getDoc(doc(db, 'vendors', vendorUser.id));
    vendor = { id: vendorUser.id, name: (snap.exists() && snap.data().businessName) || vendorUser.name };
  }
  return { market, vendor, customer };
}

async function currentCommissionRate() {
  const snap = await getDoc(doc(db, 'settings', 'platform'));
  return resolveCommissionRate(snap.exists() ? snap.data() : undefined);
}

// Today's stock, with expiry dates counted from today (Malaysia time).
async function seedInventory(templates, now) {
  const items = buildSeedInventory(templates, now);
  await commitInChunks(items.map((item) => (batch) => {
    batch.set(doc(collection(db, 'inventory')), {
      ...item,
      expiryDate: Timestamp.fromDate(item.expiryDate),
      createdAt: serverTimestamp(),
    });
  }));
  return items.length;
}

// 60 days of simulated stock batches, orders and sales lines ending yesterday.
async function seedHistory(templates, accounts, now) {
  const markets = accounts.market?.location?.trim()
    ? [
        { ...accounts.market, weight: 0.5 },
        { ...HOST_MARKETS[0], weight: 0.3 },
        { ...HOST_MARKETS[1], weight: 0.2 },
      ]
    : [{ ...HOST_MARKETS[0], weight: 0.6 }, { ...HOST_MARKETS[1], weight: 0.4 }];
  const history = generateDemoHistory({
    now,
    days: 60,
    catalogue: templates,
    markets,
    customers: accounts.customer ? [accounts.customer] : [],
    rate: await currentCommissionRate(),
    seed: 2026,
    stamp: String(now.getTime()),
  });
  const ts = (d) => Timestamp.fromDate(d);
  await commitInChunks([
    ...history.batches.map(({ id, data }) => (batch) =>
      batch.set(doc(db, 'inventory', id), { ...data, expiryDate: ts(data.expiryDate), createdAt: ts(data.createdAt) })),
    ...history.orders.map(({ id, data }) => (batch) =>
      batch.set(doc(db, 'orders', id), { ...data, createdAt: ts(data.createdAt) })),
    ...history.sales.map(({ id, data }) => (batch) =>
      batch.set(doc(db, 'sales', id), { ...data, createdAt: ts(data.createdAt) })),
  ]);
  return { batches: history.batches.length, orders: history.orders.length, sales: history.sales.length };
}

// Replaces old demo data with fresh stock dated from today plus simulated history. Safe any day.
export async function clearAndReseed(now = new Date()) {
  const deleted = await clearSeedData();
  const accounts = await findDemoAccounts();
  const templates = assignSeedVendor(assignSeedMarket(withVendorNames(INVENTORY_ITEMS, VENDORS), accounts.market), accounts.vendor);
  const created = await seedInventory(templates, now);
  const history = await seedHistory(templates, accounts, now);
  return {
    deleted, created, history,
    marketName: accounts.market?.location?.trim() ? accounts.market.name : null,
    vendorName: accounts.vendor?.name || null,
  };
}

// First-time setup: demo host markets and vendors, then fresh demo data.
export async function seedAll() {
  await seedHostMarkets();
  await seedVendors();
  return clearAndReseed();
}

// One-off: builds sales ledger lines for real orders placed before the ledger existed,
// at the current commission rate. Lines are marked backfilled. Safe to run more than once.
export async function backfillSalesLedger() {
  const [orders, sales, inventory, rate] = await Promise.all([
    getDocs(collection(db, 'orders')),
    getDocs(collection(db, 'sales')),
    getDocs(collection(db, 'inventory')),
    currentCommissionRate(),
  ]);
  const haveLines = new Set(sales.docs.map((d) => d.data().orderId));
  const stock = Object.fromEntries(inventory.docs.map((d) => [d.id, d.data()]));
  const ops = [];
  let filled = 0;
  for (const o of orders.docs) {
    const order = o.data();
    if (order.seed === true || haveLines.has(o.id) || !Array.isArray(order.items) || order.items.length === 0) continue;
    filled++;
    const lineStock = Object.fromEntries(order.items.map((l) => [l.inventoryId, {
      vendorId: stock[l.inventoryId]?.vendorId || l.vendorId || 'unknown',
      vendorName: stock[l.inventoryId]?.vendorName || '',
      name: l.name,
      category: stock[l.inventoryId]?.category || l.category || '',
    }]));
    const lines = buildSaleLines({
      orderId: o.id, hostMarketId: order.hostMarketId, lines: order.items, stock: lineStock,
      rate: order.commissionRate ?? rate, status: order.status,
    });
    for (const line of lines) {
      ops.push((batch) => batch.set(doc(db, 'sales', line.id), { ...line.data, backfilled: true, createdAt: order.createdAt || serverTimestamp() }));
    }
  }
  await commitInChunks(ops);
  return { orders: filled, lines: ops.length };
}
