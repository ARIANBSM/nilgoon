import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ISODate } from '../lib/types';
import { addDays, fmtWeekday, parseISO, todayISO } from '../lib/utils';
import {
  IconCalendar,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconClock,
  IconClose,
  IconNotebookPen,
  IconPlus,
  IconTrash,
} from '../components/icons';
import {
  DEFAULT_SLOT_COUNT,
  MAX_SLOTS,
  addSlot,
  applyTemplateActivities,
  cleanName,
  defaultActivities,
  deleteSlot,
  formatTime,
  minuteOptions,
  parseTime,
  routineProgress,
  setActivityName,
  setActivityTime,
  templateActivitiesFrom,
  to24,
  toggleStatus,
  type RoutineActivity,
  type RoutineTemplate,
  type TimeFormat,
} from '../lib/routine';
import {
  deleteRoutineTemplate,
  listRoutineTemplates,
  loadRoutineDay,
  loadRoutineRange,
  loadRoutineTimeFormat,
  saveRoutineDay,
  saveRoutineTemplate,
  saveRoutineTimeFormat,
} from '../lib/routineCloud';

/* ------------------------------------------------------------------------- */

const LONG_DATE = new Intl.DateTimeFormat('en-US', {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
  year: 'numeric',
});

function longDate(d: ISODate): string {
  return LONG_DATE.format(parseISO(d));
}

function shortDate(d: ISODate): string {
  return new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).format(parseISO(d));
}

type ModalState =
  | null
  | { kind: 'saveTemplate' }
  | { kind: 'templates' }
  | { kind: 'confirm'; title: string; body: string; confirmLabel: string; danger?: boolean; action: () => void };

/* ------------------------------------------------------------------------- */
/* Time picker                                                                */
/* ------------------------------------------------------------------------- */

