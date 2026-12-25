import { useLang } from '../lib/i18n/react';
import { t as i18t } from '../lib/i18n/store';
import type { AnatomyViewId, MuscleRegionId, MuscleRole, MuscleSelection } from '../lib/types';
import {
  ANATOMY_CENTER_X,
  ANATOMY_VIEWBOX,
  ANATOMY_VIEWS,
} from '../lib/muscleAnatomy';
import { muscleRegionMeta } from '../lib/muscles';

export interface AnatomyHoverPoint {
  clientX: number;
  clientY: number;
}

interface Props {
  view: AnatomyViewId;
  activeId: MuscleRegionId | null;
  hoveredId: MuscleRegionId | null;
  selections: MuscleSelection[];
  onSelect: (id: MuscleRegionId) => void;
  onHover: (id: MuscleRegionId | null, point?: AnatomyHoverPoint) => void;
}

const MIRROR = `translate(${ANATOMY_CENTER_X * 2} 0) scale(-1 1)`;

/**
 * Original interactive anatomy SVG. Every muscle region is a real path inside
 * a keyboard-focusable group; the mirrored path shares the same stable id.
 */
export function MuscleAnatomyModel({
  view,
  activeId,
  hoveredId,
  selections,
  onSelect,
  onHover,
}: Props) {
  const lang = useLang();
  const anatomy = ANATOMY_VIEWS[view];
  const roleById = new Map<MuscleRegionId, MuscleRole>(selections.map((s) => [s.id, s.role] as const));
  const shortRole = (role: MuscleRole) => {
    if (role === 'primary') return lang === 'fa' ? 'ا' : 'P';
    return lang === 'fa' ? 'م' : 'S';
  };

  return (
    <svg
      className="ms-model"
      viewBox={ANATOMY_VIEWBOX}
      role="group"
      aria-label={i18t('Interactive anatomy model')}
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        <linearGradient id="msAnatomyBase" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#426088" />
          <stop offset="0.42" stopColor="#2a4162" />
          <stop offset="1" stopColor="#132238" />
        </linearGradient>
        <linearGradient id="msAnatomyHover" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#5d8cb8" />
          <stop offset="0.48" stopColor="#315b85" />
          <stop offset="1" stopColor="#173653" />
        </linearGradient>
        <linearGradient id="msAnatomyPrimary" x1="0.1" y1="0" x2="0.9" y2="1">
          <stop offset="0" stopColor="#a5e8ff" />
          <stop offset="0.28" stopColor="#38bdf8" />
          <stop offset="0.68" stopColor="#2f7df6" />
          <stop offset="1" stopColor="#1d4ed8" />
        </linearGradient>
        <linearGradient id="msAnatomySecondary" x1="0.1" y1="0" x2="0.9" y2="1">
          <stop offset="0" stopColor="#b9c8ff" />
          <stop offset="0.3" stopColor="#8b9cff" />
          <stop offset="0.68" stopColor="#7c6df2" />
          <stop offset="1" stopColor="#5145cd" />
        </linearGradient>
        <linearGradient id="msAnatomySheen" x1="0" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.5" />
          <stop offset="0.36" stopColor="#ffffff" stopOpacity="0.08" />
          <stop offset="0.72" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="msAnatomyBody" x1="0.1" y1="0" x2="0.9" y2="1">
          <stop offset="0" stopColor="#233752" />
          <stop offset="0.55" stopColor="#142238" />
          <stop offset="1" stopColor="#0a1425" />
        </linearGradient>
        <linearGradient id="msAnatomyHair" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#1e304a" />
          <stop offset="1" stopColor="#0b1526" />
        </linearGradient>
        <radialGradient id="msAnatomyHalo" cx="0.5" cy="0.48" r="0.55">
          <stop offset="0" stopColor="#2f7df6" stopOpacity="0.24" />
          <stop offset="0.55" stopColor="#0ea5e9" stopOpacity="0.08" />
          <stop offset="1" stopColor="#0ea5e9" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="msAnatomyPlatform" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#38bdf8" stopOpacity="0.32" />
          <stop offset="0.65" stopColor="#2f7df6" stopOpacity="0.1" />
          <stop offset="1" stopColor="#2f7df6" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* stage atmosphere */}
      <ellipse cx="210" cy="382" rx="198" ry="365" fill="url(#msAnatomyHalo)" aria-hidden="true" />
      <g aria-hidden="true" className="ms-underlay">
        <ellipse className="ms-platform" cx="210" cy="724" rx="176" ry="19" fill="url(#msAnatomyPlatform)" />
        <ellipse className="ms-platform-line" cx="210" cy="724" rx="138" ry="12" />
        <ellipse className="ms-orbit" cx="210" cy="385" rx="174" ry="342" />
        <path className="ms-orbit ms-orbit-b" d="M 36 520 A 174 342 0 0 1 36 250" />
        <path className="ms-orbit ms-orbit-b" d="M 384 520 A 174 342 0 0 0 384 250" />
      </g>

      {/* body underlay */}
      <g aria-hidden="true" className="ms-body-underlay">
        {anatomy.pairedSilhouette.map((d, i) => (
          <g key={`pair-${i}`}>
            <path className="ms-body-part" d={d} />
            <path className="ms-body-part" d={d} transform={MIRROR} />
          </g>
        ))}
        {anatomy.centerSilhouette.map((d, i) => (
          <path
            key={`center-${i}`}
            className={i >= anatomy.centerSilhouette.length - 1 ? 'ms-body-part ms-hair-part' : 'ms-body-part'}
            d={d}
            fill={i >= anatomy.centerSilhouette.length - 1 ? 'url(#msAnatomyHair)' : undefined}
          />
        ))}
        {anatomy.centerDetails.map((d, i) => (
          <path key={`cd-${i}`} className="ms-anatomy-line" d={d} />
        ))}
        {anatomy.mirrorDetails.map((d, i) => (
          <g key={`md-${i}`}>
            <path className="ms-anatomy-line" d={d} />
            <path className="ms-anatomy-line" d={d} transform={MIRROR} />
          </g>
        ))}
      </g>

      {/* interactive muscle regions */}
      <g className="ms-muscle-layer">
        {anatomy.muscles.map((shape) => {
          const meta = muscleRegionMeta(shape.id);
          const role = roleById.get(shape.id);
          const selected = role !== undefined;
          const active = activeId === shape.id;
          const hovered = hoveredId === shape.id;
          const state = selected
            ? `${i18t('Selected')} — ${role === 'primary' ? i18t('Primary') : i18t('Secondary')}`
            : i18t('Not selected');
          const className = [
            'ms-muscle',
            selected ? 'is-selected' : '',
            role ? `is-${role}` : '',
            active ? 'is-active' : '',
            hovered ? 'is-hovered' : '',
          ].filter(Boolean).join(' ');
          const side = (mirrored: boolean) => (
            <g transform={mirrored ? MIRROR : undefined}>
              <path className="ms-muscle-base" d={shape.d} />
              <path className="ms-muscle-glow" d={shape.d} />
              <path className="ms-muscle-sheen" d={shape.d} />
              {shape.detail && <path className="ms-muscle-fiber" d={shape.detail} />}
              <path className="ms-muscle-hit" d={shape.d} />
            </g>
          );
          return (
            <g
              key={`${view}-${shape.id}`}
              className={className}
              data-muscle-id={shape.id}
              role="button"
              tabIndex={0}
              aria-pressed={selected}
              aria-label={`${meta.commonName} — ${state}`}
              onClick={() => onSelect(shape.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelect(shape.id);
                }
              }}
              onPointerEnter={(e) => onHover(shape.id, { clientX: e.clientX, clientY: e.clientY })}
              onPointerMove={(e) => onHover(shape.id, { clientX: e.clientX, clientY: e.clientY })}
              onPointerLeave={() => onHover(null)}
              onFocus={() => onHover(shape.id)}
              onBlur={() => onHover(null)}
            >
              {side(false)}
              {side(true)}
            </g>
          );
        })}
      </g>

      {/* P / S badges on selected regions (both sides) */}
      <g className="ms-marker-layer" aria-hidden="true">
        {anatomy.muscles.map((shape) => {
          const role = roleById.get(shape.id);
          if (!role) return null;
          const points = [shape.marker, { x: ANATOMY_CENTER_X * 2 - shape.marker.x, y: shape.marker.y }];
          return points.map((p, i) => (
            <g key={`${shape.id}-marker-${i}`} className={`ms-role-marker is-${role}`} transform={`translate(${p.x} ${p.y})`}>
              <circle r="8.2" />
              <circle r="10.6" className="ms-role-marker-ring" />
              <text textAnchor="middle" dominantBaseline="central">{shortRole(role)}</text>
            </g>
          ));
        })}
      </g>
    </svg>
  );
}
