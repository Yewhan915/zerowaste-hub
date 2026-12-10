// Security-rules tests. Run with `npm run test:rules` (starts the Firestore emulator).
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  initializeTestEnvironment, assertSucceeds, assertFails,
} from '@firebase/rules-unit-testing';
import {
  doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, query, where,
  runTransaction, writeBatch, serverTimestamp,
} from 'firebase/firestore';

let env;
const db = (uid) => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore();

// Users: one per role plus a second customer, vendor and host market.
const USERS = {
  cust: 'customer', cust2: 'customer',
  ven: 'vendor', ven2: 'vendor',
  hm: 'host_market', hm2: 'host_market',
  admin: 'admin',
};

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-zerowaste-rules',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
});
afterAll(() => env?.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const d = ctx.firestore();
    for (const [id, role] of Object.entries(USERS)) {
      await setDoc(doc(d, 'users', id), { id, name: id, email: `${id}@t.test`, role });
    }
    await setDoc(doc(d, 'vendors', 'ven'), { id: 'ven', businessName: 'V', status: 'active' });
    await setDoc(doc(d, 'vendors', 'ven2'), { id: 'ven2', businessName: 'V2', status: 'active' });
    await setDoc(doc(d, 'hostMarkets', 'hm'), { id: 'hm', name: 'HM', location: 'Lot 1', status: 'active' });
    await setDoc(doc(d, 'hostMarkets', 'hm2'), { id: 'hm2', name: 'HM2', location: 'Lot 2', status: 'active' });
    await setDoc(doc(d, 'submissions', 'sub1'), { vendorId: 'ven', hostMarketId: 'hm', name: 'Milk', status: 'pending' });
    await setDoc(doc(d, 'submissions', 'subApproved'), { vendorId: 'ven', hostMarketId: 'hm', name: 'Old', status: 'approved' });
    await setDoc(doc(d, 'inventory', 'inv1'), {
      hostMarketId: 'hm', vendorId: 'ven', vendorName: 'V', name: 'Bread', category: 'Bakery',
      quantity: 5, initialQuantity: 5, status: 'available',
      approvedPrice: 4, discountedPrice: 2, discountPercentage: 50,
    });
    await setDoc(doc(d, 'orders', 'ord1'), {
      customerId: 'cust', hostMarketId: 'hm', items: [{ inventoryId: 'inv1', qty: 1 }], totalAmount: 2, status: 'pending',
    });
    await setDoc(doc(d, 'orders', 'ord2'), {
      customerId: 'cust2', hostMarketId: 'hm2', items: [{ inventoryId: 'x', qty: 1 }], totalAmount: 3, status: 'pending',
    });
  });
});

describe('users', () => {
  it('a user reads their own profile', () => assertSucceeds(getDoc(doc(db('cust'), 'users', 'cust'))));
  it('a user cannot read someone else', () => assertFails(getDoc(doc(db('hm'), 'users', 'cust'))));
  it('a user cannot list all profiles', () => assertFails(getDocs(collection(db('hm'), 'users'))));
  it('admin lists all profiles', () => assertSucceeds(getDocs(collection(db('admin'), 'users'))));
  it('signed-out visitors read nothing', () => assertFails(getDoc(doc(db(null), 'users', 'cust'))));
  it('registration creates own profile', () =>
    assertSucceeds(setDoc(doc(db('new1'), 'users', 'new1'), { id: 'new1', name: 'N', email: 'n@t.test', role: 'vendor', createdAt: serverTimestamp() })));
  it('cannot self-register as admin', () =>
    assertFails(setDoc(doc(db('new1'), 'users', 'new1'), { id: 'new1', name: 'N', email: 'n@t.test', role: 'admin' })));
  it('cannot create a profile for another uid', () =>
    assertFails(setDoc(doc(db('new1'), 'users', 'other'), { id: 'other', name: 'N', email: 'n@t.test', role: 'customer' })));
  it('a user renames themselves', () => assertSucceeds(updateDoc(doc(db('cust'), 'users', 'cust'), { name: 'New name' })));
  it('a user cannot change their own role', () => assertFails(updateDoc(doc(db('cust'), 'users', 'cust'), { role: 'admin' })));
});

