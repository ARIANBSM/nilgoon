import type { ReactNode } from 'react';
import type { ISODate } from '../../lib/types';
import type { HealthKey } from '../../lib/coachInsights';
import { HEALTH_META } from '../../lib/coachInsights';
import { addDays, todayISO } from '../../lib/utils';
import { IconClose } from '../icons';

export function Avatar({ name, initials: ini, size = 40 }: { name: string; initials: string; size?: number }) {
  const palette = ['#2f7df6', '#7c5cf0', '#0ea5e9', '#17a673', '#e2a208', '#e0563f', '#3b82c4', '#8b5cf6'];
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  const color = palette[h % palette.length];
  return (
    <span
      className="c-avatar"
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.36),
        background: `color-mix(in srgb, ${color} 16%, transparent)`,
        color,
        border: `1px solid color-mix(in srgb, ${color} 30%, transparent)`,
      }}
    >
      {ini}
    </span>
  );
}

export function HealthPill({ health, label, small }: { health: HealthKey; label?: string; small?: boolean }) {
  const meta = HEALTH_META[health];
  const cls = health === 'watch' ? 'moderate' : health === 'none' ? 'none' : health;
  return (
    <span className={`pill ${cls}${small ? ' pill-sm' : ''}`}>
      <span className="dot" style={{ background: 'currentColor', width: 6, height: 6 }} />
      {label ?? meta.label}
    </span>
  );
}

export function StatCard({
  label,
  value,
  sub,
  accent,
  icon,
  onClick,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  accent?: string;
  icon?: ReactNode;
  onClick?: () => void;
}) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag className={`cstat${onClick ? ' clickable' : ''}`} onClick={onClick} type={onClick ? 'button' : undefined}>
      <div className="cstat-top">
        <span className="cstat-label">{label}</span>
        {icon && <span className="cstat-icon">{icon}</span>}
      </div>
      <div className="cstat-value" style={accent ? { color: accent } : undefined}>
        {value}
      </div>
      {sub && <div className="cstat-sub">{sub}</div>}
    </Tag>
  );
}

export interface RangeSel {
  days: 7 | 30 | 90 | null; // null = custom
  from: ISODate;
  to: ISODate;
}

export function defaultRange(days: 7 | 30 | 90 = 30): RangeSel {
  const to = todayISO();
  return { days, from: addDays(to, -(days - 1)), to };
}

export function resolveRange(sel: RangeSel): { from: ISODate; to: ISODate; dates: ISODate[]; label: string } {
  const to = sel.days ? todayISO() : sel.to || todayISO();
  const from = sel.days ? addDays(to, -(sel.days - 1)) : sel.from || addDays(to, -29);
  const start = from <= to ? from : to;
  const end = from <= to ? to : from;
  const dates: ISODate[] = [];
  let cur = start;
  let guard = 0;
  while (cur <= end && guard < 800) {
    dates.push(cur);
    cur = addDays(cur, 1);
    guard++;
  }
  return { from: start, to: end, dates, label: `${start} → ${end}` };
}

export function RangePicker({ value, onChange }: { value: RangeSel; onChange: (v: RangeSel) => void }) {
  return (
    <div className="c-range">
      <div className="segmented" role="tablist" aria-label="Date range">
        {([7, 30, 90] as const).map((d) => (
          <button
            key={d}
            type="button"
            role="tab"
            aria-selected={value.days === d}
            className={value.days === d ? 'active' : ''}
            onClick={() => onChange(defaultRange(d))}
          >
            {d} days
          </button>
        ))}
        <button
          type="button"
          role="tab"
          aria-selected={value.days === null}
          className={value.days === null ? 'active' : ''}
          onClick={() => onChange({ ...value, days: null })}
        >
          Custom
        </button>
      </div>
      {value.days === null && (
        <div className="c-range-custom">
          <input
            type="date"
            aria-label="From date"
            value={value.from}
            max={value.to}
            onChange={(e) => onChange({ ...value, from: e.target.value })}
          />
          <span>→</span>
          <input
            type="date"
            aria-label="To date"
            value={value.to}
            min={value.from}
            onChange={(e) => onChange({ ...value, to: e.target.value })}
          />
        </div>
      )}
    </div>
  );
}

export function Modal({
  title,
  sub,
  onClose,
  children,
  footer,
  wide,
}: {
  title: string;
  sub?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className={`modal${wide ? ' coach-modal-wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="modal-head">
          <div>
            <h2>{title}</h2>
            {sub && <div className="sub">{sub}</div>}
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close" type="button" style={{ marginLeft: 'auto' }}>
            <IconClose size={16} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function Delta({ value, suffix }: { value: number | null; suffix?: string }) {
  if (value === null) return <span className="c-delta flat">—</span>;
  const cls = value > 0.5 ? 'up' : value < -0.5 ? 'down' : 'flat';
  return (
    <span className={`c-delta ${cls}`}>
      {value > 0 ? '+' : ''}
      {value}
      {suffix}
    </span>
  );
}

export function SectionHead({
  title,
  sub,
  right,
}: {
  title: string;
  sub?: string;
  right?: ReactNode;
}) {
  return (
    <div className="c-section-head">
      <div>
        <h2>{title}</h2>
        {sub && <p>{sub}</p>}
      </div>
      {right && <div className="c-section-right">{right}</div>}
    </div>
  );
}

export function Skeleton() {
  return (
    <div className="c-skeleton" role="status" aria-label="Loading">
      <div className="skeleton sk-title" />
      <div className="grid grid-4" style={{ marginBottom: 16 }}>
        <div className="skeleton sk-card" />
        <div className="skeleton sk-card" />
        <div className="skeleton sk-card" />
        <div className="skeleton sk-card" />
      </div>
      <div className="skeleton sk-line" />
      <div className="skeleton sk-card" style={{ height: 160 }} />
    </div>
  );
}
