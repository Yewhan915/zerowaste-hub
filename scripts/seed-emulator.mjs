// Seeds the LOCAL emulators for `npm run dev:emu` (run through vite-node in emulator mode).
// Creates one account per role, then signs in as the admin and runs the same demo-data
// seeder as the Admin Dashboard button, so the local app starts with realistic data.
// Never runs against production: config.js only connects to emulators in this mode.
import { signInWithEmailAndPassword } from 'firebase/auth';
import { auth, usingEmulators } from '../src/firebase/config';
import { seedAll } from '../src/firebase/seedData';

const PROJECT = 'demo-zerowaste';
const AUTH_URL = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const FIRESTORE_URL = `http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents`;

// Local test accounts (emulator only). Same e-mail addresses as the demo accounts, so the
// seeder finds the demo market, vendor and customer the same way it does in production.
export const LOCAL_PASSWORD = import.meta.env.VITE_DEMO_PASSWORD;
if (!LOCAL_PASSWORD) throw new Error('Set VITE_DEMO_PASSWORD in .env.emulator (local demo accounts only).');
export const LOCAL_ACCOUNTS = [
  { email: 'admin@demo.com', name: 'Admin User', role: 'admin' },
  { email: 'customer@demo.com', name: 'Customer User', role: 'customer' },
  { email: 'vendor@demo.com', name: 'Rajang Fresh Produce', role: 'vendor' },
  { email: 'market@demo.com', name: 'Sibu Central Market', role: 'host_market', location: 'Jalan Channel, 96000 Sibu, Sarawak' },
];

function toValue(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  return { stringValue: String(v) };
}

// "Bearer owner" bypasses security rules; the emulator accepts it, production never does.
async function ownerWrite(path, data) {
  const fields = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, toValue(v)]));
  const res = await fetch(`${FIRESTORE_URL}/${path}`, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields }),
  });
  if (!res.ok) throw new Error(`write ${path}: ${res.status} ${await res.text()}`);
}

async function createAccount({ email, name, role, location }) {
  const res = await fetch(`${AUTH_URL}/accounts:signUp?key=demo-key`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: LOCAL_PASSWORD, returnSecureToken: true }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`sign-up ${email}: ${JSON.stringify(body.error)}`);
  const uid = body.localId;
  const now = new Date();
  await ownerWrite(`users/${uid}`, { id: uid, name, email, role, createdAt: now });
  if (role === 'vendor') {
    await ownerWrite(`vendors/${uid}`, {
      id: uid, businessName: name, ownerName: name, email, phone: '', address: 'Sibu, Sarawak', status: 'active', createdAt: now,
    });
  }
  if (role === 'host_market') {
    await ownerWrite(`hostMarkets/${uid}`, { id: uid, name, location, contact: email, status: 'active', createdAt: now });
  }
  return uid;
}

async function main() {
  if (!usingEmulators) throw new Error('Refusing to seed: not in emulator mode.');
  for (const account of LOCAL_ACCOUNTS) await createAccount(account);
  await signInWithEmailAndPassword(auth, 'admin@demo.com', LOCAL_PASSWORD);
  const result = await seedAll();
  console.log('[seed-emulator] accounts:', LOCAL_ACCOUNTS.map((a) => a.email).join(', '));
  console.log('[seed-emulator] demo data:', JSON.stringify(result));
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[seed-emulator] failed:', err);
    process.exit(1);
  });
