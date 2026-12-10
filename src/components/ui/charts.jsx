import {
  ResponsiveContainer, AreaChart, Area, BarChart, Bar, LineChart, Line, XAxis, YAxis,
  CartesianGrid, Tooltip, ReferenceDot, ReferenceLine,
} from 'recharts';
import { compact } from './format';

// Chart chrome follows the dataviz spec: hairline solid grid, recessive axes, 2px lines,
// ~10% area wash, bars ≤ 24px with 4px rounded data ends, crosshair tooltips.
const INK_2 = '#55605A';
const GRID = '#E7E7E7';
const AXIS = '#C2C2C2';
const SERIES = '#1F7A4F';
const MUTED = '#9AA49F';
const tick = { fill: INK_2, fontSize: 11 };

function TooltipBox({ active, payload, label, format, names, reverse = false, total }) {
  if (!active || !payload?.length) return null;
  const rows = reverse ? [...payload].reverse() : payload;
  return (
    <div className="chart-tooltip">
      <div className="t-title">{label}</div>
      {rows.map((p) => (
        <div key={p.dataKey} className="t-row">
          <span className="t-key" style={{ background: p.color || p.stroke || p.fill }} />
          <span className="t-value">{format ? format(p.value, p.dataKey) : p.value}</span>
          <span className="t-name">{names?.[p.dataKey] ?? p.name}</span>
        </div>
      ))}
      {total && (
        <div className="t-row t-total">
          <span className="t-key" />
          <span className="t-value">{format ? format(total.value) : total.value}</span>
          <span className="t-name">{total.name}</span>
        </div>
      )}
    </div>
  );
}

