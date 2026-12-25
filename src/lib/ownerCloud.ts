import { supabase } from './supabase';
import type { AppRole, AccountStatus } from './roles';
import { t } from './i18n/store';

/* ---------------------------------------------------------------------------
   Owner Control Panel data access. Every call here is an Owner-only RPC
   (or an owner-scoped table read) enforced by the database — hiding the
   panel in the UI is not what protects it.
   --------------------------------------------------------------------------- */

function client() {
  if (!supabase) throw new Error(t('Supabase is not configured'));
  return supabase;
}

export interface OwnerUserRow {
  id: string;
  full_name: string;
  email: string;
  role: AppRole;
  coach_status: string;
  account_status: AccountStatus;
  created_at: string;
  role_updated_at: string | null;
  role_updated_by_email: string | null;
  checkin_count: number;
  last_checkin: string | null;
  session_count: number;
  coach_count: number;
  athlete_count: number;
  pending_invites: number;
  coaches: string | null;
}

type RawUserRow = {
  user_id: string;
  full_name: string | null;
  email: string | null;
  role: string | null;
  coach_status: string | null;
  account_status: string | null;
  created_at: string;
  role_updated_at: string | null;
  role_updated_by_email: string | null;
  checkin_count: number | string | null;
  last_checkin: string | null;
  session_count: number | string | null;
  coach_count: number | string | null;
  athlete_count: number | string | null;
  pending_invites: number | string | null;
  coaches: string | null;
};

export async function ownerListUsers(): Promise<OwnerUserRow[]> {
  const { data, error } = await client().rpc('owner_list_users');
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as RawUserRow[];
  return rows.map((r) => ({
    id: r.user_id,
    full_name: r.full_name ?? '',
    email: r.email ?? '',
    role: (r.role as AppRole) ?? 'athlete',
    coach_status: r.coach_status ?? 'none',
    account_status: (r.account_status as AccountStatus) ?? 'active',
    created_at: r.created_at,
    role_updated_at: r.role_updated_at,
    role_updated_by_email: r.role_updated_by_email,
    checkin_count: Number(r.checkin_count ?? 0),
    last_checkin: r.last_checkin,
    session_count: Number(r.session_count ?? 0),
    coach_count: Number(r.coach_count ?? 0),
    athlete_count: Number(r.athlete_count ?? 0),
    pending_invites: Number(r.pending_invites ?? 0),
    coaches: r.coaches,
  }));
}

export async function ownerSetUserRole(userId: string, role: 'athlete' | 'coach' | 'admin'): Promise<void> {
  const { error } = await client().rpc('owner_set_user_role', { p_user: userId, p_role: role });
  if (error) throw new Error(error.message);
}

export async function ownerSetAccountStatus(userId: string, status: AccountStatus): Promise<void> {
  const { error } = await client().rpc('owner_set_account_status', { p_user: userId, p_status: status });
  if (error) throw new Error(error.message);
}

export interface OwnerActivityConnection {
  id: string;
  status: string;
  connected_at: string;
  revoked_at: string | null;
  coach_name: string;
  coach_email: string;
  athlete_name: string;
  athlete_email: string;
}

export interface OwnerActivity {
  user: {
    id: string;
    full_name: string;
    email: string;
    role: string;
    coach_status: string;
    account_status: string;
    created_at: string;
    role_updated_at: string | null;
    suspended_at: string | null;
  };
  counts: {
    checkins: number;
    sessions: number;
    connections_active: number;
    notes_written: number;
    invitations: number;
  };
  last_checkin: string | null;
  last_session: string | null;
  connections: OwnerActivityConnection[];
  invitations: { code: string; label: string; expires_at: string; used_at: string | null; declined_at: string | null; revoked_at: string | null; used_by_name: string | null }[];
  recent_audit: {
    id: number;
    action: string;
    actor_id: string | null;
    actor_email: string | null;
    target_type: string | null;
    target_id: string | null;
    previous_state: string | null;
    new_state: string | null;
    detail: Record<string, unknown>;
    created_at: string;
  }[];
}

export async function ownerUserActivity(userId: string): Promise<OwnerActivity> {
  const { data, error } = await client().rpc('owner_user_activity', { p_user: userId });
  if (error) throw new Error(error.message);
  return data as OwnerActivity;
}

