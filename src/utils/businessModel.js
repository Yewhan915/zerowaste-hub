// Sibu operating-cost model and cost-volume-profit (break-even) helpers.
// Pure functions: no Firebase imports, so they can be unit-tested and reused by the
// admin Business Model page and the FYP report.
//
// Revenue model: the platform keeps a percentage commission on each sale (paid by the
// vendor, deducted from the vendor's takings). With fixed monthly costs F, commission
// rate c and variable cost ratio v (e.g. payment-gateway fees), the platform breaks
// even when GMV × (c − v) = F, so break-even GMV = F / (c − v).

// Employer statutory contributions (Malaysia, 2025):
//   EPF 13% for monthly wages up to RM5,000, 12% above that (KWSP Third Schedule);
//   SOCSO 1.75% (Employment Injury 1.25% + Invalidity 0.5%) and EIS 0.2%, both on
//   wages up to the RM6,000 ceiling (PERKESO). The SOCSO/EIS tables use wage bands;
//   a flat percentage is a close approximation for planning.
export const EPF_LOW = 0.13;
export const EPF_HIGH = 0.12;
export const EPF_THRESHOLD = 5000;
export const SOCSO_RATE = 0.0175;
export const EIS_RATE = 0.002;
export const SOCSO_EIS_CEILING = 6000;

const num = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);

export function employerContributions(monthlyWage) {
  const wage = num(monthlyWage);
  const capped = Math.min(wage, SOCSO_EIS_CEILING);
  const epf = wage * (wage > EPF_THRESHOLD ? EPF_HIGH : EPF_LOW);
  const socso = capped * SOCSO_RATE;
  const eis = capped * EIS_RATE;
  return { epf, socso, eis, total: epf + socso + eis };
}

// scenario: { staff: [{ role, monthlyWage, fte }], other: [{ item, monthly }] }
// monthlyWage is the full-time monthly wage; fte scales it (0.5 = half-time).
export function computeFixedCosts(scenario) {
  const staffLines = (scenario?.staff || []).map((s) => {
    const paid = num(s.monthlyWage) * num(s.fte ?? 1);
    const statutory = employerContributions(paid).total;
    return { ...s, paid, statutory, cost: paid + statutory };
  });
  const otherLines = (scenario?.other || []).map((o) => ({ ...o, cost: num(o.monthly) }));
  const wages = staffLines.reduce((sum, s) => sum + s.paid, 0);
  const statutory = staffLines.reduce((sum, s) => sum + s.statutory, 0);
  const other = otherLines.reduce((sum, o) => sum + o.cost, 0);
  return { wages, statutory, other, total: wages + statutory + other, staffLines, otherLines };
}

export function breakEvenGmv(fixedCosts, commissionRate, variableRate = 0) {
  const margin = commissionRate - variableRate;
  if (!(margin > 0)) return Infinity;
  return num(fixedCosts) / margin;
}

export function breakEvenOrdersPerDay(fixedCosts, commissionRate, aov, variableRate = 0, days = 30) {
  if (!(aov > 0) || !(days > 0)) return Infinity;
  return breakEvenGmv(fixedCosts, commissionRate, variableRate) / aov / days;
}

export function requiredCommissionRate(fixedCosts, targetGmv, variableRate = 0) {
  if (!(targetGmv > 0)) return Infinity;
  return num(fixedCosts) / targetGmv + variableRate;
}

export function monthlyProfit(gmv, commissionRate, fixedCosts, variableRate = 0) {
  return num(gmv) * (commissionRate - variableRate) - num(fixedCosts);
}

// The default rate: the break-even rate at the pilot target, rounded UP to the next
// whole percent (so the rounded rate still breaks even), kept inside [min, max].
// max defaults to 25%, the commission ceiling Grab Malaysia set for Food and Mart merchants
// (press release, 14 Jan 2021: "Reduction in Commission Ceiling to 25%").
export function recommendCommissionRate({ fixedCosts, targetGmv, variableRate = 0, step = 0.01, min = 0.05, max = 0.25 }) {
  const required = requiredCommissionRate(fixedCosts, targetGmv, variableRate);
  // Work in whole steps with a small tolerance so 0.15 does not become 0.16 through float error.
  const steps = Math.ceil(required / step - 1e-9);
  const rounded = Number.isFinite(steps) ? Number((steps * step).toFixed(6)) : Infinity;
  const rate = Math.min(Math.max(rounded, min), max);
  return { required, rate, capped: rounded > max };
}

export function pilotTargetGmv({ markets, ordersPerMarketPerDay, days, aov }) {
  return num(markets) * num(ordersPerMarketPerDay) * num(days) * num(aov);
}