// Single-series trend over time. The card title names the series, so no legend box.
export function TrendChart({ data, name, format, height = 240 }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
        <defs>
          <linearGradient id="trendWash" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={SERIES} stopOpacity={0.14} />
            <stop offset="100%" stopColor={SERIES} stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey="label" tick={tick} tickLine={false} axisLine={{ stroke: AXIS }} interval="preserveStartEnd" minTickGap={24} />
        <YAxis tick={tick} tickLine={false} axisLine={false} width={48} tickFormatter={compact} allowDecimals={false} />
        <Tooltip cursor={{ stroke: AXIS, strokeWidth: 1 }} content={<TooltipBox format={format} names={{ value: name }} />} />
        <Area type="monotone" dataKey="value" name={name} stroke={SERIES} strokeWidth={2} fill="url(#trendWash)"
          dot={false} activeDot={{ r: 4.5, fill: SERIES, stroke: '#fff', strokeWidth: 2 }} isAnimationActive animationDuration={600} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

// Magnitude by category in order (e.g. orders by hour). One hue; `highlight` keys get the
// accent and the rest go muted (emphasis form) when a story is about specific bars.
export function ColumnChart({ data, name, format, height = 200, highlight }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap={2}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey="label" tick={tick} tickLine={false} axisLine={{ stroke: AXIS }} interval="preserveStartEnd" minTickGap={10} />
        <YAxis tick={tick} tickLine={false} axisLine={false} width={36} tickFormatter={compact} allowDecimals={false} />
        <Tooltip cursor={{ fill: 'rgba(31,122,79,0.06)' }} content={<TooltipBox format={format} names={{ value: name }} />} />
        <Bar dataKey="value" name={name} maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive animationDuration={600}
          shape={(props) => {
            const { x, y, width, height: h, payload } = props;
            const fill = highlight && !highlight.includes(payload.key ?? payload.label) ? MUTED : SERIES;
            if (!h) return null;
            const r = Math.min(4, width / 2, h);
            return <path d={`M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + width - r} Q${x + width},${y} ${x + width},${y + r} V${y + h} Z`} fill={fill} />;
          }}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}

// Part-to-whole over time: each column is one whole (e.g. a month's gross sales) split into
// 2-4 parts stacked in a fixed order (series[0] at the bottom). A 2px surface gap separates the
// parts and only the top part gets the rounded data end. Identity is never colour alone: a
// legend sits above the plot and the card's table view lists every value.
export function StackedColumnChart({ data, series, format, axisFormat = compact, totalKey, totalName = 'Total', height = 240 }) {
  const names = Object.fromEntries(series.map((s) => [s.key, s.name]));
  return (
    <div>
      <div className="segbar-legend" style={{ marginTop: 0, marginBottom: '0.5rem', paddingLeft: '0.6rem' }} aria-hidden="true">
        {[...series].reverse().map((s) => <span key={s.key}><i style={{ background: s.color }} /> {s.name}</span>)}
      </div>
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap="28%">
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey="label" tick={tick} tickLine={false} axisLine={{ stroke: AXIS }} interval="preserveStartEnd" minTickGap={10} />
          <YAxis tick={tick} tickLine={false} axisLine={false} width={72} tickFormatter={axisFormat} />
          <Tooltip
            cursor={{ fill: 'rgba(31,122,79,0.06)' }}
            content={(props) => (
              <TooltipBox {...props} format={format} names={names} reverse
                total={totalKey ? { name: totalName, value: props.payload?.[0]?.payload?.[totalKey] } : null} />
            )}
          />
          {series.map((s, i) => (
            <Bar key={s.key} dataKey={s.key} name={s.name} stackId="stack" fill={s.color} maxBarSize={44} isAnimationActive animationDuration={600}
              shape={(props) => {
                const { x, y, width, height: h, payload } = props;
                if (!(h > 0)) return null;
                const onTop = series.slice(i + 1).every((t) => !(payload[t.key] > 0));
                const onBottom = series.slice(0, i).every((t) => !(payload[t.key] > 0));
                const hh = h - (onBottom ? 0 : 2);
                if (hh <= 0) return null;
                const r = onTop ? Math.min(4, width / 2, hh) : 0;
                return <path d={`M${x},${y + hh} V${y + r} Q${x},${y} ${x + r},${y} H${x + width - r} Q${x + width},${y} ${x + width},${y + r} V${y + hh} Z`} fill={s.color} />;
              }}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// Cost-volume-profit chart: monthly commission revenue vs fixed costs across GMV.
// Same unit (RM) on one axis; fixed costs are context (muted, direct-labelled).
export function CvpChart({ data, breakEven, current, format, height = 280 }) {
  const names = { revenue: 'Commission revenue', fixed: 'Fixed costs' };
  const maxX = data[data.length - 1]?.gmv || 0;
  return (
    <div>
      <div className="segbar-legend" style={{ marginTop: 0, marginBottom: '0.5rem' }} aria-hidden="true">
        <span><i style={{ background: SERIES, height: 2, width: 14 }} /> Commission revenue</span>
        <span><i style={{ background: MUTED, height: 2, width: 14 }} /> Monthly fixed costs</span>
      </div>
      <ResponsiveContainer width="100%" height={height}>
        <LineChart data={data} margin={{ top: 12, right: 24, bottom: 4, left: 0 }}>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey="gmv" type="number" domain={[0, maxX]} tick={tick} tickLine={false} axisLine={{ stroke: AXIS }}
            tickFormatter={(v) => `RM ${compact(v)}`} label={{ value: 'Monthly GMV', position: 'insideBottomRight', offset: -2, fill: INK_2, fontSize: 11 }} />
          <YAxis tick={tick} tickLine={false} axisLine={false} width={56} tickFormatter={(v) => `RM ${compact(v)}`} />
          <Tooltip cursor={{ stroke: AXIS, strokeWidth: 1 }}
            labelFormatter={(v) => `GMV ${format(v)}`}
            content={<TooltipBox format={(v) => format(v)} names={names} />} />
          <Line type="linear" dataKey="fixed" stroke={MUTED} strokeWidth={2} dot={false} isAnimationActive={false} />
          <Line type="linear" dataKey="revenue" stroke={SERIES} strokeWidth={2} dot={false} activeDot={{ r: 4.5, fill: SERIES, stroke: '#fff', strokeWidth: 2 }} />
          {Number.isFinite(breakEven) && breakEven <= maxX && (
            <>
              <ReferenceLine x={breakEven} stroke={AXIS} strokeWidth={1}
                label={{ value: `Break-even ${format(breakEven)}`, position: 'top', fill: '#17201B', fontSize: 11, fontWeight: 600 }} />
              <ReferenceDot x={breakEven} y={data[0]?.fixed} r={5} fill={SERIES} stroke="#fff" strokeWidth={2} />
            </>
          )}
          {Number.isFinite(current) && current > 0 && current <= maxX && (
            <ReferenceLine x={current} stroke={SERIES} strokeOpacity={0.5} strokeWidth={1}
              label={{ value: 'Now', position: 'insideTopLeft', fill: INK_2, fontSize: 11 }} />
          )}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
