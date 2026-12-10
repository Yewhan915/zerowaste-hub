import Icon from './Icon';
import { pct } from './format';

// Ranked horizontal bars: name and value on one line, a thin bar under it. Largest first,
// one hue. Values are printed, so the bar never carries a number on its own.
export function RankedBars({ rows, format = (v) => v, sub, empty = 'No data yet' }) {
  if (!rows?.length) return <p className="faint" style={{ fontSize: '0.84rem' }}>{empty}</p>;
  const max = Math.max(...rows.map((r) => r.value), 0) || 1;
  return (
    <div className="rank-list">
      {rows.map((r, i) => (
        <div className="rank-row" key={r.key ?? i}>
          <span className="rank-name" title={r.label}>{r.label}{sub && <small>{sub(r)}</small>}</span>
          <span className="rank-value">{format(r.value, r)}</span>
          <div className="rank-track"><div className="rank-bar" style={{ width: `${(r.value / max) * 100}%`, animationDelay: `${i * 40}ms` }} /></div>
        </div>
      ))}
    </div>
  );
}

// Meter list: one ratio per row against its own whole (e.g. sell-through by category).
export function MeterList({ rows, empty = 'No finished batches yet' }) {
  if (!rows?.length) return <p className="faint" style={{ fontSize: '0.84rem' }}>{empty}</p>;
  return (
    <div className="rank-list">
      {rows.map((r, i) => (
        <div className="rank-row" key={r.key ?? i}>
          <span className="rank-name">{r.label}<small>{r.sold} of {r.supplied} units</small></span>
          <span className="rank-value">{pct(r.rate)}</span>
          <div className="rank-track"><div className="rank-bar" style={{ width: `${r.rate * 100}%`, animationDelay: `${i * 40}ms` }} /></div>
        </div>
      ))}
    </div>
  );
}

// Tall segmented bar: one whole split into ≤ 6 ordered parts, share printed where it fits.
export function SegmentedBar({ parts, colors, label }) {
  const total = parts.reduce((t, p) => t + p.value, 0);
  if (!total) return <p className="faint" style={{ fontSize: '0.84rem' }}>No sales yet</p>;
  return (
    <div>
      <div className="segbar" role="img" aria-label={`${label}: ${parts.map((p) => `${p.label} ${pct(p.value / total)}`).join(', ')}`}>
        {parts.filter((p) => p.value > 0).map((p) => {
          const share = p.value / total;
          const light = p.ink === 'dark';
          return (
            <div key={p.key} className="segbar-block" title={`${p.label}: ${pct(share)}`}
              style={{ flex: `${share} 1 0`, background: colors[p.key], color: light ? '#17201B' : '#fff' }}>
              {share >= 0.09 ? pct(share) : ''}
            </div>
          );
        })}
      </div>
      <div className="segbar-legend">
        {parts.map((p) => <span key={p.key}><i style={{ background: colors[p.key] }} />{p.label}</span>)}
      </div>
    </div>
  );
}

const TONE_ICON = { action: 'bolt', warn: 'alert', info: 'info', good: 'checkCircle' };
const TONE_TAG = { action: 'Action', warn: 'Watch', info: 'Note', good: 'Good' };

// Rule-based recommendations; tone always has an icon and a word, never colour alone.
export function InsightList({ items, empty = 'Nothing needs attention right now.' }) {
  if (!items?.length) return <div className="insight"><span className="insight-icon good"><Icon name="checkCircle" size={16} /></span><div className="insight-detail" style={{ alignSelf: 'center' }}>{empty}</div></div>;
  return (
    <div className="insight-list">
      {items.map((it) => (
        <div className="insight" key={it.id}>
          <span className={`insight-icon ${it.tone}`}><Icon name={TONE_ICON[it.tone]} size={16} /></span>
          <div>
            <div className={`insight-tag ${it.tone}`}>{TONE_TAG[it.tone]}</div>
            <div className="insight-title">{it.title}</div>
            <div className="insight-detail">{it.detail}</div>
          </div>
        </div>
      ))}
    </div>
  );
}