describe('vendors', () => {
  it('a new vendor creates their own active profile', async () => {
    await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'users', 'new2'), { id: 'new2', role: 'vendor' }));
    await assertSucceeds(setDoc(doc(db('new2'), 'vendors', 'new2'), { id: 'new2', businessName: 'B', ownerName: 'B', email: 'b@t.test', phone: '', address: '', status: 'active' }));
  });
  it('a customer cannot create a vendor profile', () =>
    assertFails(setDoc(doc(db('cust'), 'vendors', 'cust'), { id: 'cust', businessName: 'B', status: 'active' })));
  it('a vendor reads their own profile', () => assertSucceeds(getDoc(doc(db('ven'), 'vendors', 'ven'))));
  it('a vendor cannot read another vendor', () => assertFails(getDoc(doc(db('ven'), 'vendors', 'ven2'))));
  it('admin lists vendors', () => assertSucceeds(getDocs(collection(db('admin'), 'vendors'))));
  it('admin suspends a vendor', () => assertSucceeds(updateDoc(doc(db('admin'), 'vendors', 'ven'), { status: 'suspended' })));
  it('a vendor cannot change their own status', () => assertFails(updateDoc(doc(db('ven'), 'vendors', 'ven'), { status: 'suspended' })));
});

describe('hostMarkets', () => {
  it('signed-in users read markets', () =>
    assertSucceeds(getDocs(query(collection(db('ven'), 'hostMarkets'), where('status', '==', 'active')))));
  it('signed-out visitors cannot read markets', () => assertFails(getDoc(doc(db(null), 'hostMarkets', 'hm'))));
  it('a new host market creates its own profile', async () => {
    await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'users', 'new3'), { id: 'new3', role: 'host_market' }));
    await assertSucceeds(setDoc(doc(db('new3'), 'hostMarkets', 'new3'), { id: 'new3', name: 'M', location: '', contact: 'm@t.test', status: 'active', createdAt: serverTimestamp() }));
  });
  it('admin sets a pickup address', () => assertSucceeds(updateDoc(doc(db('admin'), 'hostMarkets', 'hm'), { location: 'Lot 9' })));
  it('admin seeds a market', () => assertSucceeds(setDoc(doc(db('admin'), 'hostMarkets', 'seedhm'), { name: 'S', status: 'active' }, { merge: true })));
  it('a market cannot edit another market', () => assertFails(updateDoc(doc(db('hm'), 'hostMarkets', 'hm2'), { location: 'X' })));
  it('a market cannot change its own status', () => assertFails(updateDoc(doc(db('hm'), 'hostMarkets', 'hm'), { status: 'suspended' })));
});

describe('submissions', () => {
  const newSub = (vendorId, extra = {}) => ({
    vendorId, vendorName: 'V', hostMarketId: 'hm', hostMarketName: 'HM', name: 'Eggs', description: '',
    category: 'Dairy', imageUrl: '', originalPrice: 5, quantity: 3, expiryDate: '2030-01-01',
    status: 'pending', createdAt: serverTimestamp(), ...extra,
  });
  it('a vendor submits a product', () => assertSucceeds(setDoc(doc(db('ven'), 'submissions', 's9'), newSub('ven'))));
  it('a vendor cannot submit as another vendor', () => assertFails(setDoc(doc(db('ven'), 'submissions', 's9'), newSub('ven2'))));
  it('a vendor cannot submit pre-approved', () => assertFails(setDoc(doc(db('ven'), 'submissions', 's9'), newSub('ven', { status: 'approved' }))));
  it('a customer cannot submit', () => assertFails(setDoc(doc(db('cust'), 'submissions', 's9'), newSub('cust'))));
  it('a suspended vendor cannot submit', async () => {
    await env.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore(), 'vendors', 'ven'), { status: 'suspended' }));
    await assertFails(setDoc(doc(db('ven'), 'submissions', 's9'), newSub('ven')));
  });
  it('a vendor cannot submit to a suspended market', async () => {
    await env.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore(), 'hostMarkets', 'hm'), { status: 'suspended' }));
    await assertFails(setDoc(doc(db('ven'), 'submissions', 's9'), newSub('ven')));
  });
  it('a vendor cannot submit to a market that does not exist', () =>
    assertFails(setDoc(doc(db('ven'), 'submissions', 's9'), newSub('ven', { hostMarketId: 'nope' }))));
  it('a vendor lists their own submissions', () =>
    assertSucceeds(getDocs(query(collection(db('ven'), 'submissions'), where('vendorId', '==', 'ven')))));
  it('another vendor cannot read them', () => assertFails(getDoc(doc(db('ven2'), 'submissions', 'sub1'))));
  it('the target market lists them', () =>
    assertSucceeds(getDocs(query(collection(db('hm'), 'submissions'), where('hostMarketId', '==', 'hm')))));
  it('another market cannot list them', () =>
    assertFails(getDocs(query(collection(db('hm2'), 'submissions'), where('hostMarketId', '==', 'hm')))));
  it('the market rejects with a reason', () =>
    assertSucceeds(updateDoc(doc(db('hm'), 'submissions', 'sub1'), { status: 'rejected', rejectionReason: 'Expired', reviewedAt: serverTimestamp(), reviewedBy: 'hm' })));
  it('another market cannot review it', () =>
    assertFails(updateDoc(doc(db('hm2'), 'submissions', 'sub1'), { status: 'rejected', rejectionReason: 'x', reviewedBy: 'hm2' })));
  it('a vendor cannot approve their own item', () =>
    assertFails(updateDoc(doc(db('ven'), 'submissions', 'sub1'), { status: 'approved' })));
  it('the market cannot change the price on the submission', () =>
    assertFails(updateDoc(doc(db('hm'), 'submissions', 'sub1'), { status: 'approved', originalPrice: 0.01 })));
  it('a vendor deletes a pending submission', () => assertSucceeds(deleteDoc(doc(db('ven'), 'submissions', 'sub1'))));
  it('a vendor cannot delete an approved submission', () => assertFails(deleteDoc(doc(db('ven'), 'submissions', 'subApproved'))));
});

