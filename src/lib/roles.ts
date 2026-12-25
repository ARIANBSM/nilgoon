import { supabase } from './supabase';
import { t } from './i18n/store';

/* ---------------------------------------------------------------------------
   Account roles & permissions. The database is the source of truth:
   · public signup only ever creates an ATHLETE (or a pending coach request)
   · only the verified OWNER can assign athlete / coach / admin roles (RPC)
   · coach dashboard requires role = coach, coach_status = approved, active
   · suspended accounts lose database access through RLS
   --------------------------------------------------------------------------- */

export type AppRole = 'athlete' | 'coach' | 'admin' | 'owner';
export type CoachStatus = 'none' | 'pending' | 'approved' | 'rejected';
export type AccountStatus = 'active' | 'suspended';

export interface MyAccount {
  role: AppRole;
  coachStatus: CoachStatus;
  status: AccountStatus;
  /** Coach dashboard unlocked (role coach + approved + active). */
  canCoach: boolean;
  /** Read-only admin console. */
  isAdmin: boolean;
  /** Exclusive Owner control panel. */
  isOwner: boolean;
  isSuspended: boolean;
}

export const ATHLETE_ACCOUNT: MyAccount = {
  role: 'athlete',
  coachStatus: 'none',
  status: 'active',
  canCoach: false,
  isAdmin: false,
  isOwner: false,
  isSuspended: false,
};

function client() {
  if (!supabase) throw new Error(t('Supabase is not configured'));
  return supabase;
}

export async function fetchMyAccount(_userId: string): Promise<MyAccount> {
  /* security-definer RPC: returns only the caller's own role/status, and still
     works while suspended so the app can show an explicit suspended screen */
  const { data, error } = await client().rpc('my_account_state');
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return ATHLETE_ACCOUNT;
  const role = (row.role as AppRole) ?? 'athlete';
  const coachStatus = (row.coach_status as CoachStatus) ?? 'none';
  const status = (row.status as AccountStatus) ?? 'active';
  const active = status === 'active';
  return {
    role,
    coachStatus,
    status,
    canCoach: active && role === 'coach' && coachStatus === 'approved',
    isAdmin: active && role === 'admin',
    isOwner: active && role === 'owner',
    isSuspended: !active,
  };
}

export async function requestCoachRole(): Promise<void> {
  const { error } = await client().rpc('request_coach_role');
  if (error) throw error;
}

/** Redeem a single-use coach access code issued by the verified Owner. */
export async function redeemCoachAccessCode(code: string): Promise<void> {
  const { error } = await client().rpc('redeem_coach_access_code', { p_code: code });
  if (error) throw new Error(error.message);
}

/** Redeem a single-use admin access code issued by the verified Owner. */
export async function redeemAdminAccessCode(code: string): Promise<void> {
  const { error } = await client().rpc('redeem_admin_access_code', { p_code: code });
  if (error) throw new Error(error.message);
}

export interface PlatformSettings {
  allow_new_signups: boolean;
  allow_coach_requests: boolean;
  invitation_max_days: number;
}

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  allow_new_signups: true,
  allow_coach_requests: true,
  invitation_max_days: 30,
};

/** Public, non-sensitive platform switches (needed on the signup screen). */
export async function getPlatformSettings(): Promise<PlatformSettings> {
  if (!supabase) return DEFAULT_PLATFORM_SETTINGS;
  try {
    const { data, error } = await supabase.rpc('get_platform_settings');
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    if (!row) return DEFAULT_PLATFORM_SETTINGS;
    return {
      allow_new_signups: row.allow_new_signups !== false,
      allow_coach_requests: row.allow_coach_requests !== false,
      invitation_max_days: Number(row.invitation_max_days) || 30,
    };
  } catch {
    return DEFAULT_PLATFORM_SETTINGS;
  }
}

export interface AuditRow {
  id: number;
  actor_id: string | null;
  actor_email: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  previous_state: string | null;
  new_state: string | null;
  detail: Record<string, unknown>;
  created_at: string;
}

/** Own activity (used in the swimmer/coach settings page). RLS scopes rows. */
export async function listAudit(limit = 80): Promise<AuditRow[]> {
  const { data, error } = await client()
    .from('audit_log')
    .select('id, actor_id, actor_email, action, target_type, target_id, previous_state, new_state, detail, created_at')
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
