import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ISODate } from '../lib/types';
import { fmtShort, round } from '../lib/utils';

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

const PAD = { top: 18, right: 12, bottom: 26, left: 32 };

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
  /** Optional status text shown in the active tooltip, e.g. Good / Moderate. */
  statusForValue?: (value: number | null) => string | undefined;
  /** Optional aria label override (defaults to "<name> trend chart"). */
  ariaLabel?: string;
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
  statusForValue,
  ariaLabel,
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

  let ticks: number[];
  let min: number;
  let max: number;
  if (yTicks && yTicks.length) {
    ticks = yTicks;
    min = yMin ?? Math.min(...ticks);
    max = yMax ?? Math.max(...ticks);
  } else {
    const scale = niceScale(lo, hi, 5);
    ticks = scale.ticks;
    min = yMin ?? scale.min;
    max = yMax ?? scale.max;
  }
  const span = max - min || 1;

  const x = (i: number) => PAD.left + (n === 1 ? iw / 2 : (i / (n - 1)) * iw);
  const y = (v: number) => PAD.top + ih - ((v - min) / span) * ih;
  const labelEvery = n <= 7 ? 1 : Math.max(1, Math.ceil(n / Math.max(4, Math.floor(iw / 64))));

  const hoverPt = hover !== null && hover < n ? base.points[hover] : null;
  const hoverValue = hoverPt?.value ?? null;
  const hoverStatus = hoverPt && statusForValue ? statusForValue(hoverValue) : undefined;

  return (
    <div ref={ref} style={{ position: 'relative', width: '100%' }}>
      <svg
        width={W}
        height={H}
        style={{ display: 'block', overflow: 'visible', touchAction: 'pan-y' }}
        role="img"
        aria-label={ariaLabel ?? `${base.name} trend chart`}
        onMouseLeave={() => setHover(null)}
        onPointerDown={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const idx = Math.round(((e.clientX - rect.left - PAD.left) / iw) * (n - 1));
          setHover(Math.max(0, Math.min(n - 1, idx)));
        }}
        onPointerMove={(e) => {
          if (e.pointerType !== 'mouse') return;
          const rect = e.currentTarget.getBoundingClientRect();
          const idx = Math.round(((e.clientX - rect.left - PAD.left) / iw) * (n - 1));
          setHover(Math.max(0, Math.min(n - 1, idx)));
        }}
      >
        <defs>
          {series.map((s, si) => (
            <linearGradient key={s.name} id={`grad-${si}-${s.name.replace(/\W/g, '')}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.color} stopOpacity="0.34" />
              <stop offset="55%" stopColor={s.color} stopOpacity="0.12" />
              <stop offset="100%" stopColor={s.color} stopOpacity="0" />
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
          const segments: { i: number; v: number }[][] = [];
          let cur: { i: number; v: number }[] = [];
          s.points.forEach((p, i) => {
            if (p.value === null) {
              if (cur.length) {
                segments.push(cur);
                cur = [];
              }
              return;
            }
            cur.push({ i, v: p.value });
          });
          if (cur.length) segments.push(cur);
          if (!segments.length) return null;
          const gid = `grad-${si}-${s.name.replace(/\W/g, '')}`;
          return (
            <g key={s.name}>
              {segments.map((seg, si2) => {
                const pts = seg.map((p) => ({ x: x(p.i), y: y(p.v) }));
                const line = smoothPath(pts);
                const baseY = (PAD.top + ih).toFixed(1);
                const area = `${line} L${pts[pts.length - 1].x.toFixed(1)},${baseY} L${pts[0].x.toFixed(1)},${baseY} Z`;
                return (
                  <g key={si2}>
                    {s.area && <path d={area} fill={`url(#${gid})`} />}
                    {/* soft glow under the line */}
                    <path d={line} fill="none" stroke={s.color} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" opacity="0.08" />
                    <path
                      d={line}
                      fill="none"
                      stroke={s.color}
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeDasharray={s.dashed ? '5 4' : undefined}
                    />
                  </g>
                );
              })}
            </g>
          );
        })}

        {series.map((s) => {
          const lastIdx = [...s.points].reverse().findIndex((p) => p.value !== null);
          const lastI = lastIdx === -1 ? -1 : s.points.length - 1 - lastIdx;
          return s.points.map((p, i) =>
            p.value === null || (n > 30 && hover !== i && i !== lastI) ? null : (
              <g key={`${s.name}-${p.date}`}>
                {(i === lastI || hover === i) && (
                  <circle cx={x(i)} cy={y(p.value)} r={hover === i ? 10 : 7} fill={s.color} opacity={hover === i ? 0.2 : 0.14} />
                )}
                <circle
                  cx={x(i)}
                  cy={y(p.value)}
                  r={hover === i ? 5 : 3.1}
                  fill={hover === i ? s.color : 'var(--surface)'}
                  stroke={s.color}
                  strokeWidth="2"
                />
                {hover === i && <circle cx={x(i)} cy={y(p.value)} r="1.8" fill="#fff" />}
              </g>
            ),
          );
        })}

        {hover !== null && hover < n && (
          <g pointerEvents="none">
            <rect
              x={PAD.left - 4}
              y={PAD.top - 4}
              width={iw + 8}
              height={ih + 8}
              rx="12"
              fill="none"
              stroke="rgba(255,255,255,0.6)"
              strokeWidth="1"
            />
            <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={PAD.top + ih} stroke="var(--border-strong)" strokeWidth="1" strokeDasharray="3 3" />
          </g>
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
              y={H - 6}
              textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}
              fill="var(--text-muted)"
              fontSize="9.5"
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
          className="chart-tip"
          style={{
            ...(hover! > (n - 1) * 0.55
              ? { right: 8, left: 'auto', transform: 'none' }
              : { left: 8, transform: 'none' }),
            borderColor: `color-mix(in srgb, ${base.color} 38%, var(--border))`,
          }}
        >
          <div className="chart-tip-date">{fmtShort(hoverPt.date)}</div>
          {series.map((s) => {
            const v = s.points[hover!]?.value ?? null;
            return (
              <div key={s.name} style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 11, color: 'var(--text-soft)' }}>
                <span style={{ width: 6, height: 6, borderRadius: 3, background: s.color }} />
                <span>{s.name}</span>
                <span style={{ marginLeft: 'auto', fontWeight: 700, color: 'var(--text)' }}>
                  {v === null ? '—' : round(v, decimals)}
                  {unit}
                </span>
              </div>
            );
          })}
          {hoverStatus && (
            <div className="chart-tip-status" style={{ color: base.color }}>
              {hoverStatus}
            </div>
          )}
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

