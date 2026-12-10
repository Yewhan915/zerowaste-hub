# ZeroWaste Hub — Setup Guide

## Local setup

Run these commands from the `zerowaste-hub` repository. Use Node.js and npm.

```bash
npm ci
npm run dev
```

Before using the application, copy `.env.example` to `.env` and enter the Firebase web app configuration for a dedicated development project. Enable Email/Password Authentication and create a Firestore database. Product images currently use URLs and bundled files. Firebase Storage setup is optional for this prototype.

The development server defaults to http://localhost:3000. Run `npm run build` to generate `dist/`.

## Test data and accounts

Use separate test accounts for Customer, Vendor, Host Market and Admin. The current registration form offers the first three roles and creates active Vendor and Host Market records. Provision Admin through a trusted administrative process, using its Auth UID for the corresponding `users` record. Do not share admin credentials with participants or embed them in the application. Use scoped test accounts and synthetic records in the UAT environment.

Firestore access must match the application's reads and writes. This checkout includes Hosting configuration. Firestore Rules are not versioned in the repository. Check the target Firebase project and validate role and record ownership before connecting users. Use the Local Emulator Suite or a restricted development project to test authorization. Connecting this application to the emulator requires client configuration.

The Admin dashboard can seed demo data. Seeded records are examples. For an end-to-end demo, submit a product as a real test Vendor to a real test Host Market account so the submission, inventory and orders are associated with the correct role UIDs.

## Workflow

1. Vendor submits product details, expiry date and a suggested price to a Host Market.
2. Host Market approves or rejects the submission. Approval creates inventory and sets the base price for the expiry discount.
3. Customer browses available items, builds a single-market cart and places a pickup order. Checkout reads fresh stock and pricing data and saves order line prices.
4. Host Market advances the order through `pending → preparing → ready → completed`. Customer checks progress in My Orders and pays on pickup.
5. Admin manages users, vendors and host markets and views completed-order revenue.

## Discount schedule

| Days until expiry | Discount |
|---|---:|
| 8 or more | 0% |
| 4–7 | 20% |
| 3 | 40% |
| 2 | 50% |
| 0–1 | 70% |
| Below 0 | Expired and excluded from purchase |

The current calculation uses browser-local calendar dates. Defining and testing the Malaysia date boundary remains an FYP2 task.

## Firebase Hosting deployment

The FYP2 deployment is available at [ZeroWaste Hub](https://zerowaste-hub-6cbe5.web.app). From the repository, build and deploy with an authorized Firebase CLI account:

```bash
npm run build
firebase deploy --only hosting --project zerowaste-hub-6cbe5
```

## UAT release checklist

- Version the Firestore Rules and Firebase configuration. Verify account roles, ownership, allowed fields, and order and inventory writes in an isolated environment. Restrict account provisioning, demo tools and data to their intended users.
- Configure Firebase Hosting to serve `dist/` with an SPA fallback. Deploy the verified build against the intended test backend.
- Verify direct route refresh, sign-in, permission denials and the full four-role workflow from desktop and mobile. Record the commit and environment for each test run.

[Firestore Rules testing](https://firebase.google.com/docs/firestore/security/test-rules-emulator)
