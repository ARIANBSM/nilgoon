import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLang } from '../lib/i18n/react';
import { t as i18t } from '../lib/i18n/store';
import type { AnatomyViewId, MuscleRegionId, MuscleRole, MuscleSelection } from '../lib/types';
import {
  muscleParentMeta,
  muscleRegionMeta,
  normalizeMuscleSelections,
  removeMuscleSelection,
  selectionsForRole,
  setMuscleSelectionRole,
  toggleMuscleSelection,
} from '../lib/muscles';
import { MuscleAnatomyModel, type AnatomyHoverPoint } from './MuscleAnatomyModel';
import { IconCheck, IconChevronLeft, IconClose, IconDumbbell, IconSparkle } from './icons';

interface Props {
  initialSelections: MuscleSelection[];
  onCancel: () => void;
  onConfirm: (selections: MuscleSelection[]) => void;
}

interface TooltipPosition {
  x: number;
  y: number;
}

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Full-panel Muscle Selection Studio. It is portalled above the Training Report
 * modal so the wizard stays mounted (form data is never lost). Edits live in a
 * local draft until Confirm; Back and Cancel discard the draft.
 */
export function MuscleSelectionStudio({ initialSelections, onCancel, onConfirm }: Props) {
  const lang = useLang();
  const [selections, setSelections] = useState<MuscleSelection[]>(() => normalizeMuscleSelections(initialSelections));
  const [view, setView] = useState<AnatomyViewId>(() => {
    const first = normalizeMuscleSelections(initialSelections)[0];
    if (!first) return 'front';
    return muscleRegionMeta(first.id).views.includes('front') ? 'front' : 'back';
  });
  const [activeId, setActiveId] = useState<MuscleRegionId | null>(() => {
    const first = normalizeMuscleSelections(initialSelections)[0];
    return first?.id ?? null;
  });
  const [hoveredId, setHoveredId] = useState<MuscleRegionId | null>(null);
  const [tooltip, setTooltip] = useState<TooltipPosition | null>(null);

  const dialogRef = useRef<HTMLDivElement>(null);
  const modelWrapRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef(onCancel);

  useEffect(() => {
    cancelRef.current = onCancel;
  }, [onCancel]);

  const primary = useMemo(() => selectionsForRole(selections, 'primary'), [selections]);
  const secondary = useMemo(() => selectionsForRole(selections, 'secondary'), [selections]);
  const activeMeta = activeId ? muscleRegionMeta(activeId) : null;
  const activeSelection = activeId ? selections.find((s) => s.id === activeId) ?? null : null;
  const hoveredMeta = hoveredId ? muscleRegionMeta(hoveredId) : null;

  /* Lock the page behind the studio, move focus inside, trap Tab and handle Esc. */
  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const dialog = dialogRef.current;
    dialog?.focus({ preventScroll: true });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        cancelRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const root = dialogRef.current;
      if (!root) return;
      const items = Array.from(root.querySelectorAll<HTMLElement | SVGElement>(FOCUSABLE)).filter(
        (el) => el.getClientRects().length > 0,
      );
      if (!items.length) {
        e.preventDefault();
        root.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const current = document.activeElement;
      if (e.shiftKey) {
        if (current === first || current === root || !root.contains(current)) {
          e.preventDefault();
          (last as HTMLElement).focus();
        }
      } else if (current === last) {
        e.preventDefault();
        (first as HTMLElement).focus();
      }
    };

    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus?.({ preventScroll: true });
    };
  }, []);

  const switchView = (next: AnatomyViewId) => {
    if (next === view) return;
    setView(next);
    setHoveredId(null);
    setTooltip(null);
    if (activeId && !muscleRegionMeta(activeId).views.includes(next)) setActiveId(null);
  };

  const selectRegion = (id: MuscleRegionId) => {
    setActiveId(id);
    setSelections((prev) => toggleMuscleSelection(prev, id));
  };

  const chooseRole = (role: MuscleRole) => {
    if (!activeId) return;
    setSelections((prev) => setMuscleSelectionRole(prev, activeId, role));
  };

  const removeRegion = (id: MuscleRegionId) => {
    setSelections((prev) => removeMuscleSelection(prev, id));
  };

  const handleHover = (id: MuscleRegionId | null, point?: AnatomyHoverPoint) => {
    setHoveredId(id);
    if (!id || !point || !modelWrapRef.current) {
      setTooltip(null);
      return;
    }
    const rect = modelWrapRef.current.getBoundingClientRect();
    setTooltip({
      x: Math.max(84, Math.min(rect.width - 84, point.clientX - rect.left)),
      y: Math.max(62, point.clientY - rect.top - 18),
    });
  };

  const focusMuscle = (id: MuscleRegionId) => {
    setActiveId(id);
    setHoveredId(null);
    setTooltip(null);
    const meta = muscleRegionMeta(id);
    if (!meta.views.includes(view)) setView(meta.views[0]);
  };

  const confirm = () => onConfirm(normalizeMuscleSelections(selections));

  const roleLetter = (role: MuscleRole) => {
    if (role === 'primary') return lang === 'fa' ? 'ا' : 'P';
    return lang === 'fa' ? 'م' : 'S';
  };

  const renderGroup = (role: MuscleRole, items: MuscleSelection[]) => (
    <div className={`ms-sel-group is-${role}`}>
      <div className="ms-sel-group-head">
        <span className={`ms-role-dot is-${role}`} aria-hidden="true" />
        <span>{role === 'primary' ? i18t('Primary targets') : i18t('Secondary / assisting')}</span>
        <span className="ms-sel-group-count">{items.length}</span>
      </div>
      {items.length === 0 ? (
        <div className="ms-sel-group-empty">
          {role === 'primary' ? i18t('No primary target yet') : i18t('No assisting muscles')}
        </div>
      ) : (
        <ul className="ms-sel-list">
          {items.map((s) => {
            const meta = muscleRegionMeta(s.id);
            const active = activeId === s.id;
            return (
              <li key={s.id} className={`ms-sel-item is-${role}${active ? ' is-active' : ''}`}>
                <button
                  type="button"
                  className="ms-sel-main"
                  onClick={() => focusMuscle(s.id)}
                  aria-label={i18t('Show {name} details', { name: meta.commonName })}
                >
                  <span className={`ms-sel-letter is-${role}`} aria-hidden="true">{roleLetter(role)}</span>
                  <span className="ms-sel-text">
                    <strong>{meta.commonName}</strong>
                    <small>{meta.anatomicalName}</small>
                  </span>
                </button>
                <button
                  type="button"
                  className="ms-sel-remove"
                  onClick={() => removeRegion(s.id)}
                  aria-label={i18t('Remove {name}', { name: meta.commonName })}
                  title={i18t('Remove {name}', { name: meta.commonName })}
                >
                  <IconClose size={13} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );

  return createPortal(
    <div
      className="ms-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          e.stopPropagation();
          onCancel();
        }
      }}
    >
      <div
        ref={dialogRef}
        className="ms-shell"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ms-title"
        tabIndex={-1}
      >
        {/* ------------------------------- header ------------------------------- */}
        <header className="ms-head">
          <button type="button" className="ms-back" onClick={onCancel}>
            <span className="ms-back-ico" aria-hidden="true">
              <IconChevronLeft size={17} />
            </span>
            <span>{i18t('Back')}</span>
          </button>

          <div className="ms-brand">
            <span className="ms-brand-mark" aria-hidden="true">
              <IconDumbbell size={20} />
            </span>
            <div className="ms-brand-text">
              <span className="ms-eyebrow">NILGOON · GYM</span>
              <h2 id="ms-title">{i18t('Muscle Selection Studio')}</h2>
            </div>
          </div>

          <div className={`ms-counter${selections.length ? ' has-selection' : ''}`} aria-live="polite">
            <span className="ms-counter-dot" aria-hidden="true" />
            <span>{i18t('{n} selected', { n: selections.length })}</span>
          </div>
        </header>

        {/* -------------------------------- body -------------------------------- */}
        <div className="ms-body">
          <section className="ms-stage" aria-label={i18t('Interactive anatomy model')}>
            <div className="ms-stage-head">
              <div className="ms-view-switch" role="group" aria-label={i18t('Anatomy view')}>
                {(['front', 'back'] as const).map((v) => {
                  const active = view === v;
                  return (
                    <button
                      key={v}
                      type="button"
                      className={`ms-view-btn${active ? ' is-active' : ''}`}
                      aria-pressed={active}
                      onClick={() => switchView(v)}
                    >
                      <span className="ms-view-glyph" aria-hidden="true">
                        {v === 'front' ? (
                          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.4">
                            <circle cx="8" cy="3.2" r="1.8" />
                            <path d="M5 6.2h6M8 6.2v4.2M8 10.4l-2.2 3.2M8 10.4l2.2 3.2" strokeLinecap="round" />
                          </svg>
                        ) : (
                          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.4">
                            <circle cx="8" cy="3.2" r="1.8" />
                            <path d="M5 6.2h6M8 6.2v4.2M8 10.4l-2.2 3.2M8 10.4l2.2 3.2M5.8 7.4h4.4" strokeLinecap="round" />
                          </svg>
                        )}
                      </span>
                      {v === 'front' ? i18t('Front view') : i18t('Back view')}
                    </button>
                  );
                })}
              </div>
              <div className="ms-stage-hint">
                <span className="ms-hint-dot" aria-hidden="true" />
                {i18t('Click a muscle to select it. Click again to remove it.')}
              </div>
            </div>

            <div className="ms-model-wrap" ref={modelWrapRef}>
              <div className="ms-view-watermark" aria-hidden="true">
                <span>{view === 'front' ? '01' : '02'}</span>
                <span>{view === 'front' ? 'ANTERIOR' : 'POSTERIOR'}</span>
              </div>
              <MuscleAnatomyModel
                view={view}
                activeId={activeId}
                hoveredId={hoveredId}
                selections={selections}
                onSelect={selectRegion}
                onHover={handleHover}
              />
              {hoveredMeta && tooltip && (
                <div
                  className={`ms-hover-tag${hoveredId && selections.some((s) => s.id === hoveredId) ? ' is-selected' : ''}`}
                  style={{ left: tooltip.x, top: tooltip.y }}
                  aria-hidden="true"
                >
                  <i />
                  {hoveredMeta.commonName}
                </div>
              )}
            </div>

            <div className="ms-stage-foot">
              <div className="ms-legend">
                <span className="ms-legend-item">
                  <i className="ms-legend-dot is-primary" aria-hidden="true" />
                  {i18t('Primary target')}
                </span>
                <span className="ms-legend-item">
                  <i className="ms-legend-dot is-secondary" aria-hidden="true" />
                  {i18t('Secondary / assisting')}
                </span>
                <span className="ms-legend-item">
                  <i className="ms-legend-dot is-neutral" aria-hidden="true" />
                  {i18t('Not selected')}
                </span>
              </div>
              <span className="ms-stage-note">{i18t('Specific muscles are optional.')}</span>
            </div>
          </section>

          <aside className="ms-side">
            {/* muscle information */}
            <section className="ms-info-card" aria-label={i18t('Muscle information')}>
              {activeMeta ? (
                <>
                  <div className="ms-info-top">
                    <span className="ms-info-parent">{muscleParentMeta(activeMeta.parentId).name}</span>
                    <span className={`ms-status${activeSelection ? ` is-${activeSelection.role}` : ''}`}>
                      <i aria-hidden="true" />
                      {activeSelection ? i18t('Selected') : i18t('Not selected')}
                      {activeSelection ? ` · ${activeSelection.role === 'primary' ? i18t('Primary') : i18t('Secondary')}` : ''}
                    </span>
                  </div>
                  <h3 className="ms-info-name">{activeMeta.commonName}</h3>
                  <p className="ms-info-anatomical">{activeMeta.anatomicalName}</p>

                  <div className="ms-info-location">
                    <span className="ms-info-location-label">{i18t('Location')}</span>
                    <p>{activeMeta.location}</p>
                  </div>

                  <div className="ms-role-block">
                    <div className="ms-role-heading">{i18t('Role in this session')}</div>
                    <div className="ms-role-buttons" role="group" aria-label={i18t('Muscle role')}>
                      <button
                        type="button"
                        className={`ms-role-btn is-primary${activeSelection?.role === 'primary' ? ' is-active' : ''}`}
                        aria-pressed={activeSelection?.role === 'primary'}
                        onClick={() => chooseRole('primary')}
                      >
                        <span className="ms-role-btn-dot" aria-hidden="true" />
                        <span>
                          <strong>{i18t('Primary target')}</strong>
                          <small>{i18t('Main driver of today’s session')}</small>
                        </span>
                      </button>
                      <button
                        type="button"
                        className={`ms-role-btn is-secondary${activeSelection?.role === 'secondary' ? ' is-active' : ''}`}
                        aria-pressed={activeSelection?.role === 'secondary'}
                        onClick={() => chooseRole('secondary')}
                      >
                        <span className="ms-role-btn-dot" aria-hidden="true" />
                        <span>
                          <strong>{i18t('Secondary / assisting muscle')}</strong>
                          <small>{i18t('Supports the primary target')}</small>
                        </span>
                      </button>
                    </div>
                  </div>

                  {activeSelection && (
                    <button type="button" className="ms-remove-link" onClick={() => removeRegion(activeMeta.id)}>
                      <IconClose size={12} />
                      {i18t('Remove from selection')}
                    </button>
                  )}
                </>
              ) : (
                <div className="ms-info-empty">
                  <span className="ms-info-empty-ico" aria-hidden="true">
                    <IconSparkle size={20} />
                  </span>
                  <div>
                    <h3>{i18t('Select a muscle')}</h3>
                    <p>{i18t('Tap a region on the model or choose a selected muscle from your summary to see its details.')}</p>
                  </div>
                </div>
              )}
            </section>

            {/* selection summary */}
            <section className="ms-summary-card" aria-label={i18t('Selection summary')}>
              <div className="ms-summary-head">
                <div>
                  <span className="ms-eyebrow">{i18t('Selection summary')}</span>
                  <h3>{i18t('{n} selected', { n: selections.length })}</h3>
                </div>
                <button
                  type="button"
                  className="ms-clear-btn"
                  onClick={() => setSelections([])}
                  disabled={selections.length === 0}
                >
                  {i18t('Clear All')}
                </button>
              </div>

              <div className="ms-summary-scroll">
                {selections.length === 0 ? (
                  <div className="ms-summary-empty">
                    <span className="ms-summary-empty-ico" aria-hidden="true">
                      <svg viewBox="0 0 36 36" width="34" height="34" fill="none" stroke="currentColor" strokeWidth="1.4">
                        <circle cx="18" cy="18" r="14" strokeDasharray="3 4" />
                        <circle cx="18" cy="18" r="6.5" />
                        <path d="M18 4v5M18 27v5M4 18h5M27 18h5" strokeLinecap="round" />
                      </svg>
                    </span>
                    <strong>{i18t('No specific muscles selected yet')}</strong>
                    <p>{i18t('This step is optional. Pick any region on the model to start, or confirm with an empty selection.')}</p>
                  </div>
                ) : (
                  <>
                    {renderGroup('primary', primary)}
                    {renderGroup('secondary', secondary)}
                  </>
                )}
              </div>
            </section>
          </aside>
        </div>

        {/* ------------------------------- footer ------------------------------- */}
        <footer className="ms-foot">
          <span className="ms-foot-note">{i18t('Changes are kept only after you confirm.')}</span>
          <div className="ms-foot-actions">
            <button type="button" className="btn btn-ghost ms-cancel" onClick={onCancel}>
              {i18t('Cancel')}
            </button>
            <button type="button" className="btn btn-primary ms-confirm" onClick={confirm}>
              <IconCheck size={15} />
              {i18t('Confirm Selection')}
            </button>
          </div>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