describe('inventory', () => {
  const inv = (hostMarketId, submissionId = 'sub1') => ({
    submissionId, vendorId: 'ven', vendorName: 'V', hostMarketId, name: 'Milk', description: '', category: 'Dairy',
    imageUrl: '', approvedPrice: 5, discountedPrice: 2.5, discountPercentage: 50, quantity: 3, initialQuantity: 3,
    expiryDate: '2030-01-01', daysLeft: 2, status: 'available', pickupLocation: 'Lot 1', createdAt: serverTimestamp(),
  });
  it('customers read the storefront', () =>
    assertSucceeds(getDocs(query(collection(db('cust'), 'inventory'), where('status', '==', 'available')))));
  it('signed-out visitors cannot', () => assertFails(getDoc(doc(db(null), 'inventory', 'inv1'))));
  it('approval batch: inventory + submission update', async () => {
    const d = db('hm');
    const b = writeBatch(d);
    b.set(doc(collection(d, 'inventory')), inv('hm'));
    b.update(doc(d, 'submissions', 'sub1'), { status: 'approved', reviewedAt: serverTimestamp(), reviewedBy: 'hm' });
    await assertSucceeds(b.commit());
  });
  it('approval must record the starting quantity (vendor stock view)', () =>
    assertFails(setDoc(doc(db('hm'), 'inventory', 'x'), { ...inv('hm'), initialQuantity: 9 })));
  it('approval without a starting quantity fails', () => {
    const { initialQuantity, ...rest } = inv('hm');
    return assertFails(setDoc(doc(db('hm'), 'inventory', 'x'), rest));
  });
  it('a market cannot list stock for another market', () => assertFails(setDoc(doc(db('hm'), 'inventory', 'x'), inv('hm2'))));
  it("a market cannot list stock from another market's submission", async () => {
    await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'submissions', 'subHm2'), { vendorId: 'ven', hostMarketId: 'hm2', status: 'pending' }));
    await assertFails(setDoc(doc(db('hm'), 'inventory', 'x'), inv('hm', 'subHm2')));
  });
  it('a customer cannot add stock', () => assertFails(setDoc(doc(db('cust'), 'inventory', 'x'), inv('hm'))));
  it('admin seeds demo stock', () =>
    assertSucceeds(setDoc(doc(db('admin'), 'inventory', 'seed1'), { ...inv('hm', 'seed_1'), seed: true })));
  it('the market marks its item sold out', () => assertSucceeds(updateDoc(doc(db('hm'), 'inventory', 'inv1'), { status: 'sold_out' })));
  it('another market cannot', () => assertFails(updateDoc(doc(db('hm2'), 'inventory', 'inv1'), { status: 'sold_out' })));
  it('checkout decrements stock', () => assertSucceeds(updateDoc(doc(db('cust'), 'inventory', 'inv1'), { quantity: 4, status: 'available' })));
  it('checkout of the last units marks sold out', () => assertSucceeds(updateDoc(doc(db('cust'), 'inventory', 'inv1'), { quantity: 0, status: 'sold_out' })));
  it('a customer cannot increase stock', () => assertFails(updateDoc(doc(db('cust'), 'inventory', 'inv1'), { quantity: 50, status: 'available' })));
  it('a customer cannot go below zero', () => assertFails(updateDoc(doc(db('cust'), 'inventory', 'inv1'), { quantity: -1, status: 'sold_out' })));
  it('a customer cannot leave 0 units available', () => assertFails(updateDoc(doc(db('cust'), 'inventory', 'inv1'), { quantity: 0, status: 'available' })));
  it('a customer cannot change the price', () => assertFails(updateDoc(doc(db('cust'), 'inventory', 'inv1'), { quantity: 4, status: 'available', discountedPrice: 0 })));
  it('a customer cannot buy a sold-out item', async () => {
    await env.withSecurityRulesDisabled((c) => updateDoc(doc(c.firestore(), 'inventory', 'inv1'), { status: 'sold_out' }));
    await assertFails(updateDoc(doc(db('cust'), 'inventory', 'inv1'), { quantity: 4, status: 'available' }));
  });
  it('the market removes its item', () => assertSucceeds(deleteDoc(doc(db('hm'), 'inventory', 'inv1'))));
  it('admin deletes stock (Reseed)', () => assertSucceeds(deleteDoc(doc(db('admin'), 'inventory', 'inv1'))));
  it('a customer cannot delete stock', () => assertFails(deleteDoc(doc(db('cust'), 'inventory', 'inv1'))));
});