export interface OwnerPlatformSettings {
  allow_new_signups: boolean;
  allow_coach_requests: boolean;
  invitation_max_days: number;
  updated_at: string | null;
}

export async function ownerLoadSettings(): Promise<OwnerPlatformSettings> {
  const { data, error } = await client()
    .from('platform_settings')
    .select('allow_new_signups, allow_coach_requests, invitation_max_days, updated_at')
    .eq('id', true)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return {
    allow_new_signups: data?.allow_new_signups !== false,
    allow_coach_requests: data?.allow_coach_requests !== false,
    invitation_max_days: Number(data?.invitation_max_days ?? 30),
    updated_at: data?.updated_at ?? null,
  };
}

export async function ownerUpdateSettings(input: {
  allow_new_signups: boolean;
  allow_coach_requests: boolean;
  invitation_max_days: number;
}): Promise<void> {
  const { error } = await client().rpc('owner_update_platform_settings', {
    p_allow_new_signups: input.allow_new_signups,
    p_allow_coach_requests: input.allow_coach_requests,
    p_invitation_max_days: input.invitation_max_days,
  });
  if (error) throw new Error(error.message);
}

export interface OwnerAuditRow {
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

export async function ownerAuditLog(limit = 300): Promise<OwnerAuditRow[]> {
  const { data, error } = await client()
    .from('audit_log')
    .select('id, actor_id, actor_email, action, target_type, target_id, previous_state, new_state, detail, created_at')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []) as OwnerAuditRow[];
}

/* ------------------------------------------------------- admin (read-only) */

export interface AdminUserRow {
  id: string;
  full_name: string;
  email: string;
  role: AppRole;
  account_status: AccountStatus;
  created_at: string;
  checkin_count: number;
}

export async function adminListUsers(): Promise<AdminUserRow[]> {
  const { data, error } = await client().rpc('admin_list_users');
  if (error) throw new Error(error.message);
  return ((data ?? []) as {
    user_id: string;
    full_name: string | null;
    email: string | null;
    role: string | null;
    account_status: string | null;
    created_at: string;
    checkin_count: number | string | null;
  }[]).map((r) => ({
    id: r.user_id,
    full_name: r.full_name ?? '',
    email: r.email ?? '',
    role: (r.role as AppRole) ?? 'athlete',
    account_status: (r.account_status as AccountStatus) ?? 'active',
    created_at: r.created_at,
    checkin_count: Number(r.checkin_count ?? 0),
  }));
}

/* ------------------------------------------------------- coach access codes */

export interface CoachCodeRow {
  id: string;
  code: string;
  label: string;
  created_at: string;
  expires_at: string;
  used_at: string | null;
  used_by: string | null;
  used_by_email: string | null;
  revoked_at: string | null;
}

export async function ownerListCoachCodes(): Promise<CoachCodeRow[]> {
  const { data, error } = await client().rpc('owner_list_coach_codes');
  if (error) throw new Error(error.message);
  return (data ?? []) as CoachCodeRow[];
}

export async function ownerCreateCoachCode(label: string, days: number): Promise<CoachCodeRow> {
  const { data, error } = await client().rpc('owner_create_coach_code', { p_label: label, p_days: days });
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as CoachCodeRow[];
  if (!rows.length) throw new Error(t('Could not create the code'));
  return rows[0];
}

export async function ownerRevokeCoachCode(id: string): Promise<void> {
  const { error } = await client().rpc('owner_revoke_coach_code', { p_id: id });
  if (error) throw new Error(error.message);
}


/* -------------------------------------------------------- admin access codes */

export type AdminCodeRow = CoachCodeRow;

export async function ownerListAdminCodes(): Promise<AdminCodeRow[]> {
  const { data, error } = await client().rpc('owner_list_admin_codes');
  if (error) throw new Error(error.message);
  return (data ?? []) as AdminCodeRow[];
}

export async function ownerCreateAdminCode(label: string, days: number): Promise<AdminCodeRow> {
  const { data, error } = await client().rpc('owner_create_admin_code', { p_label: label, p_days: days });
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as AdminCodeRow[];
  if (!rows.length) throw new Error(t('Could not create the code'));
  return rows[0];
}

export async function ownerRevokeAdminCode(id: string): Promise<void> {
  const { error } = await client().rpc('owner_revoke_admin_code', { p_id: id });
  if (error) throw new Error(error.message);
}
