# ZeroWaste Hub

A website where vendors sell food that is close to its expiry date at lower prices, so less food gets thrown away.

This is my final year project for the Bachelor of Computer Science at University of Technology Sarawak (UTS), Sibu.

**Live site:** https://zerowaste-hub-6cbe5.web.app

## How it works

There are four kinds of users:

- **Vendors** list food that is close to expiry and send it to a host market.
- **Host markets** (pickup points) approve the items and prepare orders.
- **Customers** buy the items and pick them up at the market.
- **Admins** manage users, markets and the commission rate.

The price drops automatically in 5 steps as the expiry date gets closer. At checkout the app checks the stock and price again inside one Firestore transaction, so customers always pay the current price.

Each role also has a simple analytics page with suggestions based on its own sales data.

## Built with

- React + Vite
- Firebase Authentication, Cloud Firestore and Firebase Hosting
- React Router
- Plain CSS
- Vitest

## Testing

- 146 unit tests: `npm test`
- 117 Firestore security rules tests, run on the Firebase emulator: `npm run test:rules`
- A user acceptance test with 30 people across all 4 roles. The average System Usability Scale (SUS) score was 86.2.

## Run it locally

```bash
npm ci
cp .env.example .env   # then fill in your own Firebase project settings
npm run dev
```

The dev server runs on http://localhost:3000.

More detail is in [SETUP.md](SETUP.md).