describe('orders', () => {
  const order = (customerId, extra = {}) => ({
    customerId, customerName: 'C', customerEmail: 'c@t.test', hostMarketId: 'hm', pickupLocation: 'Lot 1',
    items: [{ inventoryId: 'inv1', name: 'Bread', qty: 1, approvedPrice: 4, discountedPrice: 2, discountPercentage: 50 }],
    totalAmount: 2, note: '', status: 'pending', createdAt: serverTimestamp(), ...extra,
  });
  it('checkout transaction: stock update + order', async () => {
    const d = db('cust');
    await assertSucceeds(runTransaction(d, async (t) => {
      await t.get(doc(d, 'hostMarkets', 'hm'));
      const s = await t.get(doc(d, 'inventory', 'inv1'));
      t.update(doc(d, 'inventory', 'inv1'), { quantity: s.data().quantity - 1, status: 'available' });
      t.set(doc(collection(d, 'orders')), order('cust'));
    }));
  });
  it('cannot order as another customer', () => assertFails(setDoc(doc(db('cust'), 'orders', 'o9'), order('cust2'))));
  it('cannot create an already-completed order', () => assertFails(setDoc(doc(db('cust'), 'orders', 'o9'), order('cust', { status: 'completed' }))));
  it('a vendor cannot place orders', () => assertFails(setDoc(doc(db('ven'), 'orders', 'o9'), order('ven'))));
  it('a customer lists their own orders', () =>
    assertSucceeds(getDocs(query(collection(db('cust'), 'orders'), where('customerId', '==', 'cust')))));
  it("a customer cannot read another customer's order", () => assertFails(getDoc(doc(db('cust'), 'orders', 'ord2'))));
  it('a market lists its own orders', () =>
    assertSucceeds(getDocs(query(collection(db('hm'), 'orders'), where('hostMarketId', '==', 'hm')))));
  it("a market cannot read another market's orders (defect 1)", () =>
    assertFails(getDocs(query(collection(db('hm'), 'orders'), where('hostMarketId', '==', 'hm2')))));
  it('a market cannot list every order', () => assertFails(getDocs(collection(db('hm'), 'orders'))));
  it('admin lists all orders', () => assertSucceeds(getDocs(collection(db('admin'), 'orders'))));
  it('the market advances pending → preparing', () => assertSucceeds(updateDoc(doc(db('hm'), 'orders', 'ord1'), { status: 'preparing' })));
  it('the market cannot skip to completed', () => assertFails(updateDoc(doc(db('hm'), 'orders', 'ord1'), { status: 'completed' })));
  it('the market cannot change the total', () => assertFails(updateDoc(doc(db('hm'), 'orders', 'ord1'), { status: 'preparing', totalAmount: 99 })));
  it('another market cannot advance it', () => assertFails(updateDoc(doc(db('hm2'), 'orders', 'ord1'), { status: 'preparing' })));
  it('the customer cannot mark it completed', () => assertFails(updateDoc(doc(db('cust'), 'orders', 'ord1'), { status: 'completed' })));
  it('nobody else deletes orders', () => assertFails(deleteDoc(doc(db('hm'), 'orders', 'ord1'))));
});