function TimePicker({
  value,
  format,
  onSave,
  onClose,
}: {
  value: string | null;
  format: TimeFormat;
  onSave: (time: string | null) => void;
  onClose: () => void;
}) {
  const initial = parseTime(value) ?? { hour12: 6, minute: 0, period: 'AM' as const };
  const [hour, setHour] = useState(initial.hour12);
  const [minute, setMinute] = useState(initial.minute);
  const [period, setPeriod] = useState<'AM' | 'PM'>(initial.period);
  const minutes = useMemo(() => minuteOptions(initial.minute), [initial.minute]);
  const preview24 = to24(hour, minute, period);
  const preview = formatTime(preview24, format);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="dr-overlay dr-time-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dr-modal dr-time-modal" role="dialog" aria-modal="true" aria-labelledby="dr-time-title">
        <div className="dr-modal-head">
          <div>
            <h3 id="dr-time-title">Select time</h3>
            <div className="dr-modal-sub">Pick an hour, minute and AM / PM.</div>
          </div>
          <button className="dr-icon-btn" onClick={onClose} aria-label="Close time picker">
            <IconClose size={16} />
          </button>
        </div>

        <div className="dr-time-preview" aria-live="polite">
          <IconClock size={18} />
          <strong>{preview}</strong>
          <span>{format === '24h' ? '24-hour display' : '12-hour display'}</span>
        </div>

        <div className="dr-time-grid-wrap">
          <div className="dr-time-group">
            <div className="dr-time-label">Hour</div>
            <div className="dr-hour-grid" role="group" aria-label="Hour">
              {Array.from({ length: 12 }, (_, i) => i + 1).map((h) => (
                <button
                  key={h}
                  type="button"
                  className={`dr-pick ${hour === h ? 'active' : ''}`}
                  onClick={() => setHour(h)}
                  aria-pressed={hour === h}
                  aria-label={`${h} o'clock`}
                >
                  {h}
                </button>
              ))}
            </div>
          </div>

          <div className="dr-time-group">
            <div className="dr-time-label">Minute</div>
            <div className="dr-min-grid" role="group" aria-label="Minute">
              {minutes.map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`dr-pick dr-pick-min ${minute === m ? 'active' : ''}`}
                  onClick={() => setMinute(m)}
                  aria-pressed={minute === m}
                >
                  {String(m).padStart(2, '0')}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="dr-period-row">
          <span className="dr-time-label">Period</span>
          <div className="dr-period-seg" role="group" aria-label="AM or PM">
            {(['AM', 'PM'] as const).map((p) => (
              <button
                key={p}
                type="button"
                className={`dr-period-btn ${period === p ? 'active' : ''}`}
                onClick={() => setPeriod(p)}
                aria-pressed={period === p}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        <div className="dr-modal-foot">
          <button
            type="button"
            className="dr-btn dr-btn-ghost"
            onClick={() => onSave(null)}
            disabled={value === null}
          >
            Clear time
          </button>
          <div className="dr-modal-foot-right">
            <button type="button" className="dr-btn dr-btn-ghost" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="dr-btn dr-btn-primary" onClick={() => onSave(preview24)}>
              Set time
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------------- */
/* Page                                                                       */
/* ------------------------------------------------------------------------- */

export function DailyRoutine({ userId, onToast }: { userId: string; onToast: (msg: string) => void }) {
  const today = todayISO();
  const [date, setDate] = useState<ISODate>(today);
  const [activities, setActivities] = useState<RoutineActivity[]>(() => defaultActivities());
  const [loading, setLoading] = useState(true);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  const [templates, setTemplates] = useState<RoutineTemplate[]>([]);
  const [timeFormat, setTimeFormat] = useState<TimeFormat>('12h');
  const [weekMap, setWeekMap] = useState<Record<string, RoutineActivity[]>>({});

  const [editingName, setEditingName] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState('');
  const cancelEditRef = useRef(false);

  const [timeEditorId, setTimeEditorId] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalState>(null);
  const [templateName, setTemplateName] = useState('');
  const [templateBusy, setTemplateBusy] = useState(false);

  const toastRef = useRef(onToast);
  toastRef.current = onToast;
  const loadToken = useRef(0);
  const saveChain = useRef<Promise<void>>(Promise.resolve());
  const savedTimer = useRef<number | null>(null);

  const isToday = date === today;
  const progress = useMemo(() => routineProgress(activities), [activities]);
  const activeTemplateTarget = activities.filter((a) => cleanName(a.name)).length;

  /* ---- week strip dates (Sun..Sat around the selected date) ---- */
  const weekDates = useMemo(() => {
    const d = parseISO(date);
    const start = addDays(date, -d.getDay());
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }, [date]);

  /* ---- load the selected day's routine ---- */
  useEffect(() => {
    const token = ++loadToken.current;
    setLoading(true);
    setEditingName(null);
    setTimeEditorId(null);
    loadRoutineDay(userId, date)
      .then((rows) => {
        if (token !== loadToken.current) return;
        const list = rows ?? defaultActivities();
        setActivities(list);
        setWeekMap((m) => {
          const nextMap = { ...m };
          if (rows) nextMap[date] = rows;
          else delete nextMap[date];
          return nextMap;
        });
        setLoading(false);
        setSaveState('idle');
      })
      .catch(() => {
        if (token !== loadToken.current) return;
        setActivities(defaultActivities());
        setLoading(false);
        toastRef.current('Could not load this day’s routine — check your connection');
      });
  }, [userId, date]);

  /* ---- templates + saved time format (once per account) ---- */
  useEffect(() => {
    let alive = true;
    listRoutineTemplates(userId)
      .then((t) => alive && setTemplates(t))
      .catch(() => undefined);
    loadRoutineTimeFormat(userId)
      .then((f) => alive && setTimeFormat(f))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [userId]);

  /* Week strip stays in sync from saved rows; local saves patch weekMap
     directly (see persist) and day loads patch it when they resolve. */
  useEffect(() => {
    let alive = true;
    loadRoutineRange(userId, weekDates)
      .then((map) => {
        if (!alive) return;
        setWeekMap((prev) => {
          const merged = { ...map };
          // keep the in-flight day's local state while that day is open
          if (prev[date]) merged[date] = prev[date];
          return merged;
        });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekDates, userId]);

  /* ---- persist the current day (serialized, latest wins) ---- */
  const persist = useCallback(
    (next: RoutineActivity[], targetDate: ISODate = date) => {
      setActivities(next);
      setSaveState('saving');
      if (savedTimer.current) window.clearTimeout(savedTimer.current);
      saveChain.current = saveChain.current
        .catch(() => undefined)
        .then(() => saveRoutineDay(userId, targetDate, next))
        .then(
          () => {
            setWeekMap((m) => ({ ...m, [targetDate]: next }));
            setSaveState('saved');
            if (savedTimer.current) window.clearTimeout(savedTimer.current);
            savedTimer.current = window.setTimeout(() => setSaveState((s) => (s === 'saved' ? 'idle' : s)), 1800);
          },
          () => {
            setSaveState('error');
            toastRef.current('Could not save — check your connection');
          },
        );
    },
    [userId, date],
  );

  /* ---- name editing ---- */
  const startEdit = (a: RoutineActivity) => {
    cancelEditRef.current = false;
    setNameDraft(a.name);
    setEditingName(a.id);
  };

  const commitName = (id: string, raw: string) => {
    const target = activities.find((a) => a.id === id);
    setEditingName(null);
    if (!target) return;
    const cleaned = cleanName(raw);
    if (cleaned === target.name) return;
    persist(setActivityName(activities, id, cleaned));
  };

  /* ---- status / time / slots ---- */
  const markStatus = (id: string, target: 'done' | 'missed') => {
    persist(toggleStatus(activities, id, target));
  };

  const saveTime = (id: string, time: string | null) => {
    setTimeEditorId(null);
    persist(setActivityTime(activities, id, time));
  };

  const onAddSlot = () => {
    if (activities.length >= MAX_SLOTS) {
      toastRef.current(`A day supports up to ${MAX_SLOTS} activity slots`);
      return;
    }
    persist(addSlot(activities));
  };

  const onDeleteSlot = (a: RoutineActivity) => {
    if (cleanName(a.name)) {
      setModal({
        kind: 'confirm',
        title: 'Delete activity?',
        body: `“${cleanName(a.name)}” will be removed from ${isToday ? 'today’s' : shortDate(date) + '’s'} routine.`,
        confirmLabel: 'Delete activity',
        danger: true,
        action: () => persist(deleteSlot(activities, a.id)),
      });
    } else {
      persist(deleteSlot(activities, a.id));
    }
  };

  /* ---- templates ---- */
  const askSaveTemplate = () => {
    if (activeTemplateTarget === 0) {
      toastRef.current('Name at least one activity before saving a template');
      return;
    }
    setTemplateName(`My routine`);
    setModal({ kind: 'saveTemplate' });
  };

  const doSaveTemplate = async () => {
    const name = cleanName(templateName);
    if (!name) {
      toastRef.current('Give the template a name');
      return;
    }
    setTemplateBusy(true);
    try {
      const saved = await saveRoutineTemplate(userId, name, activities);
      setTemplates((list) => [saved, ...list.filter((t) => t.id !== saved.id)]);
      setModal(null);
      toastRef.current(`Template “${saved.name}” saved (${templateActivitiesFrom(activities).length} activities)`);
    } catch (e) {
      toastRef.current(e instanceof Error ? e.message : 'Could not save template');
    } finally {
      setTemplateBusy(false);
    }
  };

  const askApplyTemplate = (tpl: RoutineTemplate) => {
    const apply = () => {
      const next = applyTemplateActivities(tpl.activities);
      setModal(null);
      persist(next);
      toastRef.current(`Template “${tpl.name}” applied to ${isToday ? 'today' : shortDate(date)}`);
    };
    if (activeTemplateTarget > 0) {
      setModal({
        kind: 'confirm',
        title: `Apply “${tpl.name}”?`,
        body: `This replaces ${isToday ? 'today’s' : shortDate(date) + '’s'} schedule with the template. Completion marks on this day start fresh; other days are not changed.`,
        confirmLabel: 'Apply template',
        action: apply,
      });
    } else {
      apply();
    }
  };

  const askDeleteTemplate = (tpl: RoutineTemplate) => {
    setModal({
      kind: 'confirm',
      title: `Delete template “${tpl.name}”?`,
      body: 'The template is removed. Your saved daily routines are not affected.',
      confirmLabel: 'Delete template',
      danger: true,
      action: () => {
        deleteRoutineTemplate(userId, tpl.id)
          .then(() => {
            setTemplates((list) => list.filter((t) => t.id !== tpl.id));
            toastRef.current('Template deleted');
          })
          .catch(() => toastRef.current('Could not delete template'));
      },
    });
  };

  const askCopyPrevious = async () => {
    const prev = addDays(date, -1);
    try {
      const rows = await loadRoutineDay(userId, prev);
      const named = (rows ?? []).filter((a) => cleanName(a.name));
      if (named.length === 0) {
        toastRef.current(`No routine found for ${shortDate(prev)}`);
        return;
      }
      const apply = () => {
        setModal(null);
        persist(applyTemplateActivities(named));
        toastRef.current(`Copied ${named.length} activities from ${shortDate(prev)}`);
      };
      if (activeTemplateTarget > 0) {
        setModal({
          kind: 'confirm',
          title: `Copy ${shortDate(prev)}’s routine?`,
          body: `This replaces ${isToday ? 'today’s' : shortDate(date) + '’s'} schedule with ${named.length} activities from ${shortDate(prev)}. Completion marks start fresh; other days are not changed.`,
          confirmLabel: 'Copy routine',
          action: apply,
        });
      } else {
        apply();
      }
    } catch {
      toastRef.current('Could not load the previous day');
    }
  };

  const toggleTimeFormat = () => {
    const next: TimeFormat = timeFormat === '12h' ? '24h' : '12h';
    setTimeFormat(next);
    saveRoutineTimeFormat(userId, next).catch(() => toastRef.current('Could not save time format preference'));
  };

  const changeDate = (next: ISODate) => {
    if (!next) return;
    setModal(null);
    setDate(next);
  };

  const timeTarget = timeEditorId ? activities.find((a) => a.id === timeEditorId) : null;

  /* ---- render ---- */
  return (
    <div className="dr-page">
      <section className="dr-hero">
        <div className="dr-hero-copy">
          <div className="dr-kicker">
            <span className="dr-kicker-mark">
              <IconNotebookPen size={15} />
            </span>
            Personal planner
          </div>
          <h1 className="dr-title">
            Daily Routine
            <span className="dr-title-tag">Planner</span>
          </h1>
          <p className="dr-subtitle">Plan your day. Build consistency. Track your progress.</p>

          <div className="dr-datebar">
            <button
              type="button"
              className="dr-nav-btn"
              onClick={() => changeDate(addDays(date, -1))}
              aria-label="Previous day"
            >
              <IconChevronLeft size={18} />
            </button>
            <div className="dr-date-display">
              <div className="dr-date-main">{longDate(date)}</div>
              <div className="dr-date-meta">
                {isToday ? 'Today' : date < today ? 'Past day' : 'Upcoming day'}
                <span className="dr-dot-sep">·</span>
                <label className="dr-date-pick">
                  <IconCalendar size={13} />
                  <span>Pick a date</span>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => changeDate(e.target.value || today)}
                    aria-label="Choose date"
                  />
                </label>
                {!isToday && (
                  <button type="button" className="dr-today-btn" onClick={() => changeDate(today)}>
                    Back to today
                  </button>
                )}
              </div>
            </div>
            <button
              type="button"
              className="dr-nav-btn"
              onClick={() => changeDate(addDays(date, 1))}
              aria-label="Next day"
            >
              <IconChevronRight size={18} />
            </button>
          </div>

          <div className="dr-week" role="group" aria-label="Week overview">
            {weekDates.map((d) => {
              const list = weekMap[d];
              const named = list ? list.filter((a) => cleanName(a.name)).length : 0;
              const pct = list && list.length > 0 ? routineProgress(list).percent : null;
              const cls = `dr-week-day ${d === date ? 'active' : ''} ${d === today ? 'today' : ''}`;
              return (
                <button
                  key={d}
                  type="button"
                  className={cls}
                  onClick={() => changeDate(d)}
                  aria-label={`${longDate(d)}${pct !== null ? ` — ${pct}% complete` : ''}`}
                  aria-current={d === date ? 'date' : undefined}
                >
                  <span className="dr-week-wd">{fmtWeekday(d).slice(0, 1)}</span>
                  <span className="dr-week-num">{parseISO(d).getDate()}</span>
                  <span
                    className={`dr-week-ring ${pct === 100 ? 'full' : pct !== null && pct > 0 ? 'part' : ''}`}
                    title={list ? `${named} activities · ${pct ?? 0}%` : 'No routine saved'}
                  >
                    {pct !== null ? `${pct}%` : '·'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="dr-hero-progress">
          <div className="dr-ring-wrap">
            <svg className="dr-ring" viewBox="0 0 120 120" role="img" aria-label={`${progress.percent}% complete`}>
              <defs>
                <linearGradient id="drRingGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="var(--blue-500)" />
                  <stop offset="55%" stopColor="var(--cyan-400)" />
                  <stop offset="100%" stopColor="#a78bfa" />
                </linearGradient>
              </defs>
              <circle cx="60" cy="60" r="50" className="dr-ring-track" />
              <circle
                cx="60"
                cy="60"
                r="50"
                className="dr-ring-fill"
                stroke="url(#drRingGrad)"
                strokeDasharray={`${(progress.percent / 100) * 314.16} 314.16`}
                transform="rotate(-90 60 60)"
              />
            </svg>
            <div className="dr-ring-center">
              <div className="dr-ring-pct">{progress.percent}%</div>
              <div className="dr-ring-cap">complete</div>
            </div>
          </div>
          <div className="dr-progress-side">
            <div className="dr-progress-title">Today’s progress</div>
            <div className="dr-progress-sub">
              {progress.completed} of {progress.total} activities completed
            </div>
            <div className="dr-bar" aria-hidden="true">
              <i style={{ width: `${progress.percent}%` }} />
            </div>
            <div className="dr-stat-grid">
              <div className="dr-stat dr-stat-done">
                <span className="dr-stat-val">{progress.completed}</span>
                <span className="dr-stat-lab">Completed</span>
              </div>
              <div className="dr-stat">
                <span className="dr-stat-val">{progress.remaining}</span>
                <span className="dr-stat-lab">Remaining</span>
              </div>
              <div className="dr-stat dr-stat-missed">
                <span className="dr-stat-val">{progress.missed}</span>
                <span className="dr-stat-lab">Not completed</span>
              </div>
              <div className="dr-stat">
                <span className="dr-stat-val">{progress.pending}</span>
                <span className="dr-stat-lab">Pending</span>
              </div>
            </div>
            <div className="dr-save-line" aria-live="polite">
              {saveState === 'saving' && 'Saving…'}
              {saveState === 'saved' && '✓ Saved'}
              {saveState === 'error' && 'Not saved — retry by editing again'}
              {saveState === 'idle' && `${progress.total} total slots`}
            </div>
          </div>
        </div>
      </section>

      <section className="dr-sheet">
        <div className="dr-sheet-head">
          <div>
            <h2 className="dr-sheet-title">
              <IconNotebookPen size={17} />
              {isToday ? 'Today’s schedule' : `${shortDate(date)} schedule`}
            </h2>
            <div className="dr-sheet-sub">
              Tap a name to edit, tap the time to change it, ✓ = done, ✕ = not done.
            </div>
          </div>
          <div className="dr-tools">
            <button type="button" className="dr-tool" onClick={() => setModal({ kind: 'templates' })}>
              Templates{templates.length > 0 ? ` (${templates.length})` : ''}
            </button>
            <button type="button" className="dr-tool" onClick={askSaveTemplate}>
              Save as template
            </button>
            <button type="button" className="dr-tool" onClick={askCopyPrevious}>
              Copy previous day
            </button>
            <button
              type="button"
              className="dr-fmt-toggle"
              onClick={toggleTimeFormat}
              title="Switch between 12-hour and 24-hour time display"
              aria-label={`Time format: ${timeFormat === '12h' ? '12-hour' : '24-hour'}. Click to switch.`}
            >
              {timeFormat === '12h' ? '12h' : '24h'}
            </button>
          </div>
        </div>

        {loading ? (
          <div className="dr-rows" aria-busy="true" aria-label="Loading routine">
            {Array.from({ length: DEFAULT_SLOT_COUNT }, (_, i) => (
              <div key={i} className="dr-row dr-row-skel">
                <span className="skeleton sk-dot" />
                <span className="skeleton sk-line" style={{ flex: 1, marginBottom: 0 }} />
                <span className="skeleton sk-chip" />
              </div>
            ))}
          </div>
        ) : activities.length === 0 ? (
          <div className="dr-empty">
            <div className="dr-empty-title">No activity slots for this day</div>
            <div className="dr-empty-sub">Add a slot to start planning.</div>
            <button type="button" className="dr-btn dr-btn-primary" onClick={onAddSlot}>
              <IconPlus size={15} /> Add slot
            </button>
          </div>
        ) : (
          <div className="dr-rows">
            {activities.map((a, idx) => {
              const named = cleanName(a.name).length > 0;
              const rowCls = `dr-row ${a.status === 'done' ? 'is-done' : ''} ${a.status === 'missed' ? 'is-missed' : ''} ${
                !named ? 'is-empty' : ''
              }`;
              return (
                <div key={a.id} className={rowCls} data-activity-id={a.id}>
                  <span className="dr-row-index" aria-hidden="true">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <div className="dr-status">
                    <button
                      type="button"
                      className={`dr-st-btn dr-st-done ${a.status === 'done' ? 'active' : ''}`}
                      onClick={() => markStatus(a.id, 'done')}
                      aria-pressed={a.status === 'done'}
                      aria-label={`Mark activity ${idx + 1} completed`}
                      title="Completed"
                    >
                      <IconCheck size={16} />
                    </button>
                    <button
                      type="button"
                      className={`dr-st-btn dr-st-miss ${a.status === 'missed' ? 'active' : ''}`}
                      onClick={() => markStatus(a.id, 'missed')}
                      aria-pressed={a.status === 'missed'}
                      aria-label={`Mark activity ${idx + 1} not completed`}
                      title="Not completed"
                    >
                      <IconClose size={15} />
                    </button>
                  </div>

                  <div className="dr-main">
                    {editingName === a.id ? (
                      <input
                        className="dr-name-input"
                        autoFocus
                        value={nameDraft}
                        maxLength={120}
                        placeholder="Activity name"
                        aria-label="Activity name"
                        onChange={(e) => setNameDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            e.currentTarget.blur();
                          } else if (e.key === 'Escape') {
                            cancelEditRef.current = true;
                            e.currentTarget.blur();
                          }
                        }}
                        onBlur={() => {
                          if (cancelEditRef.current) {
                            cancelEditRef.current = false;
                            setEditingName(null);
                            return;
                          }
                          commitName(a.id, nameDraft);
                        }}
                      />
                    ) : (
                      <button
                        type="button"
                        className="dr-name-btn"
                        onClick={() => startEdit(a)}
                        aria-label={named ? `Edit activity name: ${a.name}` : `Add activity name for slot ${idx + 1}`}
                      >
                        {named ? (
                          <span className="dr-name-text">{a.name}</span>
                        ) : (
                          <span className="dr-name-empty">Add activity…</span>
                        )}
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    className={`dr-time-btn ${a.time ? '' : 'is-unset'}`}
                    onClick={() => setTimeEditorId(a.id)}
                    aria-label={`${a.time ? `Time ${formatTime(a.time, timeFormat)}` : 'No time set'} — change time for activity ${idx + 1}`}
                  >
                    <IconClock size={14} />
                    <span>{a.time ? formatTime(a.time, timeFormat) : 'Set time'}</span>
                  </button>

                  <button
                    type="button"
                    className="dr-del-btn"
                    onClick={() => onDeleteSlot(a)}
                    aria-label={`Delete slot ${idx + 1}${named ? `: ${a.name}` : ''}`}
                    title="Delete slot"
                  >
                    <IconTrash size={15} />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {!loading && (
          <button type="button" className="dr-add" onClick={onAddSlot} disabled={activities.length >= MAX_SLOTS}>
            <IconPlus size={17} />
            <span>Add slot</span>
            <em>
              {activities.length} of {MAX_SLOTS} slots
            </em>
          </button>
        )}

        <div className="dr-sheet-foot">
          <span>
            <b>Tip:</b> keep seven core slots or add more — every slot has its own name, time and status. Routines are
            saved per day, so checking something today never changes tomorrow.
          </span>
        </div>
      </section>

      {timeTarget && (
        <TimePicker
          value={timeTarget.time}
          format={timeFormat}
          onSave={(t) => saveTime(timeTarget.id, t)}
          onClose={() => setTimeEditorId(null)}
        />
      )}

      {modal?.kind === 'saveTemplate' && (
        <div className="dr-overlay" onMouseDown={(e) => e.target === e.currentTarget && setModal(null)}>
          <div className="dr-modal" role="dialog" aria-modal="true" aria-labelledby="dr-tpl-save-title">
            <div className="dr-modal-head">
              <div>
                <h3 id="dr-tpl-save-title">Save as template</h3>
                <div className="dr-modal-sub">Reuse this schedule on any day. Completion marks are not stored.</div>
              </div>
              <button className="dr-icon-btn" onClick={() => setModal(null)} aria-label="Close">
                <IconClose size={16} />
              </button>
            </div>
            <div className="dr-field">
              <label htmlFor="dr-template-name">Template name</label>
              <input
                id="dr-template-name"
                autoFocus
                value={templateName}
                maxLength={60}
                placeholder="e.g. School day"
                onChange={(e) => setTemplateName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !templateBusy) doSaveTemplate();
                }}
              />
            </div>
            <div className="dr-modal-note">
              {activeTemplateTarget} named activities from {isToday ? 'today' : shortDate(date)} will be saved. Existing
              template with the same name is replaced.
            </div>
            <div className="dr-modal-foot">
              <span />
              <div className="dr-modal-foot-right">
                <button type="button" className="dr-btn dr-btn-ghost" onClick={() => setModal(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="dr-btn dr-btn-primary"
                  onClick={doSaveTemplate}
                  disabled={templateBusy}
                >
                  {templateBusy ? 'Saving…' : 'Save template'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {modal?.kind === 'templates' && (
        <div className="dr-overlay" onMouseDown={(e) => e.target === e.currentTarget && setModal(null)}>
          <div className="dr-modal dr-modal-wide" role="dialog" aria-modal="true" aria-labelledby="dr-tpl-title">
            <div className="dr-modal-head">
              <div>
                <h3 id="dr-tpl-title">Your routines</h3>
                <div className="dr-modal-sub">
                  Apply a saved template or copy a previous day. Applying only changes {isToday ? 'today' : shortDate(date)}.
                </div>
              </div>
              <button className="dr-icon-btn" onClick={() => setModal(null)} aria-label="Close">
                <IconClose size={16} />
              </button>
            </div>

            <button
              type="button"
              className="dr-tpl-row dr-tpl-action"
              onClick={async () => {
                setModal(null);
                await askCopyPrevious();
              }}
            >
              <span className="dr-tpl-ico">
                <IconChevronLeft size={16} />
              </span>
              <span className="dr-tpl-main">
                <span className="dr-tpl-name">Copy previous day</span>
                <span className="dr-tpl-sub">Bring {shortDate(addDays(date, -1))}’s activities into this day</span>
              </span>
            </button>

            {templates.length === 0 ? (
              <div className="dr-tpl-empty">
                <div className="dr-empty-title">No templates yet</div>
                <div className="dr-empty-sub">
                  Finish today’s schedule, then use “Save as template” to reuse it anytime.
                </div>
              </div>
            ) : (
              <div className="dr-tpl-list">
                {templates.map((t) => {
                  const named = t.activities.filter((a) => cleanName(a.name));
                  const preview = named
                    .slice(0, 3)
                    .map((a) => `${formatTime(a.time ?? null, timeFormat) || '—'} ${cleanName(a.name)}`)
                    .join(' · ');
                  return (
                    <div key={t.id} className="dr-tpl-row">
                      <span className="dr-tpl-ico">
                        <IconNotebookPen size={16} />
                      </span>
                      <span className="dr-tpl-main">
                        <span className="dr-tpl-name">{t.name}</span>
                        <span className="dr-tpl-sub">
                          {named.length} activities{named.length > 3 ? '…' : ''} · {preview}
                          {named.length > 3 ? ' …' : ''}
                        </span>
                      </span>
                      <span className="dr-tpl-actions">
                        <button type="button" className="dr-btn dr-btn-primary dr-btn-sm" onClick={() => askApplyTemplate(t)}>
                          Apply
                        </button>
                        <button
                          type="button"
                          className="dr-icon-btn"
                          onClick={() => askDeleteTemplate(t)}
                          aria-label={`Delete template ${t.name}`}
                          title="Delete template"
                        >
                          <IconTrash size={15} />
                        </button>
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="dr-modal-foot">
              <span />
              <button type="button" className="dr-btn dr-btn-ghost" onClick={() => setModal(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {modal?.kind === 'confirm' && (
        <div className="dr-overlay" onMouseDown={(e) => e.target === e.currentTarget && setModal(null)}>
          <div className="dr-modal dr-modal-sm" role="alertdialog" aria-modal="true" aria-labelledby="dr-confirm-title">
            <div className="dr-modal-head">
              <div>
                <h3 id="dr-confirm-title">{modal.title}</h3>
              </div>
              <button className="dr-icon-btn" onClick={() => setModal(null)} aria-label="Close">
                <IconClose size={16} />
              </button>
            </div>
            <p className="dr-confirm-body">{modal.body}</p>
            <div className="dr-modal-foot">
              <span />
              <div className="dr-modal-foot-right">
                <button type="button" className="dr-btn dr-btn-ghost" onClick={() => setModal(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className={`dr-btn ${modal.danger ? 'dr-btn-danger' : 'dr-btn-primary'}`}
                  onClick={() => {
                    const fn = modal.action;
                    setModal(null);
                    fn();
                  }}
                >
                  {modal.confirmLabel}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
