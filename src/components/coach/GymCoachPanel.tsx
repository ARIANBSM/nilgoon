import { useMemo, useState } from 'react';
import type { GymBodyRegion, GymFocus, TrainingSession } from '../../lib/types';
import { sessionLoad, fmtShort } from '../../lib/utils';
import { Modal } from './bits';
import {
  BODY_REGIONS,
  GYM_FOCUSES,
  MUSCLE_GROUPS,
  UNCLASSIFIED,
  bodyRegionsLabel,
  derivedExerciseCount,
  derivedWorkingSets,
  gymMatchesFocus,
  gymMatchesRegion,
  gymSessionLabel,
  isGymFocus,
  isGymSession,
  muscleGroupsLabel,
  validExercises,
} from '../../lib/gymCategories';

/**
 * Read-only Gym training history for one swimmer in the Coach Dashboard.
 * Coaches can filter by body area and training focus; they can never edit.
 */
export function CoachGymPanel({ sessions }: { sessions: TrainingSession[] }) {
  const [region, setRegion] = useState<'all' | GymBodyRegion>('all');
  const [focus, setFocus] = useState<'all' | GymFocus | 'unclassified'>('all');
  const [open, setOpen] = useState<TrainingSession | null>(null);

  const gym = useMemo(() => sessions.filter(isGymSession).slice().sort((a, b) => (a.date < b.date ? 1 : -1)), [sessions]);

  const filtered = useMemo(
    () =>
      gym.filter((s) => {
        if (region !== 'all' && !gymMatchesRegion(s, region)) return false;
        if (focus === 'unclassified') return !isGymFocus(s.trainingFocus);
        if (focus !== 'all' && !gymMatchesFocus(s, focus)) return false;
        return true;
      }),
    [gym, region, focus],
  );

  const totalMin = filtered.reduce((a, s) => a + s.durationMin, 0);
  const avgRpe = filtered.length ? Math.round((filtered.reduce((a, s) => a + s.rpe, 0) / filtered.length) * 10) / 10 : null;
  const totalLoad = filtered.reduce((a, s) => a + sessionLoad(s), 0);

  return (
    <section className="c-panel">
      <div className="c-panel-head" style={{ flexWrap: 'wrap' }}>
        <div>
          <h2>Training Report — Gym</h2>
          <div className="sub">
            {gym.length} Gym session{gym.length === 1 ? '' : 's'} on file · read-only original submissions · Training
            Load = duration × RPE
          </div>
        </div>
        <div className="spacer" />
        <select
          className="c-select sm"
          value={region}
          onChange={(e) => setRegion(e.target.value as 'all' | GymBodyRegion)}
          aria-label="Filter Gym history by body area"
        >
          <option value="all">All body areas</option>
          {BODY_REGIONS.map((b) => (
            <option key={b.id} value={b.id}>
              {b.title}
            </option>
          ))}
        </select>
        <select
          className="c-select sm"
          value={focus}
          onChange={(e) => setFocus(e.target.value as 'all' | GymFocus | 'unclassified')}
          aria-label="Filter Gym history by training focus"
        >
          <option value="all">All training focuses</option>
          {GYM_FOCUSES.map((f) => (
            <option key={f.id} value={f.id}>
              {f.title}
            </option>
          ))}
          <option value="unclassified">{UNCLASSIFIED}</option>
        </select>
      </div>

      {gym.length === 0 ? (
        <div className="c-empty" style={{ padding: 22 }}>
          No Gym sessions logged yet.
        </div>
      ) : (
        <>
          <div className="kg-summary">
            <span>
              Showing <b>{filtered.length}</b> of {gym.length}
            </span>
            <span>
              Duration <b>{totalMin.toLocaleString()} min</b>
            </span>
            <span>
              Avg RPE <b>{avgRpe ?? '—'}</b>
            </span>
            <span>
              Load <b>{totalLoad.toLocaleString()} AU</b>
            </span>
          </div>
          {filtered.length === 0 ? (
            <div className="c-empty" style={{ padding: 18 }}>
              No Gym sessions match this filter.
            </div>
          ) : (
            <div className="c-table-wrap cardify">
              <table className="ctable responsive compact">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Body areas</th>
                    <th>Muscle groups</th>
                    <th>Primary focus</th>
                    <th>Duration</th>
                    <th>RPE</th>
                    <th>Load</th>
                    <th>Exercises</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((s) => {
                    const body = bodyRegionsLabel(s.bodyRegions ?? []);
                    const muscles = muscleGroupsLabel(s.muscleGroups ?? []);
                    const exCount = derivedExerciseCount(s);
                    const sets = derivedWorkingSets(s);
                    return (
                      <tr key={s.id} onClick={() => setOpen(s)} style={{ cursor: 'pointer' }}>
                        <td data-label="Date">
                          <b>{fmtShort(s.date)}</b>
                        </td>
                        <td data-label="Body areas">
                          {body || <span style={{ color: 'var(--text-muted)' }}>—</span>}
                        </td>
                        <td data-label="Muscle groups">
                          {muscles || <span style={{ color: 'var(--text-muted)' }}>—</span>}
                        </td>
                        <td data-label="Primary focus">
                          {isGymFocus(s.trainingFocus) ? (
                            <>
                              {GYM_FOCUSES.find((f) => f.id === s.trainingFocus)?.icon}{' '}
                              {GYM_FOCUSES.find((f) => f.id === s.trainingFocus)?.title}
                              {isGymFocus(s.secondaryFocus) && s.secondaryFocus !== s.trainingFocus && (
                                <span style={{ color: 'var(--text-muted)' }}>
                                  {' '}
                                  + {GYM_FOCUSES.find((f) => f.id === s.secondaryFocus)?.title}
                                </span>
                              )}
                            </>
                          ) : (
                            <span style={{ color: 'var(--text-muted)' }}>{UNCLASSIFIED}</span>
                          )}
                        </td>
                        <td data-label="Duration">{s.durationMin} min</td>
                        <td data-label="RPE">{s.rpe}</td>
                        <td data-label="Load">{sessionLoad(s)} AU</td>
                        <td data-label="Exercises">
                          {exCount ?? '—'}
                          {sets ? ` · ${sets} sets` : ''}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div className="c-chart-note">
            Tap any Gym session for body areas, muscle groups, focus, exercise details and notes. Coaching access is
            read-only — athletes own and edit their own reports.
          </div>
        </>
      )}

      {open && (
        <Modal
          title={`Gym session — ${fmtShort(open.date)}`}
          sub={`${gymSessionLabel(open)} · submitted by athlete · read-only`}
          onClose={() => setOpen(null)}
          wide
        >
          <div className="kv-grid">
            <div className="kv-row">
              <span className="k">Body areas</span>
              <span className="v">{bodyRegionsLabel(open.bodyRegions ?? []) || '—'}</span>
            </div>
            <div className="kv-row">
              <span className="k">Muscle groups</span>
              <span className="v">{muscleGroupsLabel(open.muscleGroups ?? []) || 'Not provided'}</span>
            </div>
            <div className="kv-row">
              <span className="k">Primary focus</span>
              <span className="v">{isGymFocus(open.trainingFocus) ? GYM_FOCUSES.find((f) => f.id === open.trainingFocus)?.title : UNCLASSIFIED}</span>
            </div>
            <div className="kv-row">
              <span className="k">Secondary focus</span>
              <span className="v">
                {isGymFocus(open.secondaryFocus) ? GYM_FOCUSES.find((f) => f.id === open.secondaryFocus)?.title : '—'}
              </span>
            </div>
            <div className="kv-row">
              <span className="k">Duration</span>
              <span className="v">{open.durationMin} minutes</span>
            </div>
            <div className="kv-row">
              <span className="k">RPE</span>
              <span className="v">{open.rpe} / 10</span>
            </div>
            <div className="kv-row">
              <span className="k">Training Load</span>
              <span className="v">{sessionLoad(open)} AU (duration × RPE, unchanged)</span>
            </div>
            <div className="kv-row">
              <span className="k">Exercises · working sets</span>
              <span className="v">
                {derivedExerciseCount(open) ?? '—'} exercises · {derivedWorkingSets(open) ?? '—'} sets
              </span>
            </div>
            <div className="kv-row" style={{ gridColumn: '1 / -1' }}>
              <span className="k">Athlete’s note</span>
              <span className={`v${open.notes?.trim() ? '' : ' missing'}`}>{open.notes?.trim() || 'Not recorded'}</span>
            </div>
          </div>

          {validExercises(open).length > 0 && (
            <>
              <h4 style={{ margin: '18px 0 8px' }}>Exercise details</h4>
              <div className="c-table-wrap cardify">
                <table className="ctable responsive compact">
                  <thead>
                    <tr>
                      <th>Exercise</th>
                      <th>Target muscle</th>
                      <th>Sets</th>
                      <th>Reps</th>
                      <th>Weight</th>
                      <th>Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {validExercises(open).map((e, i) => (
                      <tr key={i} className="no-hover">
                        <td data-label="Exercise">
                          <b>{e.name}</b>
                        </td>
                        <td data-label="Target muscle">
                          {e.muscle ? MUSCLE_GROUPS.find((m) => m.id === e.muscle)?.label ?? e.muscle : '—'}
                        </td>
                        <td data-label="Sets">{e.sets ?? '—'}</td>
                        <td data-label="Reps">{e.reps ?? '—'}</td>
                        <td data-label="Weight">{e.weightKg !== null && e.weightKg !== undefined ? `${e.weightKg} kg` : '—'}</td>
                        <td data-label="Notes">{e.notes?.trim() || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          <div style={{ height: 14 }} />
        </Modal>
      )}
    </section>
  );
}