// ── Assumptions ─────────────────────────────────────────────────────────────
// Salary figures: AJobThing salary comparison tool, Sarawak averages (accessed Dec 2026):
//   admin executive RM2,500, operations manager RM5,000, customer service RM2,500,
//   digital marketing executive RM2,500. Minimum wage RM1,700 (Minimum Wages Order 2024,
//   P.U.(A) 376/2024). Other costs are planning assumptions to be replaced with quotes.
export const SOURCES = {
  ajobthingAdmin: 'AJobThing, admin executive salary in Sarawak (average RM2,500)',
  ajobthingOps: 'AJobThing, operations manager salary in Sarawak (average RM5,000)',
  ajobthingCs: 'AJobThing, customer service salary in Sarawak (average RM2,500)',
  ajobthingDm: 'AJobThing, digital marketing executive salary in Sarawak (average RM2,500)',
  minWage: 'Minimum Wages Order 2024, P.U.(A) 376/2024 (RM1,700 a month)',
  firebase: 'Firebase Blaze free quotas cover pilot traffic; budget is for the domain and overage',
  assumption: 'Planning assumption',
};

export const SCENARIOS = {
  lean: {
    key: 'lean',
    label: 'Lean pilot',
    description: 'Founder-run pilot in Sibu with a half-time helper; no office.',
    staff: [
      { role: 'Founder / operations executive', monthlyWage: 2500, fte: 1, source: SOURCES.ajobthingAdmin },
      { role: 'Market liaison & support (half-time)', monthlyWage: 1700, fte: 0.5, source: SOURCES.minWage },
    ],
    other: [
      { item: 'Marketing (social ads, QR posters at markets)', monthly: 500, source: SOURCES.assumption },
      { item: 'Internet and mobile', monthly: 150, source: SOURCES.assumption },
      { item: 'Bookkeeping and company secretary', monthly: 200, source: SOURCES.assumption },
      { item: 'Cloud hosting, domain, e-mail', monthly: 50, source: SOURCES.firebase },
    ],
  },
  base: {
    key: 'base',
    label: 'Base (Sibu-wide)',
    description: 'Small team covering all partner markets in Sibu, with a shared office.',
    staff: [
      { role: 'Operations manager', monthlyWage: 5000, fte: 1, source: SOURCES.ajobthingOps },
      { role: 'Admin / operations executive', monthlyWage: 2500, fte: 1, source: SOURCES.ajobthingAdmin },
      { role: 'Customer support (half-time)', monthlyWage: 2500, fte: 0.5, source: SOURCES.ajobthingCs },
    ],
    other: [
      { item: 'Marketing (social ads, QR posters at markets)', monthly: 1000, source: SOURCES.assumption },
      { item: 'Shared office and utilities', monthly: 800, source: SOURCES.assumption },
      { item: 'Internet and mobile', monthly: 200, source: SOURCES.assumption },
      { item: 'Bookkeeping and company secretary', monthly: 300, source: SOURCES.assumption },
      { item: 'Cloud hosting, domain, e-mail', monthly: 100, source: SOURCES.firebase },
    ],
  },
  growth: {
    key: 'growth',
    label: 'Growth',
    description: 'Base team plus a marketing executive and a larger campaign budget.',
    staff: [
      { role: 'Operations manager', monthlyWage: 5000, fte: 1, source: SOURCES.ajobthingOps },
      { role: 'Admin / operations executive', monthlyWage: 2500, fte: 1, source: SOURCES.ajobthingAdmin },
      { role: 'Customer support (half-time)', monthlyWage: 2500, fte: 0.5, source: SOURCES.ajobthingCs },
      { role: 'Digital marketing executive', monthlyWage: 2500, fte: 1, source: SOURCES.ajobthingDm },
    ],
    other: [
      { item: 'Marketing (social ads, QR posters at markets)', monthly: 2000, source: SOURCES.assumption },
      { item: 'Shared office and utilities', monthly: 800, source: SOURCES.assumption },
      { item: 'Internet and mobile', monthly: 200, source: SOURCES.assumption },
      { item: 'Bookkeeping and company secretary', monthly: 300, source: SOURCES.assumption },
      { item: 'Cloud hosting, domain, e-mail', monthly: 100, source: SOURCES.firebase },
    ],
  },
};

// Pilot target used to derive the default rate: 10 partner markets in Sibu, 6 pickups per
// market per day, RM18 average basket (demo catalogue mean list price RM10.98 after the
// time-decay discount, about 2–3 units per order). All editable on the Business Model page.
export const PILOT_TARGET = { markets: 10, ordersPerMarketPerDay: 6, days: 30, aov: 18 };

// Fallback when settings/platform has not been saved yet. Equals
// recommendCommissionRate for the lean scenario at PILOT_TARGET (see tests).
export const DEFAULT_COMMISSION_RATE = 0.15;
