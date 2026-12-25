import { useLang } from "../../lib/i18n/react";
import { t as i18t } from "../../lib/i18n/store";
import { useMemo, useState } from 'react';
import type { GymBodyRegion, GymFocus, TrainingSession } from '../../lib/types';
import { sessionLoad, fmtShort } from '../../lib/utils';
import { Modal } from './bits';
import { BODY_REGIONS, GYM_FOCUSES, MUSCLE_GROUPS, UNCLASSIFIED, bodyRegionsLabel, derivedExerciseCount, derivedWorkingSets, gymMatchesFocus, gymMatchesRegion, gymSessionLabel, isGymFocus, isGymSession, muscleGroupsLabel, validExercises } from '../../lib/gymCategories';
import { muscleRegionMeta, selectionsForRole } from '../../lib/muscles';

/**
 * Read-only Gym training history for one swimmer in the Coach Dashboard.
 * Coaches can filter by body area and training focus; they can never edit.
 */
export function CoachGymPanel({
  sessions
}: {
  sessions: TrainingSession[];
}) {
  useLang();
  const [region, setRegion] = useState<'all' | GymBodyRegion>('all');
  const [focus, setFocus] = useState<'all' | GymFocus | 'unclassified'>('all');
  const [open, setOpen] = useState<TrainingSession | null>(null);
  const gym = useMemo(() => sessions.filter(isGymSession).slice().sort((a, b) => a.date < b.date ? 1 : -1), [sessions]);
  const filtered = useMemo(() => gym.filter(s => {
    if (region !== 'all' && !gymMatchesRegion(s, region)) return false;
    if (focus === 'unclassified') return !isGymFocus(s.trainingFocus);
    if (focus !== 'all' && !gymMatchesFocus(s, focus)) return false;
    return true;
  }), [gym, region, focus]);
  const totalMin = filtered.reduce((a, s) => a + s.durationMin, 0);
  const avgRpe = filtered.length ? Math.round(filtered.reduce((a, s) => a + s.rpe, 0) / filtered.length * 10) / 10 : null;
  const totalLoad = filtered.reduce((a, s) => a + sessionLoad(s), 0);
  const openPrimary = open ? selectionsForRole(open.muscleSelections ?? [], 'primary') : [];
  const openSecondary = open ? selectionsForRole(open.muscleSelections ?? [], 'secondary') : [];
  return <section className="c-panel">
      <div className="c-panel-head" style={{
      flexWrap: 'wrap'
    }}>
        <div>
          <h2>{i18t("Training Report — Gym")}</h2>
          <div className="sub">
            {gym.length} {i18t("Gym session")}{gym.length === 1 ? '' : 's'}{' '}{i18t("on file · read-only original submissions · Training Load = duration × RPE")}</div>
        </div>
        <div className="spacer" />
        <select className="c-select sm" value={region} onChange={e => setRegion(e.target.value as 'all' | GymBodyRegion)} aria-label={i18t("Filter Gym history by body area")}>
          <option value="all">{i18t("All body areas")}</option>
          {BODY_REGIONS.map(b => <option key={b.id} value={b.id}>
              {b.title}
            </option>)}
        </select>
        <select className="c-select sm" value={focus} onChange={e => setFocus(e.target.value as 'all' | GymFocus | 'unclassified')} aria-label={i18t("Filter Gym history by training focus")}>
          <option value="all">{i18t("All training focuses")}</option>
          {GYM_FOCUSES.map(f => <option key={f.id} value={f.id}>
              {i18t(f.title)}
            </option>)}
          <option value="unclassified">{i18t(UNCLASSIFIED)}</option>
        </select>
      </div>

      {gym.length === 0 ? <div className="c-empty" style={{
      padding: 22
    }}>{i18t("No Gym sessions logged yet.")}</div> : <>
          <div className="kg-summary">
            <span>{i18t("Showing")}<b>{filtered.length}</b> {i18t("of")} {gym.length}
            </span>
            <span>{i18t("Duration")}<b>{totalMin.toLocaleString()} {i18t("min")}</b>
            </span>
            <span>{i18t("Avg RPE")}<b>{avgRpe ?? '—'}</b>
            </span>
            <span>{i18t("Load")}<b>{totalLoad.toLocaleString()} {i18t("AU")}</b>
            </span>
          </div>
          {filtered.length === 0 ? <div className="c-empty" style={{
        padding: 18
      }}>{i18t("No Gym sessions match this filter.")}</div> : <div className="c-table-wrap cardify">
              <table className="ctable responsive compact">
                <thead>
                  <tr>
                    <th>{i18t("Date")}</th>
                    <th>{i18t("Body areas")}</th>
                    <th>{i18t("Muscle groups")}</th>
                    <th>{i18t("Primary focus")}</th>
                    <th>{i18t("Duration")}</th>
                    <th>{i18t("RPE")}</th>
                    <th>{i18t("Load")}</th>
                    <th>{i18t("Exercises")}</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(s => {
              const body = bodyRegionsLabel(s.bodyRegions ?? []);
              const muscles = muscleGroupsLabel(s.muscleGroups ?? []);
              const exCount = derivedExerciseCount(s);
              const sets = derivedWorkingSets(s);
              return <tr key={s.id} onClick={() => setOpen(s)} style={{
                cursor: 'pointer'
              }}>
                        <td data-label={i18t("Date")}>
                          <b>{fmtShort(s.date)}</b>
                        </td>
                        <td data-label={i18t("Body areas")}>
                          {body || <span style={{
                    color: 'var(--text-muted)'
                  }}>—</span>}
                        </td>
                        <td data-label={i18t("Muscle groups")}>
                          {muscles || <span style={{
                    color: 'var(--text-muted)'
                  }}>—</span>}
                        </td>
                        <td data-label={i18t("Primary focus")}>
                          {isGymFocus(s.trainingFocus) ? <>
                              {GYM_FOCUSES.find(f => f.id === s.trainingFocus)?.icon}{' '}
                              {i18t(GYM_FOCUSES.find(f => f.id === s.trainingFocus)?.title ?? '')}
                              {isGymFocus(s.secondaryFocus) && s.secondaryFocus !== s.trainingFocus && <span style={{
                      color: 'var(--text-muted)'
                    }}>
                                  {' '}
                                  + {i18t(GYM_FOCUSES.find(f => f.id === s.secondaryFocus)?.title ?? '')}
                                </span>}
                            </> : <span style={{
                    color: 'var(--text-muted)'
                  }}>{i18t(UNCLASSIFIED)}</span>}
                        </td>
                        <td data-label={i18t("Duration")}>{s.durationMin} {i18t("min")}</td>
                        <td data-label={i18t("RPE")}>{s.rpe}</td>
                        <td data-label={i18t("Load")}>{sessionLoad(s)} {i18t("AU")}</td>
                        <td data-label={i18t("Exercises")}>
                          {exCount ?? '—'}
                          {sets ? ` · ${sets} sets` : ''}
                        </td>
                      </tr>;
            })}
                </tbody>
              </table>
            </div>}
          <div className="c-chart-note">{i18t("Tap any Gym session for body areas, muscle groups, focus, exercise details and notes. Coaching access is read-only — athletes own and edit their own reports.")}</div>
        </>}

      {open && <Modal title={i18t('Gym session — {date}', { date: fmtShort(open.date) })} sub={i18t('{label} · submitted by athlete · read-only', { label: i18t(gymSessionLabel(open)) })} onClose={() => setOpen(null)} wide>
          <div className="kv-grid">
            <div className="kv-row">
              <span className="k">{i18t("Body areas")}</span>
              <span className="v">{bodyRegionsLabel(open.bodyRegions ?? []) || '—'}</span>
            </div>
            <div className="kv-row">
              <span className="k">{i18t("Muscle groups")}</span>
              <span className="v">{i18t(muscleGroupsLabel(open.muscleGroups ?? [])) || i18t('Not provided')}</span>
            </div>
            {open.muscleSelections && open.muscleSelections.length > 0 && <div className="kv-row" style={{
            gridColumn: '1 / -1'
          }}>
                <span className="k">{i18t("Specific muscles")}</span>
                <span className="v">
                  <div className="ms-compact-summary in-review">
                    {openPrimary.length > 0 && <div className="ms-compact-row">
                        <span className="ms-compact-role primary"><i aria-hidden="true" />{i18t("Primary")}</span>
                        <div className="ms-compact-chips">
                          {openPrimary.map(s => <span className="ms-compact-chip primary" key={s.id}>{muscleRegionMeta(s.id).commonName}</span>)}
                        </div>
                      </div>}
                    {openSecondary.length > 0 && <div className="ms-compact-row">
                        <span className="ms-compact-role secondary"><i aria-hidden="true" />{i18t("Secondary")}</span>
                        <div className="ms-compact-chips">
                          {openSecondary.map(s => <span className="ms-compact-chip secondary" key={s.id}>{muscleRegionMeta(s.id).commonName}</span>)}
                        </div>
                      </div>}
                  </div>
                </span>
              </div>}
            <div className="kv-row">
              <span className="k">{i18t("Primary focus")}</span>
              <span className="v">{isGymFocus(open.trainingFocus) ? i18t(GYM_FOCUSES.find(f => f.id === open.trainingFocus)?.title ?? '') : i18t(UNCLASSIFIED)}</span>
            </div>
            <div className="kv-row">
              <span className="k">{i18t("Secondary focus")}</span>
              <span className="v">
                {isGymFocus(open.secondaryFocus) ? i18t(GYM_FOCUSES.find(f => f.id === open.secondaryFocus)?.title ?? '') : '—'}
              </span>
            </div>
            <div className="kv-row">
              <span className="k">{i18t("Duration")}</span>
              <span className="v">{open.durationMin} {i18t("minutes")}</span>
            </div>
            <div className="kv-row">
              <span className="k">{i18t("RPE")}</span>
              <span className="v">{open.rpe} / 10</span>
            </div>
            <div className="kv-row">
              <span className="k">{i18t("Training Load")}</span>
              <span className="v">{sessionLoad(open)} {i18t("AU (duration × RPE, unchanged)")}</span>
            </div>
            <div className="kv-row">
              <span className="k">{i18t("Exercises · working sets")}</span>
              <span className="v">
                {derivedExerciseCount(open) ?? '—'} {i18t("exercises ·")} {derivedWorkingSets(open) ?? '—'}{i18t("sets")}</span>
            </div>
            <div className="kv-row" style={{
          gridColumn: '1 / -1'
        }}>
              <span className="k">{i18t("Athlete’s note")}</span>
              <span className={`v${open.notes?.trim() ? '' : ' missing'}`}>{open.notes?.trim() || i18t('Not recorded')}</span>
            </div>
          </div>

          {validExercises(open).length > 0 && <>
              <h4 style={{
          margin: '18px 0 8px'
        }}>{i18t("Exercise details")}</h4>
              <div className="c-table-wrap cardify">
                <table className="ctable responsive compact">
                  <thead>
                    <tr>
                      <th>{i18t("Exercise")}</th>
                      <th>{i18t("Target muscle")}</th>
                      <th>{i18t("Sets")}</th>
                      <th>{i18t("Reps")}</th>
                      <th>{i18t("Weight")}</th>
                      <th>{i18t("Notes")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {validExercises(open).map((e, i) => <tr key={i} className="no-hover">
                        <td data-label={i18t("Exercise")}>
                          <b>{e.name}</b>
                        </td>
                        <td data-label={i18t("Target muscle")}>
                          {e.muscle ? i18t(MUSCLE_GROUPS.find(m => m.id === e.muscle)?.label ?? e.muscle) : '—'}
                        </td>
                        <td data-label={i18t("Sets")}>{e.sets ?? '—'}</td>
                        <td data-label={i18t("Reps")}>{e.reps ?? '—'}</td>
                        <td data-label={i18t("Weight")}>{e.weightKg !== null && e.weightKg !== undefined ? `${e.weightKg} kg` : '—'}</td>
                        <td data-label={i18t("Notes")}>{e.notes?.trim() || '—'}</td>
                      </tr>)}
                  </tbody>
                </table>
              </div>
            </>}
          <div style={{
        height: 14
      }} />
        </Modal>}
    </section>;
}
