import { supabase } from './supabase';
import type { ISODate } from './types';
import { t } from './i18n/store';
import {
  cleanName,
  sanitizeActivities,
  templateActivitiesFrom,
  type RoutineActivity,
  type RoutineTemplate,
  type TimeFormat,
} from './routine';

/* ---------------------------------------------------------------------------
   Daily Routine cloud persistence.

   Every query scopes by the signed-in user_id AND the database enforces RLS
   (auth.uid() = user_id) on routine_days / routine_templates / routine_prefs,
   so one account can never read or write another account's routine.
   --------------------------------------------------------------------------- */

function db() {
  if (!supabase) throw new Error(t('Supabase is not configured'));
  return supabase;
}

interface RoutineDayRow {
  date: string;
  activities: unknown;
  updated_at?: string;
}

interface RoutineTemplateRow {
  id: string;
  name: string;
  activities: unknown;
  updated_at: string;
}

/** Returns null when the date has no saved routine yet. */
export async function loadRoutineDay(userId: string, date: ISODate): Promise<RoutineActivity[] | null> {
  const { data, error } = await db()
    .from('routine_days')
    .select('date, activities, updated_at')
    .eq('user_id', userId)
    .eq('date', date)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  return sanitizeActivities((data as RoutineDayRow).activities);
}

export async function saveRoutineDay(userId: string, date: ISODate, activities: RoutineActivity[]): Promise<void> {
  const { error } = await db().from('routine_days').upsert(
    {
      user_id: userId,
      date,
      activities,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id,date' },
  );
  if (error) throw new Error(error.message);
}

export async function loadRoutineRange(userId: string, dates: ISODate[]): Promise<Record<string, RoutineActivity[]>> {
  if (dates.length === 0) return {};
  const { data, error } = await db()
    .from('routine_days')
    .select('date, activities')
    .eq('user_id', userId)
    .in('date', dates);
  if (error) throw new Error(error.message);
  const out: Record<string, RoutineActivity[]> = {};
  for (const row of (data ?? []) as RoutineDayRow[]) {
    out[(row.date ?? '').slice(0, 10)] = sanitizeActivities(row.activities);
  }
  return out;
}

export async function listRoutineTemplates(userId: string): Promise<RoutineTemplate[]> {
  const { data, error } = await db()
    .from('routine_templates')
    .select('id, name, activities, updated_at')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false });
  if (error) throw new Error(error.message);
  return ((data ?? []) as RoutineTemplateRow[]).map((r) => ({
    id: r.id,
    name: r.name,
    activities: sanitizeActivities(r.activities),
    updatedAt: r.updated_at,
  }));
}

export async function saveRoutineTemplate(
  userId: string,
  name: string,
  activities: RoutineActivity[],
): Promise<RoutineTemplate> {
  const clean = cleanName(name).slice(0, 60);
  if (!clean) throw new Error(t('Give the template a name.'));
  const tpl = templateActivitiesFrom(activities);
  if (tpl.length === 0) throw new Error(t('Name at least one activity before saving a template.'));
  const { data, error } = await db()
    .from('routine_templates')
    .upsert(
      {
        user_id: userId,
        name: clean,
        activities: tpl,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,name' },
    )
    .select('id, name, activities, updated_at')
    .single();
  if (error) throw new Error(error.message);
  const r = data as RoutineTemplateRow;
  return { id: r.id, name: r.name, activities: sanitizeActivities(r.activities), updatedAt: r.updated_at };
}

export async function deleteRoutineTemplate(userId: string, id: string): Promise<void> {
  const { error } = await db().from('routine_templates').delete().eq('user_id', userId).eq('id', id);
  if (error) throw new Error(error.message);
}

export async function loadRoutineTimeFormat(userId: string): Promise<TimeFormat> {
  const { data, error } = await db()
    .from('routine_prefs')
    .select('time_format')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) return '12h';
  const f = (data as { time_format?: string } | null)?.time_format;
  return f === '24h' ? '24h' : '12h';
}

export async function saveRoutineTimeFormat(userId: string, fmt: TimeFormat): Promise<void> {
  const { error } = await db().from('routine_prefs').upsert(
    {
      user_id: userId,
      time_format: fmt,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  );
  if (error) throw new Error(error.message);
}
