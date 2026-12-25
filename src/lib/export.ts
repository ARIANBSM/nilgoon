import type { MorningCheck, TrainingSession, NilgoonData } from './types';
import { muscleSelectionsCsv } from './muscles';
import { sessionLoad } from './utils';

function escapeCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(rows: (string | number | null | undefined)[][]): string {
  return rows.map((r) => r.map(escapeCell).join(',')).join('\r\n');
}

export function checksCsv(checks: MorningCheck[]): string {
  const header = [
    'date',
    'sleep_time',
    'wake_time',
    'sleep_duration_min',
    'sleep_quality_1_5',
    'sleep_disturbance_1_5',
    'resting_hr_bpm',
    'hrv_rmssd_ms',
    'fatigue_1_10',
    'stress_1_10',
    'soreness_1_10',
    'mood_1_10',
    'motivation_1_10',
    'wellness_1_10',
    'notes',
  ];
  const rows = [...checks]
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .map((c) => [
      c.date,
      c.sleepTime,
      c.wakeTime,
      c.sleepDurationMin,
      c.sleepQuality,
      c.sleepDisturbance,
      c.rhr,
      c.hrv,
      c.fatigue,
      c.stress,
      c.soreness,
      c.mood,
      c.motivation,
      c.wellness,
      c.notes ?? '',
    ]);
  return toCsv([header, ...rows]);
}

export function sessionsCsv(sessions: TrainingSession[]): string {
  const header = [
    'date',
    'type',
    'workout_category',
    'duration_min',
    'rpe_1_10',
    'session_load_au',
    'distance_m',
    'body_regions',
    'muscle_groups',
    'muscle_selections',
    'training_focus',
    'secondary_focus',
    'exercise_count',
    'working_sets',
    'exercise_details',
    'notes',
  ];
  const rows = [...sessions]
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .map((s) => [
      s.date,
      s.type,
      s.type === 'Pool' ? (s.workoutCategory ?? '') : '',
      s.durationMin,
      s.rpe,
      sessionLoad(s),
      s.distanceM,
      s.type === 'Gym' ? (s.bodyRegions ?? []).join('|') : '',
      s.type === 'Gym' ? (s.muscleGroups ?? []).join('|') : '',
      s.type === 'Gym' ? muscleSelectionsCsv(s.muscleSelections) : '',
      s.type === 'Gym' ? (s.trainingFocus ?? '') : '',
      s.type === 'Gym' ? (s.secondaryFocus ?? '') : '',
      s.type === 'Gym' ? (s.exerciseCount ?? '') : '',
      s.type === 'Gym' ? (s.workingSets ?? '') : '',
      s.type === 'Gym'
        ? (s.exerciseDetails ?? [])
            .map((e) => `${e.name}:${e.sets ?? ''}x${e.reps ?? ''}${e.weightKg !== null && e.weightKg !== undefined ? `@${e.weightKg}kg` : ''}`)
            .join(' | ')
        : '',
      s.notes ?? '',
    ]);
  return toCsv([header, ...rows]);
}

export function fullBackupJson(data: NilgoonData): string {
  return JSON.stringify({ app: 'NILGOON', exportedAt: new Date().toISOString(), ...data }, null, 2);
}

export function download(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function stamp() {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}
