// Accepts a Firestore Timestamp, its JSON form ({ seconds }) from localStorage, a Date, or a date string.
export function toDate(value) {
  if (!value) return null;
  if (typeof value.toDate === 'function') return value.toDate();
  if (typeof value.seconds === 'number') return new Date(value.seconds * 1000);
  return new Date(value);
}

export function getLivePrice(approvedPrice, expiryDate) {
  const { daysLeft, discountPercentage, status } = calculateDiscount(expiryDate);
  return {
    daysLeft,
    discountPercentage,
    discountedPrice: computeFinalPrice(approvedPrice, discountPercentage),
    expired: status === 'expired' || status === 'invalid',
  };
}

const malaysiaCalendarDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function calculateDaysLeft(expiryDate) {
  const expiry = toDate(expiryDate);
  if (!expiry || !Number.isFinite(expiry.getTime())) return null;
  const dateOnly = typeof expiryDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(expiryDate);
  if (dateOnly && expiry.toISOString().slice(0, 10) !== expiryDate) return null;
  const expiryDay = dateOnly ? expiryDate : malaysiaCalendarDate.format(expiry);
  const today = malaysiaCalendarDate.format(new Date());
  return (Date.parse(expiryDay) - Date.parse(today)) / 86_400_000;
}

export function calculateDiscount(expiryDate) {
  const daysLeft = calculateDaysLeft(expiryDate);

  if (daysLeft === null) return { daysLeft, discountPercentage: 0, status: 'invalid' };

  if (daysLeft < 0) {
    return { daysLeft, discountPercentage: 0, status: 'expired' };
  }

  const discountPercentage = discountForDaysLeft(daysLeft);
  const status = daysLeft === 0 ? 'expiring_today' : 'active';
  return { daysLeft, discountPercentage, status };
}

// The five-tier time-decay schedule: 70% on the last day (or expiry day), 50% two days
// before, 40% three days before, 20% within a week, otherwise full price.
export function discountForDaysLeft(daysLeft) {
  if (daysLeft === null || daysLeft === undefined || daysLeft < 0) return 0;
  if (daysLeft <= 1) return 70;
  if (daysLeft <= 3) return daysLeft === 2 ? 50 : 40;
  if (daysLeft <= 7) return 20;
  return 0;
}

// The same schedule as steps, for the price ladders on the product and submit pages.
export const PRICE_STEPS = [
  { percent: 0, when: '8+ days left', match: (d) => d > 7 },
  { percent: 20, when: '4–7 days left', match: (d) => d >= 4 && d <= 7 },
  { percent: 40, when: '3 days left', match: (d) => d === 3 },
  { percent: 50, when: '2 days left', match: (d) => d === 2 },
  { percent: 70, when: '0–1 day left', match: (d) => d >= 0 && d <= 1 },
];

// Index of the step that applies with `daysLeft` days to go; -1 without a date or once expired.
export function priceStepIndex(daysLeft) {
  if (daysLeft === null || daysLeft === undefined || daysLeft < 0) return -1;
  return PRICE_STEPS.findIndex((s) => s.match(daysLeft));
}

export function computeFinalPrice(originalPrice, discountPercentage) {
  return parseFloat((originalPrice * (1 - discountPercentage / 100)).toFixed(2));
}

export function getDiscountBadgeColor(discountPercentage) {
  if (discountPercentage >= 70) return '#dc3545';
  if (discountPercentage >= 40) return '#fd7e14';
  if (discountPercentage >= 20) return '#ffc107';
  return '#28a745';
}

export function getDaysLeftLabel(daysLeft) {
  if (daysLeft === null) return 'Invalid expiry date';
  if (daysLeft < 0) return 'Expired';
  if (daysLeft === 0) return 'Expires Today!';
  if (daysLeft === 1) return '1 day left';
  return `${daysLeft} days left`;
}