describe('anything else', () => {
  it('unknown collections are closed', () => assertFails(setDoc(doc(db('admin'), 'misc', 'x'), { a: 1 })));
});

// ── Commission, sales ledger and demo history (FYP2 analytics) ─────────────────

describe('settings', () => {
  it('signed-in users read the platform settings', () => assertSucceeds(getDoc(doc(db('cust'), 'settings', 'platform'))));
  it('signed-out visitors cannot', () => assertFails(getDoc(doc(db(null), 'settings', 'platform'))));
  it('admin sets the commission rate', () =>
    assertSucceeds(setDoc(doc(db('admin'), 'settings', 'platform'), { commissionRate: 0.15, updatedBy: 'admin', updatedAt: serverTimestamp() })));
  it('admin cannot set a rate above 50%', () =>
    assertFails(setDoc(doc(db('admin'), 'settings', 'platform'), { commissionRate: 0.9 })));
  it('admin cannot set a non-number rate', () =>
    assertFails(setDoc(doc(db('admin'), 'settings', 'platform'), { commissionRate: '15%' })));
  it('a vendor cannot change the rate', () =>
    assertFails(setDoc(doc(db('ven'), 'settings', 'platform'), { commissionRate: 0 })));
  it('only the platform document exists', () =>
    assertFails(setDoc(doc(db('admin'), 'settings', 'other'), { commissionRate: 0.1 })));
});

// One checkout: stock decrement + order + one sales line per item, all in one transaction.
const ITEMS = (n) => Array.from({ length: n }, (_, i) => ({ id: `ci${i}`, price: 2.35, qty: 1 + (i % 3) }));
const round2 = (x) => Math.round(x * 100) / 100;

async function seedCheckoutStock(items, { rate } = {}) {
  await env.withSecurityRulesDisabled(async (c) => {
    const d = c.firestore();
    for (const it of items) {
      await setDoc(doc(d, 'inventory', it.id), {
        hostMarketId: 'hm', vendorId: 'ven', vendorName: 'V', name: `Item ${it.id}`, category: 'Bakery',
        quantity: 10, initialQuantity: 10, status: 'available', approvedPrice: 4.7, discountedPrice: it.price, discountPercentage: 50,
      });
    }
    if (rate !== undefined) await setDoc(doc(d, 'settings', 'platform'), { commissionRate: rate });
  });
}

function checkoutDocs(orderId, items, { rate = 0.15, customerId = 'cust', tweakSale = () => ({}), tweakOrder = {} } = {}) {
  const lines = items.map((it) => ({
    inventoryId: it.id, vendorId: 'ven', name: `Item ${it.id}`, category: 'Bakery', qty: it.qty,
    approvedPrice: 4.7, discountedPrice: it.price, discountPercentage: 50,
  }));
  const order = {
    customerId, customerName: 'C', customerEmail: 'c@t.test', hostMarketId: 'hm', pickupLocation: 'Lot 1',
    items: lines, totalAmount: round2(lines.reduce((s, l) => s + l.qty * l.discountedPrice, 0)),
    commissionRate: rate, note: '', status: 'pending', createdAt: serverTimestamp(), ...tweakOrder,
  };
  const sales = lines.map((l, i) => {
    const lineTotal = round2(l.qty * l.discountedPrice);
    const commissionAmount = round2(lineTotal * rate);
    return {
      orderId, lineIndex: i, inventoryId: l.inventoryId, vendorId: 'ven', vendorName: 'V', hostMarketId: 'hm',
      name: l.name, category: 'Bakery', qty: l.qty, unitPrice: l.discountedPrice, approvedPrice: 4.7, discountPercentage: 50,
      lineTotal, commissionRate: rate, commissionAmount, netAmount: round2(lineTotal - commissionAmount),
      status: 'pending', seed: false, createdAt: serverTimestamp(), ...tweakSale(i),
    };
  });
  return { order, sales };
}

