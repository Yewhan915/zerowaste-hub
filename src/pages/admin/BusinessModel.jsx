import { useEffect, useMemo, useRef, useState } from 'react';
import { collection, doc, query, setDoc, serverTimestamp, Timestamp, where } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { useAuth } from '../../contexts/AuthContext';
import { useLive, usePlatformSettings } from '../../hooks/useLive';
import DashboardShell from '../../components/DashboardShell';
import ChartCard from '../../components/ui/ChartCard';
import { CvpChart } from '../../components/ui/charts';
import { StatTile } from '../../components/ui/Kpi';
import { SegmentedBar } from '../../components/ui/Lists';
import { DemoBadge } from '../../components/ui/Bits';
import { useToast } from '../../components/ui/Toast';
import Icon from '../../components/ui/Icon';
import { rm, int, pct, dateTime, rateText } from '../../components/ui/format';
import { summarizeSales, periodRange } from '../../utils/analytics';
import { round2 } from '../../utils/ledger';
import {
  SCENARIOS, PILOT_TARGET, computeFixedCosts, breakEvenGmv, breakEvenOrdersPerDay,
  recommendCommissionRate, pilotTargetGmv, monthlyProfit,
} from '../../utils/businessModel';

// Admin page that derives the commission rate from Sibu operating costs (cost-volume-profit):
// fixed costs per scenario → break-even GMV → the rate that breaks even at the pilot target.
const KEYS = ['lean', 'base', 'growth'];
const RATES = [0.1, 0.12, 0.15, 0.18, 0.2, 0.25];
const clone = (x) => JSON.parse(JSON.stringify(x));
const toNum = (v) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : 0; };
const perDay = (x) => (Number.isFinite(x) ? x.toFixed(1) : '—');
const SPLIT_COLORS = { vendor: '#1F7A4F', platform: '#9AA49F' };

// Round the chart's x-axis up to a tidy value (1, 2, 2.5 or 5 × 10^n).
function niceMax(x) {
  const p = 10 ** Math.floor(Math.log10(x));
  const m = x / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
}

