import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ISODate } from '../lib/types';
import { fmtShort, fmtWeekday, round } from '../lib/utils';

/* ---------------------------------------------------------------------------
   Charts are drawn in real pixel coordinates measured from the container.
   Using a fixed viewBox with preserveAspectRatio="none" would stretch the
   axis text horizontally on wide cards — this avoids that entirely.
--------------------------------------------------------------------------- */

export interface SeriesPoint {
  date: ISODate;
  value: number | null;
}

export interface Series {
  name: string;
  color: string;
  points: SeriesPoint[];
  dashed?: boolean;
  area?: boolean;
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(640);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setWidth(el.clientWidth || 640);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, width };
}

const PAD = { top: 16, right: 12, bottom: 24, left: 36 };

interface ChartProps {
  series: Series[];
  height?: number;
  yMin?: number;
  yMax?: number;
  yTicks?: number[];
  unit?: string;
  band?: { from: number; to: number; color?: string; label?: string };
  baseline?: number | null;
  decimals?: number;
}

export function Chart({
  series,
  height = 170,
  yMin,
  yMax,
  yTicks,
  unit = '',
  band,
  baseline = null,
  decimals = 0,
}: ChartProps) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);

  const base = series[0];
  const n = base?.points.length ?? 0;
  const allValues = series.flatMap((s) => s.points.map((p) => p.value)).filter((v): v is number => v !== null);

  const W = Math.max(280, width);
  const H = height;
  const iw = W - PAD.left - PAD.right;
  const ih = H - PAD.top - PAD.bottom;

  if (!n || !allValues.length) {
    return (
      <div ref={ref}>
        <div className="chart-empty" style={{ height }}>
          No data recorded in this period yet.
        </div>
      </div>
    );
  }

  const lo = yMin ?? Math.min(...allValues, band ? band.from : Infinity);
  const hi = yMax ?? Math.max(...allValues, band ? band.to : -Infinity);
  const autoPad = yMin !== undefined && yMax !== undefined ? 0 : (hi - lo || 1) * 0.18;
  const min = yMin ?? lo - autoPad;
  const max = yMax ?? hi + autoPad;
  const span = max - min || 1;

  const x = (i: number) => PAD.left + (n === 1 ? iw / 2 : (i / (n - 1)) * iw);
  const y = (v: number) => PAD.top + ih - ((v - min) / span) * ih;
  const ticks = yTicks ?? niceTicks(min, max, 4);
  const labelEvery = Math.max(1, Math.ceil(n / Math.max(3, Math.floor(iw / 78))));

  const hoverPt = hover !== null && hover < n ? base.points[hover] : null;

  return (
    <div ref={ref} style={{ position: 'relative', width: '100%' }}>
      <svg
        width={W}
        height={H}
        style={{ display: 'block', overflow: 'visible' }}
        role="img"
        aria-label={`${base.name} trend chart`}
        onMouseLeave={() => setHover(null)}
      >
        <defs>
          {series.map((s, si) => (
            <linearGradient key={s.name} id={`grad-${si}-${s.name.replace(/\W/g, '')}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.color} stopOpacity="0.22" />
              <stop offset="100%" stopColor={s.color} stopOpacity="0.01" />
            </linearGradient>
          ))}
        </defs>

        {band && (
          <rect
            x={PAD.left}
            width={iw}
            y={y(Math.min(band.to, max))}
            height={Math.max(0, y(band.from) - y(Math.min(band.to, max)))}
            fill={band.color ?? 'var(--good)'}
            opacity={0.08}
          />
        )}

        {ticks.map((t) => (
          <line
            key={`g${t}`}
            x1={PAD.left}
            x2={W - PAD.right}
            y1={y(t)}
            y2={y(t)}
            stroke="var(--border)"
            strokeWidth="1"
            shapeRendering="crispEdges"
          />
        ))}

        {baseline !== null && (
          <line
            x1={PAD.left}
            x2={W - PAD.right}
            y1={y(baseline)}
            y2={y(baseline)}
            stroke="var(--text-muted)"
            strokeWidth="1"
            strokeDasharray="4 4"
            opacity={0.6}
          />
        )}

        {series.map((s, si) => {
          let d = '';
          let started = false;
          s.points.forEach((p, i) => {
            if (p.value === null) {
              started = false;
              return;
            }
            d += `${started ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)} `;
            started = true;
          });
          if (!d) return null;
          const first = s.points.findIndex((p) => p.value !== null);
          const last = s.points.length - 1 - [...s.points].reverse().findIndex((p) => p.value !== null);
          const area = `${d} L${x(last).toFixed(1)},${PAD.top + ih} L${x(first).toFixed(1)},${PAD.top + ih} Z`;
          return (
            <g key={s.name}>
              {s.area && <path d={area} fill={`url(#grad-${si}-${s.name.replace(/\W/g, '')})`} />}
              <path
                d={d}
                fill="none"
                stroke={s.color}
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray={s.dashed ? '5 4' : undefined}
              />
            </g>
          );
        })}

        {series.map((s) =>
          s.points.map((p, i) =>
            p.value === null ? null : (
              <circle
                key={`${s.name}-${p.date}`}
                cx={x(i)}
                cy={y(p.value)}
                r={hover === i ? 4.2 : n > 45 ? 1.6 : 2.6}
                fill="var(--surface)"
                stroke={s.color}
                strokeWidth="1.9"
              />
            ),
          ),
        )}

        {hover !== null && hover < n && (
          <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={PAD.top + ih} stroke="var(--border-strong)" strokeWidth="1" />
        )}

        {ticks.map((t) => (
          <text key={`yl${t}`} x={PAD.left - 7} y={y(t) + 3.5} textAnchor="end" fill="var(--text-muted)" fontSize="10">
            {round(t, Number.isInteger(t) ? 0 : 1)}
          </text>
        ))}

        {base.points.map((p, i) =>
          i % labelEvery === 0 || i === n - 1 ? (
            <text
              key={`xl${p.date}`}
              x={x(i)}
              y={H - 5}
              textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}
              fill="var(--text-muted)"
              fontSize="10"
            >
              {fmtShort(p.date)}
            </text>
          ) : null,
        )}

        {base.points.map((p, i) => (
          <rect
            key={`hit${p.date}`}
            x={x(i) - iw / Math.max(1, n * 2)}
            y={PAD.top}
            width={Math.max(6, iw / n)}
            height={ih}
            fill="transparent"
            onMouseEnter={() => setHover(i)}
          />
        ))}
      </svg>

      {hoverPt && (
        <div
          style={{
            position: 'absolute',
            left: `${Math.min(88, Math.max(12, (x(hover!) / W) * 100))}%`,
            top: -4,
            transform: 'translate(-50%, -100%)',
            background: 'var(--ink-900)',
            color: '#fff',
            padding: '5px 10px',
            borderRadius: 8,
            fontSize: 11,
            fontWeight: 600,
            pointerEvents: 'none',
            whiteSpace: 'nowrap',
            zIndex: 5,
            boxShadow: 'var(--shadow)',
          }}
        >
          <div style={{ opacity: 0.7, fontSize: 9.5, letterSpacing: '0.04em', textTransform: 'uppercase' }}>
            {fmtWeekday(hoverPt.date)} · {fmtShort(hoverPt.date)}
          </div>
          {series.map((s) => {
            const v = s.points[hover!]?.value ?? null;
            return (
              <div key={s.name} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <span style={{ width: 5, height: 5, borderRadius: 3, background: s.color }} />
                <span style={{ opacity: 0.8 }}>{s.name}</span>
                <span style={{ marginLeft: 'auto', fontWeight: 700 }}>
                  {v === null ? '—' : round(v, decimals)}
                  {unit}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ---------------- bar chart ---------------- */

export function BarChart({
  points,
  height = 150,
  color = 'var(--blue-400)',
  unit = '',
  yMaxOverride,
}: {
  points: SeriesPoint[];
  height?: number;
  color?: string;
  unit?: string;
  yMaxOverride?: number;
}) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const W = Math.max(280, width);
  const H = height;
  const iw = W - PAD.left - PAD.right;
  const ih = H - PAD.top - PAD.bottom;
  const values = points.map((p) => p.value).filter((v): v is number => v !== null);

  if (!values.length) {
    return (
      <div ref={ref}>
        <div className="chart-empty" style={{ height }}>
          No data recorded in this period yet.
        </div>
      </div>
    );
  }

  const max = yMaxOverride ?? Math.max(...values, 1) * 1.15;
  const slot = iw / Math.max(points.length, 1);
  const bw = Math.max(3, Math.min(26, slot * 0.6));
  const ticks = niceTicks(0, max, 3);
  const x = (i: number) => PAD.left + (i + 0.5) * slot;
  const y = (v: number) => PAD.top + ih - (v / max) * ih;
  const labelEvery = Math.max(1, Math.ceil(points.length / Math.max(3, Math.floor(iw / 78))));

  return (
    <div ref={ref} style={{ position: 'relative', width: '100%' }}>
      <svg width={W} height={H} style={{ display: 'block', overflow: 'visible' }} role="img" aria-label="Bar chart">
        {ticks.map((t) => (
          <line
            key={`g${t}`}
            x1={PAD.left}
            x2={W - PAD.right}
            y1={y(t)}
            y2={y(t)}
            stroke="var(--border)"
            strokeWidth="1"
            shapeRendering="crispEdges"
          />
        ))}
        {points.map((p, i) =>
          p.value === null ? null : (
            <rect
              key={p.date}
              x={x(i) - bw / 2}
              y={y(p.value)}
              width={bw}
              height={Math.max(1.5, PAD.top + ih - y(p.value))}
              rx={Math.min(3, bw / 2)}
              fill={color}
              opacity={hover === i ? 1 : 0.8}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
            />
          ),
        )}
        {ticks.map((t) => (
          <text key={`yl${t}`} x={PAD.left - 7} y={y(t) + 3.5} textAnchor="end" fill="var(--text-muted)" fontSize="10">
            {round(t, 0)}
          </text>
        ))}
        {points.map((p, i) =>
          i % labelEvery === 0 || i === points.length - 1 ? (
            <text
              key={`xl${p.date}`}
              x={x(i)}
              y={H - 5}
              textAnchor={i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle'}
              fill="var(--text-muted)"
              fontSize="10"
            >
              {fmtShort(p.date)}
            </text>
          ) : null,
        )}
      </svg>
      {hover !== null && points[hover].value !== null && (
        <div
          style={{
            position: 'absolute',
            left: `${Math.min(88, Math.max(12, (x(hover) / W) * 100))}%`,
            top: -4,
            transform: 'translate(-50%, -100%)',
            background: 'var(--ink-900)',
            color: '#fff',
            padding: '4px 9px',
            borderRadius: 7,
            fontSize: 11,
            fontWeight: 600,
            pointerEvents: 'none',
            whiteSpace: 'nowrap',
            zIndex: 5,
          }}
        >
          {round(points[hover].value as number, 1)}
          {unit}
        </div>
      )}
    </div>
  );
}

/* ---------------- sparkline (inline metric) ---------------- */

export function Sparkline({
  values,
  color = 'var(--blue-500)',
  width = 76,
  height = 22,
}: {
  values: (number | null)[];
  color?: string;
  width?: number;
  height?: number;
}) {
  const nums = values.filter((v): v is number => v !== null);
  if (nums.length < 2) return <span style={{ display: 'inline-block', width, height }} />;

  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const span = max - min || 1;
  let d = '';
  let started = false;
  values.forEach((v, i) => {
    if (v === null) {
      started = false;
      return;
    }
    const px = (i / (values.length - 1 || 1)) * (width - 2) + 1;
    const py = height - 2 - ((v - min) / span) * (height - 4);
    d += `${started ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)} `;
    started = true;
  });

  return (
    <svg width={width} height={height} style={{ display: 'block', overflow: 'visible' }} aria-hidden="true">
      <path d={d} fill="none" stroke={color} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/* ---------------- helpers ---------------- */

function niceTicks(min: number, max: number, count: number): number[] {
  const raw = (max - min) / count;
  if (!Number.isFinite(raw) || raw <= 0) return [min, max];
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const step = (norm >= 5 ? 5 : norm >= 2 ? 2 : 1) * mag;
  const start = Math.ceil(min / step) * step;
  const out: number[] = [];
  for (let v = start; v <= max + step * 0.001; v += step) out.push(round(v, 2));
  return out.length >= 2 ? out : [round(min, 1), round(max, 1)];
}

/** Convert nullable values into chart series points. */
export function toPoints(dates: ISODate[], values: (number | null)[]): SeriesPoint[] {
  return dates.map((d, i) => ({ date: d, value: values[i] ?? null }));
}

export { useEffect };