/** Evenly spaced "nice" axis: 3–5 ticks that always cover the data. */
function niceScale(lo: number, hi: number, maxTicks = 5): { min: number; max: number; ticks: number[] } {
  const range = hi - lo || 1;
  const mag = Math.pow(10, Math.floor(Math.log10(range / 4)));
  const candidates = [1, 2, 2.5, 5, 10].map((m) => m * mag);
  let step = candidates[candidates.length - 1];
  for (const s of candidates) {
    const start = Math.floor(lo / s) * s;
    const end = Math.ceil(hi / s) * s;
    if (Math.round((end - start) / s) + 1 <= maxTicks) {
      step = s;
      break;
    }
  }
  let min = Math.floor(lo / step) * step;
  let max = Math.ceil(hi / step) * step;
  // pull edges in when the outer tick is far from the data (tight, readable axis)
  if (min + step <= lo && lo - min > step * 0.65) min += step;
  if (max - step >= hi && max - hi > step * 0.65) max -= step;
  const ticks: number[] = [];
  for (let v = min; v <= max + step * 0.001; v += step) ticks.push(round(v, 2));
  return { min, max, ticks };
}

/** Smooth Catmull-Rom → cubic Bézier path through chart points. */
function smoothPath(pts: { x: number; y: number }[]): string {
  if (!pts.length) return '';
  if (pts.length === 1) return `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
  if (pts.length === 2) return `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)} L${pts[1].x.toFixed(1)},${pts[1].y.toFixed(1)}`;
  let d = `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
  }
  return d;
}

/** Convert nullable values into chart series points. */
export function toPoints(dates: ISODate[], values: (number | null)[]): SeriesPoint[] {
  return dates.map((d, i) => ({ date: d, value: values[i] ?? null }));
}

export { useEffect };
