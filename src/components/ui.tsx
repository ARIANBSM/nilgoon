import { useLang } from "../lib/i18n/react";
import { t as i18t } from "../lib/i18n/store";
import { useId, useState, type ReactNode } from 'react';
import { IconChevronDown } from './icons';
import type { StatusKey } from '../lib/types';
import { STATUS_COLOR, statusFor, statusLabel, round } from '../lib/utils';
export function Card({
  children,
  className = '',
  style
}: {
  children: ReactNode;
  className?: string;
  style?: React.CSSProperties;
}) {
  useLang();
  return <div className={`card ${className}`} style={style}>
      {children}
    </div>;
}

/** Card whose header toggles an animated dropdown body (starts collapsed). */
export function CollapsibleCard({
  title,
  sub,
  count,
  right,
  defaultOpen = false,
  style,
  children
}: {
  title: string;
  sub?: string;
  count?: number | string;
  right?: ReactNode;
  defaultOpen?: boolean;
  style?: React.CSSProperties;
  children: ReactNode;
}) {
  useLang();
  const [open, setOpen] = useState(defaultOpen);
  const autoId = useId();
  const bodyId = `collapse-${autoId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return <Card style={style}>
      <div className="card-toggle-row">
        <button type="button" className="card-toggle" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-controls={bodyId}>
          <span className="card-toggle-text">
            <span className="card-toggle-title">{title}</span>
            {sub && <span className="sub">{sub}</span>}
          </span>
          <span className="card-toggle-right">
            {count !== undefined && <span className="card-toggle-count">{count}</span>}
            <span className="card-toggle-chev" aria-hidden="true">
              <IconChevronDown size={17} />
            </span>
          </span>
        </button>
        {right && <div className="card-toggle-extra">{right}</div>}
      </div>
      <div id={bodyId} className={`collapse-body ${open ? 'open' : ''}`}>
        <div className="collapse-inner">
          <div className="collapse-content">{children}</div>
        </div>
      </div>
    </Card>;
}
export function CardHead({
  title,
  sub,
  right
}: {
  title: string;
  sub?: string;
  right?: ReactNode;
}) {
  useLang();
  return <div className="card-head">
      <div>
        <h2>{title}</h2>
        {sub && <div className="sub">{sub}</div>}
      </div>
      {right && <div className="spacer">{right}</div>}
    </div>;
}
export function StatusPill({
  score,
  label
}: {
  score: number | null;
  label?: string;
}) {
  useLang();
  const key: StatusKey = statusFor(score);
  return <span className={`pill ${key}`}>{label ?? statusLabel(score)}</span>;
}
export function Bar({
  value,
  color,
  height = 5
}: {
  value: number | null;
  color?: string;
  height?: number;
}) {
  useLang();
  const pct = value === null ? 0 : Math.max(0, Math.min(100, value));
  return <div className="bar" style={{
    height
  }}>
      <span style={{
      width: `${pct}%`,
      background: color ?? STATUS_COLOR[statusFor(value)]
    }} />
    </div>;
}

/** Circular gauge drawn with SVG stroke-dasharray. */
export function Ring({
  value,
  size = 132,
  stroke = 10,
  color,
  label,
  sub
}: {
  value: number | null;
  size?: number;
  stroke?: number;
  color?: string;
  label?: string;
  sub?: string;
}) {
  useLang();
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = value === null ? 0 : Math.max(0, Math.min(100, value));
  const dash = pct / 100 * c;
  return <div className="hero-ring" style={{
    width: size,
    height: size
  }}>
      <svg width={size} height={size} style={{
      transform: 'rotate(-90deg)'
    }}>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,0.18)" strokeWidth={stroke} fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke={color ?? '#fff'} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={`${dash} ${c}`} style={{
        transition: 'stroke-dasharray 0.9s cubic-bezier(0.22,0.8,0.3,1)'
      }} />
      </svg>
      <div className="hero-ring-label">
        <div className="hero-ring-value">{value === null ? '—' : round(value, 0)}</div>
        <div className="hero-ring-unit">{label ?? i18t('of 100')}</div>
        {sub && <div style={{
        fontSize: 10,
        opacity: 0.7,
        marginTop: 3
      }}>{sub}</div>}
      </div>
    </div>;
}
export function ScoreTile({
  label,
  value,
  hint,
  unit
}: {
  label: string;
  value: number | null;
  hint?: string;
  unit?: string;
}) {
  useLang();
  const key = statusFor(value);
  return <div className="tile">
      <div className="tile-top">
        <span className="tile-label">{label}</span>
        <span className="spacer" style={{
        marginInlineStart: 'auto'
      }} />
        <span className={`dot`} style={{
        background: STATUS_COLOR[key]
      }} />
      </div>
      {value === null ? <div className="tile-na">{i18t("Insufficient data")}</div> : <div className="tile-value">
          {round(value, 0)}
          {unit && <span className="unit">{unit}</span>}
        </div>}
      <Bar value={value} />
      <div className="tile-foot">{hint ?? statusLabel(value)}</div>
    </div>;
}
export function Empty({
  title,
  body,
  action
}: {
  title: string;
  body?: string;
  action?: ReactNode;
}) {
  useLang();
  return <div className="empty">
      <h3>{title}</h3>
      {body && <p style={{
      marginBottom: 14
    }}>{body}</p>}
      {action}
    </div>;
}
export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  ariaLabel
}: {
  options: {
    value: T;
    label: string;
  }[];
  value: T;
  onChange: (v: T) => void;
  ariaLabel?: string;
}) {
  useLang();
  return <div className="segmented" role="tablist" aria-label={ariaLabel}>
      {options.map(o => <button key={String(o.value)} role="tab" aria-selected={o.value === value} className={o.value === value ? 'active' : ''} onClick={() => onChange(o.value)} type="button">
          {o.label}
        </button>)}
    </div>;
}
