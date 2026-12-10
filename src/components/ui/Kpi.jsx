import CountUp from './CountUp';
import Icon from './Icon';
import { signedPct } from './format';

// Stat tile: label · value · delta vs the previous period. Clicking a tile selects the metric
// shown in the main chart (aria-pressed). `upIsGood` sets the delta colour direction.
export function KpiTile({ label, value, format, delta, periodLabel, active, onClick, upIsGood = true, hint }) {
  const d = signedPct(delta);
  const dir = delta === null || delta === undefined || !Number.isFinite(delta) || Math.abs(delta) < 0.005 ? 'flat' : delta > 0 ? 'up' : 'down';
  const tone = dir === 'flat' ? 'flat' : (dir === 'up') === upIsGood ? 'up' : 'down';
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag className={`kpi${onClick ? '' : ' static'}`} onClick={onClick} aria-pressed={onClick ? !!active : undefined} type={onClick ? 'button' : undefined} title={hint}>
      <div className="kpi-label">{label}</div>
      <div className="kpi-value"><CountUp value={value} format={format} /></div>
      <div className={`kpi-delta ${tone}`}>
        {d ? (
          <>
            <Icon name={dir === 'down' ? 'arrowDown' : dir === 'up' ? 'arrowUp' : 'minus'} size={12} strokeWidth={2.5} />
            {d} <span className="vs">vs previous {periodLabel}</span>
          </>
        ) : (
          <span className="vs">No earlier data to compare</span>
        )}
      </div>
    </Tag>
  );
}

export function KpiRow({ children }) {
  return <div className="card"><div className="kpi-row">{children}</div></div>;
}

// Stat tile without a period comparison: label · value · optional note (tone good/bad
// always comes with words in the note, never colour alone). Non-finite values show a dash.
export function StatTile({ label, value, format = (v) => v, note, tone }) {
  return (
    <div className="kpi static">
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{Number.isFinite(value) ? <CountUp value={value} format={format} /> : '—'}</div>
      {note && <div className={`kpi-note${tone ? ` ${tone}` : ''}`}>{note}</div>}
    </div>
  );
}
