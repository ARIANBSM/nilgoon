import { supabase } from './supabase';

/* ---------------------------------------------------------------------------
   Account roles. The database is the source of truth:
   · public signup may only REQUEST a coach account (coach_status='pending')
   · only an admin can approve a coach (RPC admin_set_coach_status)
   · a coach can see swimmers only with an active, swimmer-approved connection
   --------------------------------------------------------------------------- */

export type AppRole = 'athlete' | 'coach' | 'admin';
export type CoachStatus = 'none' | 'pending' | 'approved' | 'rejected';

export interface MyAccount {
  role: AppRole;
  coachStatus: CoachStatus;
  /** True when the coach dashboard is unlocked (approved coach or admin). */
  canCoach: boolean;
  isAdmin: boolean;
}

export const ATHLETE_ACCOUNT: MyAccount = {
  role: 'athlete',
  coachStatus: 'none',
  canCoach: false,
  isAdmin: false,
};

function client() {
  if (!supabase) throw new Error('Supabase is not configured');
  return supabase;
}

export async function fetchMyAccount(userId: string): Promise<MyAccount> {
  const { data, error } = await client()
    .from('user_roles')
    .select('role, coach_status')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return ATHLETE_ACCOUNT;
  const role = (data.role as AppRole) ?? 'athlete';
  const coachStatus = (data.coach_status as CoachStatus) ?? 'none';
  const canCoach = role === 'admin' || (role === 'coach' && coachStatus === 'approved');
  return { role, coachStatus, canCoach, isAdmin: role === 'admin' };
}

export async function requestCoachRole(): Promise<void> {
  const { error } = await client().rpc('request_coach_role');
  if (error) throw error;
}

export interface AccountRow {
  id: string;
  full_name: string;
  email: string | null;
  role: AppRole;
  coach_status: CoachStatus;
  created_at: string | null;
  requested_at: string | null;
}

/** Admin-only: every account with its role. RLS returns all rows to admins. */
export async function listAccounts(): Promise<AccountRow[]> {
  const c = client();
  const [rolesRes, profilesRes] = await Promise.all([
    c.from('user_roles').select('user_id, role, coach_status, requested_at'),
    c.from('profiles').select('id, full_name, email, created_at'),
  ]);
  if (rolesRes.error) throw rolesRes.error;
  if (profilesRes.error) throw profilesRes.error;
  const roles = new Map<string, { role: AppRole; coach_status: CoachStatus; requested_at: string | null }>();
  for (const r of (rolesRes.data ?? []) as { user_id: string; role: AppRole; coach_status: CoachStatus; requested_at: string | null }[]) {
    roles.set(r.user_id, r);
  }
  return ((profilesRes.data ?? []) as { id: string; full_name: string | null; email: string | null; created_at: string }[]).map(
    (p) => {
      const r = roles.get(p.id);
      return {
        id: p.id,
        full_name: p.full_name ?? '',
        email: p.email,
        role: r?.role ?? 'athlete',
        coach_status: r?.coach_status ?? 'none',
        created_at: p.created_at,
        requested_at: r?.requested_at ?? null,
      };
    },
  );
}

export async function adminSetCoachStatus(userId: string, status: 'approved' | 'rejected' | 'pending'): Promise<void> {
  const { error } = await client().rpc('admin_set_coach_status', { p_user: userId, p_status: status });
  if (error) throw error;
}

export async function adminSetRole(userId: string, role: AppRole): Promise<void> {
  const { error } = await client().rpc('admin_set_role', { p_user: userId, p_role: role });
  if (error) throw error;
}

export interface AuditRow {
  id: number;
  actor_id: string | null;
  actor_email: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  detail: Record<string, unknown>;
  created_at: string;
}

export async function listAudit(limit = 80): Promise<AuditRow[]> {
  const { data, error } = await client()
    .from('audit_log')
    .select('id, actor_id, actor_email, action, target_type, target_id, detail, created_at')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as AuditRow[];
}

export async function writeAudit(
  action: string,
  targetType?: string,
  targetId?: string,
  detail: Record<string, unknown> = {},
): Promise<void> {
  const { error } = await client().rpc('log_audit', {
    p_action: action,
    p_target_type: targetType ?? null,
    p_target_id: targetId ?? null,
    p_detail: detail,
  });
  if (error) throw error;
}