function runCheckout(uid, orderId, items, opts) {
  const d = db(uid);
  const { order, sales } = checkoutDocs(orderId, items, opts);
  return runTransaction(d, async (t) => {
    await t.get(doc(d, 'settings', 'platform'));
    const snaps = await Promise.all(items.map((it) => t.get(doc(d, 'inventory', it.id))));
    items.forEach((it, i) => {
      const q = snaps[i].data().quantity - it.qty;
      t.update(doc(d, 'inventory', it.id), { quantity: q, status: q === 0 ? 'sold_out' : 'available' });
    });
    t.set(doc(d, 'orders', orderId), order);
    sales.forEach((s, i) => t.set(doc(d, 'sales', `${orderId}_${i}`), s));
  });
}

describe('orders: commission', () => {
  it('records the default 15% when no rate has been saved', async () => {
    await seedCheckoutStock(ITEMS(1));
    await assertSucceeds(runCheckout('cust', 'oc1', ITEMS(1)));
  });
  it('records the rate the admin saved', async () => {
    await seedCheckoutStock(ITEMS(1), { rate: 0.12 });
    await assertSucceeds(runCheckout('cust', 'oc2', ITEMS(1), { rate: 0.12 }));
  });
  it('cannot record a lower rate than the saved one', async () => {
    await seedCheckoutStock(ITEMS(1), { rate: 0.12 });
    await assertFails(setDoc(doc(db('cust'), 'orders', 'oc3'), checkoutDocs('oc3', ITEMS(1), { rate: 0.01 }).order));
  });
});

describe('sales ledger', () => {
  it('checkout writes one sales line per item', async () => {
    await seedCheckoutStock(ITEMS(3));
    await assertSucceeds(runCheckout('cust', 'os1', ITEMS(3)));
  });
  it('a 10-item checkout stays within the rules document-access limits', async () => {
    await seedCheckoutStock(ITEMS(10));
    await assertSucceeds(runCheckout('cust', 'os2', ITEMS(10)));
  });
  it('cannot pay the platform less commission than the order rate', async () => {
    await seedCheckoutStock(ITEMS(1));
    await assertFails(runCheckout('cust', 'os3', ITEMS(1), { tweakSale: () => ({ commissionAmount: 0 }) }));
  });
  it('cannot credit the sale to another vendor', async () => {
    await seedCheckoutStock(ITEMS(1));
    await assertFails(runCheckout('cust', 'os4', ITEMS(1), { tweakSale: () => ({ vendorId: 'ven2' }) }));
  });
  it('cannot change the quantity on the sales line', async () => {
    await seedCheckoutStock(ITEMS(1));
    await assertFails(runCheckout('cust', 'os5', ITEMS(1), { tweakSale: () => ({ qty: 9 }) }));
  });
  it('cannot mark a checkout line as demo data', async () => {
    await seedCheckoutStock(ITEMS(1));
    await assertFails(runCheckout('cust', 'os6', ITEMS(1), { tweakSale: () => ({ seed: true }) }));
  });
  it('cannot add extra fields', async () => {
    await seedCheckoutStock(ITEMS(1));
    await assertFails(runCheckout('cust', 'os7', ITEMS(1), { tweakSale: () => ({ bonus: 1 }) }));
  });
  it("cannot write sales for another customer's order", async () => {
    await seedCheckoutStock(ITEMS(1));
    await env.withSecurityRulesDisabled((c) =>
      setDoc(doc(c.firestore(), 'orders', 'os8'), { ...checkoutDocs('os8', ITEMS(1)).order, customerId: 'cust2', createdAt: new Date() }));
    const sale = checkoutDocs('os8', ITEMS(1)).sales[0];
    await assertFails(setDoc(doc(db('cust'), 'sales', 'os8_0'), sale));
  });
  it('the document id must be orderId_lineIndex', async () => {
    await seedCheckoutStock(ITEMS(1));
    const d = db('cust');
    const { order, sales } = checkoutDocs('os9', ITEMS(1));
    await assertFails(runTransaction(d, async (t) => {
      const s = await t.get(doc(d, 'inventory', 'ci0'));
      t.update(doc(d, 'inventory', 'ci0'), { quantity: s.data().quantity - 1, status: 'available' });
      t.set(doc(d, 'orders', 'os9'), order);
      t.set(doc(d, 'sales', 'os9_7'), sales[0]);
    }));
  });

  describe('reading and updating', () => {
    beforeEach(async () => {
      await seedCheckoutStock(ITEMS(1));
      await runCheckout('cust', 'or1', ITEMS(1));
    });
    it('the vendor lists their own sales', () =>
      assertSucceeds(getDocs(query(collection(db('ven'), 'sales'), where('vendorId', '==', 'ven')))));
    it("a vendor cannot list another vendor's sales", () =>
      assertFails(getDocs(query(collection(db('ven2'), 'sales'), where('vendorId', '==', 'ven')))));
    it('the market lists its own sales', () =>
      assertSucceeds(getDocs(query(collection(db('hm'), 'sales'), where('hostMarketId', '==', 'hm')))));
    it("a market cannot list another market's sales", () =>
      assertFails(getDocs(query(collection(db('hm2'), 'sales'), where('hostMarketId', '==', 'hm')))));
    it('customers cannot read the ledger', () => assertFails(getDoc(doc(db('cust'), 'sales', 'or1_0'))));
    it('admin lists every sale', () => assertSucceeds(getDocs(collection(db('admin'), 'sales'))));
    it('the market advances order and sales status together', async () => {
      const d = db('hm');
      const b = writeBatch(d);
      b.update(doc(d, 'orders', 'or1'), { status: 'preparing' });
      b.update(doc(d, 'sales', 'or1_0'), { status: 'preparing' });
      await assertSucceeds(b.commit());
    });
    it('the market cannot change amounts on the ledger', () =>
      assertFails(updateDoc(doc(db('hm'), 'sales', 'or1_0'), { status: 'preparing', lineTotal: 0 })));
    it('the market cannot skip a status', () =>
      assertFails(updateDoc(doc(db('hm'), 'sales', 'or1_0'), { status: 'completed' })));
    it('another market cannot update it', () =>
      assertFails(updateDoc(doc(db('hm2'), 'sales', 'or1_0'), { status: 'preparing' })));
    it('the vendor cannot update it', () =>
      assertFails(updateDoc(doc(db('ven'), 'sales', 'or1_0'), { status: 'preparing' })));
    it('admin cannot delete a real sale', () => assertFails(deleteDoc(doc(db('admin'), 'sales', 'or1_0'))));
    it('admin cannot delete a real order', () => assertFails(deleteDoc(doc(db('admin'), 'orders', 'or1'))));
  });
});

