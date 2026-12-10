import { useState } from 'react';
import Icon from './Icon';

// Card that owns a chart's title, its controls and the table-view twin (the accessible
// equivalent of the chart: every value is reachable without hovering).
export default function ChartCard({ title, subtitle, actions, table, children, padded = false, style }) {
  const [view, setView] = useState('chart');
  return (
    <section className="card" style={style} aria-label={title}>
      <div className="chart-head">
        <div>
          <h3 className="card-title">{title}</h3>
          {subtitle && <p className="card-sub">{subtitle}</p>}
        </div>
        {actions}
        {table && (
          <div className="seg" role="group" aria-label={`${title}: view`}>
            <button type="button" aria-pressed={view === 'chart'} onClick={() => setView('chart')} title="Chart view"><Icon name="chart" size={14} /></button>
            <button type="button" aria-pressed={view === 'table'} onClick={() => setView('table')} title="Table view"><Icon name="table" size={14} /></button>
          </div>
        )}
      </div>
      <div className={`chart-body${padded ? ' pad' : ''}`}>
        {view === 'table' && table ? <VizTable {...table} /> : children}
      </div>
    </section>
  );
}

export function VizTable({ columns, rows }) {
  return (
    <div className="viz-scroll">
      <table className="viz-table">
        <thead><tr>{columns.map((c) => <th key={c.key} scope="col">{c.label}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.key ?? i}>{columns.map((c) => <td key={c.key}>{c.format ? c.format(r[c.key], r) : r[c.key]}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