export default function BusinessModel() {
  const { currentUser } = useAuth();
  const toast = useToast();
  const { settings, rate: savedRate, loading } = usePlatformSettings();
  const [since] = useState(() => periodRange(30).start);
  const sales = useLive(() => query(collection(db, 'sales'), where('createdAt', '>=', Timestamp.fromDate(since))), []);

  const [scenario, setScenario] = useState('lean');
  const [model, setModel] = useState(() => clone(SCENARIOS));
  const [target, setTarget] = useState({ markets: PILOT_TARGET.markets, ordersPerMarketPerDay: PILOT_TARGET.ordersPerMarketPerDay, aov: PILOT_TARGET.aov });
  const [feesPct, setFeesPct] = useState('0');
  const [ratePct, setRatePct] = useState('');
  const [saving, setSaving] = useState(false);
  const hydrated = useRef(false);

  // Start from the saved assumptions (once), so the page shows what the rate was based on.
  useEffect(() => {
    if (loading || hydrated.current) return;
    hydrated.current = true;
    setRatePct(String(Number((savedRate * 100).toFixed(2))));
    const cm = settings?.costModel;
    if (!cm) return;
    if (SCENARIOS[cm.scenario]) {
      setScenario(cm.scenario);
      setModel((m) => ({
        ...m,
        [cm.scenario]: {
          ...m[cm.scenario],
          staff: m[cm.scenario].staff.map((s, i) => ({ ...s, ...(cm.staff?.[i] || {}) })),
          other: m[cm.scenario].other.map((o, i) => ({ ...o, ...(cm.other?.[i] || {}) })),
        },
      }));
    }
    if (cm.target) setTarget((t) => ({ ...t, markets: cm.target.markets ?? t.markets, ordersPerMarketPerDay: cm.target.ordersPerMarketPerDay ?? t.ordersPerMarketPerDay, aov: cm.target.aov ?? t.aov }));
    if (typeof cm.variableRate === 'number') setFeesPct(String(Number((cm.variableRate * 100).toFixed(2))));
  }, [loading, settings, savedRate]);

  const costs = useMemo(() => Object.fromEntries(KEYS.map((k) => [k, computeFixedCosts(model[k])])), [model]);
  const c = costs[scenario];
  const F = c.total;
  const v = toNum(feesPct) / 100;
  const rate = toNum(ratePct) / 100;
  const rateValid = ratePct !== '' && rate > 0 && rate <= 0.5;
  const aov = toNum(target.aov);
  const targetOrders = toNum(target.markets) * toNum(target.ordersPerMarketPerDay);
  const targetGmv = pilotTargetGmv({ ...target, days: 30 });
  const rec = recommendCommissionRate({ fixedCosts: F, targetGmv, variableRate: v });
  const be = breakEvenGmv(F, rate, v);
  const beOrders = breakEvenOrdersPerDay(F, rate, aov, v);
  const profitAtTarget = monthlyProfit(targetGmv, rate, F, v);
  const actual = summarizeSales(sales.data);
  const hasDemo = sales.data.some((s) => s.seed);

  const cvp = useMemo(() => {
    const maxX = niceMax(Math.max(Number.isFinite(be) ? be * 1.5 : 0, targetGmv * 1.25, actual.gmv * 1.25, 1000));
    return Array.from({ length: 41 }, (_, i) => {
      const gmv = (maxX * i) / 40;
      return { gmv, revenue: round2(gmv * Math.max(0, rate - v)), fixed: round2(F) };
    });
  }, [be, targetGmv, actual.gmv, rate, v, F]);

  const rates = [...new Set([...RATES, ...(rateValid ? [Number(rate.toFixed(4))] : [])])].sort((a, b) => a - b);
  const orderCommission = round2(aov * rate);
  const orderVendor = round2(aov - orderCommission);

  function editStaff(i, field, value) {
    setModel((m) => ({ ...m, [scenario]: { ...m[scenario], staff: m[scenario].staff.map((s, j) => (j === i ? { ...s, [field]: value } : s)) } }));
  }
  function editOther(i, value) {
    setModel((m) => ({ ...m, [scenario]: { ...m[scenario], other: m[scenario].other.map((o, j) => (j === i ? { ...o, monthly: value } : o)) } }));
  }
  function resetScenario() {
    setModel((m) => ({ ...m, [scenario]: clone(SCENARIOS[scenario]) }));
  }

  async function save() {
    if (!rateValid) return;
    setSaving(true);
    try {
      await setDoc(doc(db, 'settings', 'platform'), {
        commissionRate: Number(rate.toFixed(4)),
        costModel: {
          scenario,
          fixedCosts: round2(c.total),
          wages: round2(c.wages),
          statutory: round2(c.statutory),
          other: model[scenario].other.map(({ item, monthly }) => ({ item, monthly: toNum(monthly) })),
          staff: model[scenario].staff.map(({ role, monthlyWage, fte }) => ({ role, monthlyWage: toNum(monthlyWage), fte: toNum(fte) })),
          otherTotal: round2(c.other),
          target: { markets: toNum(target.markets), ordersPerMarketPerDay: toNum(target.ordersPerMarketPerDay), aov, days: 30 },
          variableRate: v,
          requiredRate: Number.isFinite(rec.required) ? Number(rec.required.toFixed(4)) : null,
          recommendedRate: rec.rate,
        },
        updatedAt: serverTimestamp(),
        updatedBy: currentUser?.uid || null,
      }, { merge: true });
      toast.show({ tone: 'good', title: `Commission set to ${rateText(rate)}`, message: 'New orders use this rate. Orders already placed keep the rate they were placed at.' });
    } catch (err) {
      toast.show({ tone: 'bad', title: 'Could not save the rate', message: err.message });
    } finally {
      setSaving(false);
    }
  }

  const coverage = F > 0 ? actual.commission / F : 0;
  const whatIf = round2(actual.gmv * Math.max(0, rate - v));

  return (
    <DashboardShell
      role="admin"
      title="Business model"
      subtitle="How the platform earns money: a commission on each sale, set from Sibu operating costs."
      actions={<span className="pill pill-good"><Icon name="tag" size={12} /> Live rate {rateText(savedRate)}</span>}
    >
      <div className="stack">
        <section className="card" aria-label="Key figures">
          <div className="kpi-row">
            <StatTile label="Recommended rate" value={rec.rate} format={rateText}
              note={rec.capped ? 'Capped at 25%: see Commission rate' : 'Breaks even at the pilot target'} />
            <StatTile label="Fixed costs a month" value={F} format={(x) => rm(x, 0)} note={`${SCENARIOS[scenario].label} scenario`} />
            <StatTile label="Break-even GMV a month" value={be} format={(x) => rm(x, 0)} note={`At ${rateText(rate)} commission`} />
            <StatTile label="Break-even orders a day" value={beOrders} format={(x) => x.toFixed(1)}
              note={Number.isFinite(beOrders) ? `${beOrders <= targetOrders ? 'Within' : 'Above'} the target of ${int(targetOrders)} a day` : 'Set a rate above 0%'}
              tone={Number.isFinite(beOrders) ? (beOrders <= targetOrders ? 'good' : 'bad') : undefined} />
            <StatTile label="Profit at pilot target" value={profitAtTarget} format={(x) => rm(x, 0)}
              note={profitAtTarget >= 0 ? 'Monthly profit' : 'Monthly loss'} tone={profitAtTarget >= 0 ? 'good' : 'bad'} />
            <StatTile label="Commission, last 30 days" value={actual.commission} format={(x) => rm(x, 0)}
              note={<>Covers {pct(coverage)} of fixed costs {hasDemo && <DemoBadge />}</>} />
          </div>
        </section>

        <div className="grid grid-main">
          <section className="card" aria-label="Monthly fixed costs">
            <div className="chart-head">
              <div>
                <h3 className="card-title">Monthly fixed costs in Sibu</h3>
                <p className="card-sub">{SCENARIOS[scenario].description} Edit any figure to see the effect.</p>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={resetScenario}><Icon name="refresh" size={14} /> Reset</button>
            </div>
            <div className="tabs" role="tablist" aria-label="Cost scenario" style={{ margin: '0 1.35rem 0' }}>
              {KEYS.map((k) => (
                <button key={k} type="button" role="tab" className="tab" aria-selected={scenario === k} onClick={() => setScenario(k)}>
                  {SCENARIOS[k].label} <span className="count">{rm(costs[k].total, 0)}</span>
                </button>
              ))}
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Staff</th>
                    <th scope="col" className="num">Full-time wage</th>
                    <th scope="col" className="num">FTE</th>
                    <th scope="col" className="num">Employer EPF, SOCSO, EIS</th>
                    <th scope="col" className="num">Cost a month</th>
                  </tr>
                </thead>
                <tbody>
                  {c.staffLines.map((s, i) => (
                    <tr key={`${scenario}-s${i}`}>
                      <td>{s.role}<div className="cell-sub">{s.source}</div></td>
                      <td className="num">
                        <input className="cell-input" type="number" min="0" step="50" aria-label={`${s.role} monthly wage`}
                          value={model[scenario].staff[i].monthlyWage} onChange={(e) => editStaff(i, 'monthlyWage', e.target.value)} />
                      </td>
                      <td className="num">
                        <input className="cell-input narrow" type="number" min="0" max="1" step="0.1" aria-label={`${s.role} full-time equivalent`}
                          value={model[scenario].staff[i].fte} onChange={(e) => editStaff(i, 'fte', e.target.value)} />
                      </td>
                      <td className="num">{rm(s.statutory)}</td>
                      <td className="num">{rm(s.cost)}</td>
                    </tr>
                  ))}
                </tbody>
                <tbody>
                  <tr className="subhead"><th scope="colgroup" colSpan={4}>Other costs</th><th scope="col" className="num">Cost a month</th></tr>
                  {c.otherLines.map((o, i) => (
                    <tr key={`${scenario}-o${i}`}>
                      <td colSpan={4}>{o.item}<div className="cell-sub">{o.source}</div></td>
                      <td className="num">
                        <input className="cell-input" type="number" min="0" step="50" aria-label={`${o.item} per month`}
                          value={model[scenario].other[i].monthly} onChange={(e) => editOther(i, e.target.value)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={4}>Total · wages {rm(c.wages, 0)} + employer contributions {rm(c.statutory, 0)} + other {rm(c.other, 0)}</td>
                    <td className="num">{rm(c.total)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <p className="card-foot">
              Employer contributions: EPF 13% of wages up to RM5,000 (12% above), SOCSO 1.75% and EIS 0.2% of wages up to RM6,000.
            </p>
          </section>

          <section className="card" aria-label="Commission rate">
            <div className="chart-head">
              <div>
                <h3 className="card-title">Commission rate</h3>
                <p className="card-sub">The rate that breaks even at the pilot target, rounded up to a whole percent.</p>
              </div>
            </div>
            <div className="card-body" style={{ paddingTop: '0.4rem' }}>
              <div className="form-grid-3">
                <label>Partner markets
                  <input className="form-control" type="number" min="1" step="1" value={target.markets} onChange={(e) => setTarget({ ...target, markets: e.target.value })} />
                </label>
                <label>Orders per market a day
                  <input className="form-control" type="number" min="0" step="1" value={target.ordersPerMarketPerDay} onChange={(e) => setTarget({ ...target, ordersPerMarketPerDay: e.target.value })} />
                </label>
                <label>Average order (RM)
                  <input className="form-control" type="number" min="1" step="0.5" value={target.aov} onChange={(e) => setTarget({ ...target, aov: e.target.value })} />
                </label>
              </div>

              <div className="calc-lines">
                <div className="line"><span>Target GMV a month</span><strong>{rm(targetGmv, 0)}</strong></div>
                <div className="cell-sub" style={{ marginTop: '-0.3rem' }}>
                  {int(toNum(target.markets))} markets × {int(toNum(target.ordersPerMarketPerDay))} orders × 30 days × {rm(aov)}
                </div>
                <div className="line"><span>Fixed costs ({SCENARIOS[scenario].label})</span><strong>{rm(F, 0)}</strong></div>
                <div className="line"><span>Break-even rate = costs ÷ GMV{v ? ' + fees' : ''}</span><strong>{pct(rec.required, 2)}</strong></div>
                <div className="line calc-total"><span>Recommended rate</span><span className="hero-figure">{rateText(rec.rate)}</span></div>
              </div>
              {rec.capped && (
                <div className="alert alert-warn" style={{ marginTop: '0.75rem', marginBottom: 0 }}>
                  <Icon name="alert" size={16} />
                  <span>Breaking even would need more than 25%. Lower the costs or raise the target instead of raising the rate.</span>
                </div>
              )}

              <hr className="divider" />

              <label className="label" htmlFor="platform-rate">Platform commission rate (%)</label>
              <div className="row" style={{ flexWrap: 'wrap' }}>
                <input id="platform-rate" className="form-control" style={{ maxWidth: 110 }} type="number" min="0.5" max="50" step="0.5"
                  value={ratePct} onChange={(e) => setRatePct(e.target.value)} aria-invalid={!rateValid} />
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setRatePct(String(Number((rec.rate * 100).toFixed(2))))}>
                  Use {rateText(rec.rate)}
                </button>
                <button type="button" className="btn btn-primary btn-sm" disabled={!rateValid || saving} onClick={save}>
                  <Icon name="check" size={14} /> {saving ? 'Saving…' : 'Save rate'}
                </button>
              </div>
              <p className="field-hint">
                {rateValid ? '' : 'Enter a rate between 0.5% and 50%. '}
                Live rate {rateText(savedRate)}
                {settings?.updatedAt ? `, saved ${dateTime(settings.updatedAt)}` : ' (default, not saved yet)'}. A new rate applies to new orders only.
              </p>

              <label className="label" htmlFor="fees" style={{ marginTop: '0.9rem' }}>Payment fees (% of GMV)</label>
              <input id="fees" className="form-control" style={{ maxWidth: 110 }} type="number" min="0" max="10" step="0.1" value={feesPct} onChange={(e) => setFeesPct(e.target.value)} />
              <p className="field-hint">0 while customers pay at the market. Enter the gateway fee if online payment is added.</p>
            </div>
          </section>
        </div>

        <div className="grid grid-main">
          <ChartCard
            title="Break-even chart"
            subtitle={`Commission revenue at ${rateText(rate)}${v ? ' (after payment fees)' : ''} against monthly fixed costs`}
            table={{
              columns: [
                { key: 'gmv', label: 'Monthly GMV', format: (x) => rm(x, 0) },
                { key: 'revenue', label: 'Commission', format: (x) => rm(x, 0) },
                { key: 'fixed', label: 'Fixed costs', format: (x) => rm(x, 0) },
                { key: 'profit', label: 'Profit', format: (x) => rm(x, 0) },
              ],
              rows: cvp.filter((_, i) => i % 4 === 0).map((p) => ({ ...p, profit: p.revenue - p.fixed })),
            }}
          >
            <CvpChart data={cvp} breakEven={be} current={actual.gmv} format={(x) => rm(x, 0)} />
          </ChartCard>

          <section className="card" aria-label="Who pays what">
            <div className="chart-head">
              <div>
                <h3 className="card-title">Who pays what</h3>
                <p className="card-sub">One {rm(aov)} order at {rateText(rate)} commission</p>
              </div>
            </div>
            <div className="card-body" style={{ paddingTop: '0.4rem' }}>
              <SegmentedBar label="Split of one order" colors={SPLIT_COLORS} parts={[
                { key: 'vendor', label: `Vendor keeps ${rm(orderVendor)}`, value: orderVendor },
                { key: 'platform', label: `Platform earns ${rm(orderCommission)}`, value: orderCommission, ink: 'dark' },
              ]} />
              <ul className="why-list">
                <li><Icon name="check" size={16} /><div><strong>Vendors pay only when food sells.</strong> No sign-up or listing fee, so trying the platform costs a market trader nothing.</div></li>
                <li><Icon name="check" size={16} /><div><strong>Customers pay no fee.</strong> They already pay up to 70% less. The vendor pays, from money it gets back on stock that would otherwise be thrown away.</div></li>
                <li><Icon name="check" size={16} /><div><strong>Pickup only, no riders.</strong> With no delivery cost, the rate stays well below the 25% ceiling Grab Malaysia set for food merchants in 2021.</div></li>
              </ul>
            </div>
          </section>
        </div>

        <section className="card" aria-label="Sensitivity">
          <div className="chart-head">
            <div>
              <h3 className="card-title">Orders a day needed to break even</h3>
              <p className="card-sub">
                By commission rate and cost scenario, at {rm(aov)} an order. A tick marks cells within the pilot target of {int(targetOrders)} orders a day.
              </p>
            </div>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Commission</th>
                  {KEYS.map((k) => <th scope="col" key={k} className="num">{SCENARIOS[k].label}<div className="cell-sub">{rm(costs[k].total, 0)} a month</div></th>)}
                </tr>
              </thead>
              <tbody>
                {rates.map((r) => {
                  const selected = rateValid && Math.abs(r - rate) < 1e-6;
                  return (
                    <tr key={r} className={selected ? 'is-current' : undefined}>
                      <td>{rateText(r)} {selected && <span className="pill pill-good" style={{ marginLeft: 6 }}>Selected</span>}</td>
                      {KEYS.map((k) => {
                        const o = breakEvenOrdersPerDay(costs[k].total, r, aov, v);
                        const ok = Number.isFinite(o) && o <= targetOrders;
                        return (
                          <td key={k} className="num">
                            <span className={`be-cell${ok ? ' ok' : ''}`}>
                              {ok && <Icon name="check" size={13} strokeWidth={2.5} title="Within the pilot target" />}
                              {perDay(o)} a day
                            </span>
                            <div className="cell-sub">{rm(breakEvenGmv(costs[k].total, r, v), 0)} GMV</div>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="card-foot">
            Last 30 days: {rm(actual.gmv, 0)} GMV from {int(actual.orders)} orders. At {rateText(rate)} that GMV earns {rm(whatIf, 0)}, {pct(F > 0 ? whatIf / F : 0)} of the {SCENARIOS[scenario].label.toLowerCase()} costs.
            {hasDemo && ' Includes simulated demo history.'}
          </p>
        </section>

        <section className="card">
          <div className="card-body">
            <h3 className="card-title">Assumptions and sources</h3>
            <ul className="source-list">
              <li>Salaries: AJobThing average monthly pay in Sarawak by role (admin and operations executive, customer service and digital marketing RM2,500; operations manager RM5,000).</li>
              <li>Minimum wage: Minimum Wages Order 2024, P.U.(A) 376/2024, RM1,700 a month (half-time helper in the lean scenario).</li>
              <li>Employer contributions: EPF Third Schedule (13% up to RM5,000, 12% above); SOCSO 1.75% and EIS 0.2% on wages up to the RM6,000 ceiling.</li>
              <li>Rate ceiling: 25%, the commission ceiling Grab Malaysia announced for Food and Mart merchants on 14 January 2021.</li>
              <li>Pilot target: {int(PILOT_TARGET.markets)} partner markets in Sibu, {PILOT_TARGET.ordersPerMarketPerDay} pickups per market a day, RM{PILOT_TARGET.aov} average order. Office, marketing and bookkeeping costs are planning assumptions to be replaced with quotes.</li>
              <li>Method: cost-volume-profit analysis. The platform breaks even when GMV × (commission − payment fees) = fixed costs.</li>
            </ul>
          </div>
        </section>
      </div>
    </DashboardShell>
  );
}