describe('demo history (admin)', () => {
  const seedOrder = { customerId: 'demo_customer_1', customerName: 'Demo customer 1', hostMarketId: 'hm', items: [], totalAmount: 5, status: 'completed', seed: true, createdAt: new Date() };
  it('admin writes demo orders and sales', async () => {
    const d = db('admin');
    const b = writeBatch(d);
    b.set(doc(d, 'orders', 'seed_o1'), seedOrder);
    b.set(doc(d, 'sales', 'seed_o1_0'), { orderId: 'seed_o1', vendorId: 'ven', hostMarketId: 'hm', lineTotal: 5, seed: true, status: 'completed' });
    await assertSucceeds(b.commit());
  });
  it('admin cannot create a non-demo order', () =>
    assertFails(setDoc(doc(db('admin'), 'orders', 'x1'), { ...seedOrder, seed: false })));
  it('admin backfills the ledger for an existing order', () =>
    assertSucceeds(setDoc(doc(db('admin'), 'sales', 'ord1_0'), { orderId: 'ord1', vendorId: 'ven', hostMarketId: 'hm', lineTotal: 2, seed: false, backfilled: true, status: 'pending' })));
  it('a customer cannot create demo orders', () =>
    assertFails(setDoc(doc(db('cust'), 'orders', 'seed_o2'), { ...seedOrder, customerId: 'cust' })));
  it('admin deletes demo orders and sales on Reseed', async () => {
    await env.withSecurityRulesDisabled(async (c) => {
      const d = c.firestore();
      await setDoc(doc(d, 'orders', 'seed_o3'), seedOrder);
      await setDoc(doc(d, 'sales', 'seed_o3_0'), { orderId: 'seed_o3', vendorId: 'ven', hostMarketId: 'hm', seed: true });
    });
    await assertSucceeds(deleteDoc(doc(db('admin'), 'orders', 'seed_o3')));
    await assertSucceeds(deleteDoc(doc(db('admin'), 'sales', 'seed_o3_0')));
  });
  it('a market cannot delete demo orders', async () => {
    await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'orders', 'seed_o4'), seedOrder));
    await assertFails(deleteDoc(doc(db('hm'), 'orders', 'seed_o4')));
  });
});
