import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { User } from '@supabase/supabase-js';
import type { OwnerRoute } from '../../lib/ownerNav';
import type { OwnerActions, OwnerData } from '../../lib/ownerTypes';
import {
  ownerAuditLog,
  ownerLoadSettings,
  ownerListUsers,
  ownerSetAccountStatus,
  ownerSetUserRole,
  ownerUpdateSettings,
  ownerListCoachCodes,
  ownerCreateCoachCode,
  ownerRevokeCoachCode,
  ownerListAdminCodes,
  ownerCreateAdminCode,
  ownerRevokeAdminCode,
  type OwnerPlatformSettings,
  type OwnerUserRow,
} from '../../lib/ownerCloud';
import { OwnerShell } from '../../components/owner/OwnerShell';
import { Skeleton } from '../../components/coach/bits';
import { OwnerOverview } from './OwnerOverview';
import { OwnerUsers } from './OwnerUsers';
import { OwnerRoles } from './OwnerRoles';
import { OwnerCoaches } from './OwnerCoaches';
import { OwnerAdmins } from './OwnerAdmins';
import { OwnerAudit } from './OwnerAudit';
import { OwnerSettings } from './OwnerSettings';
import { IconCheck, IconSparkle } from '../../components/icons';

type Toast = { id: number; msg: string; kind: 'success' | 'warn' };

export function OwnerApp({
  user,
  route,
  navigate,
  theme,
  onToggleTheme,
  onSignOut,
  onOpenSwimmerApp,
}: {
  user: User;
  route: OwnerRoute;
  navigate: (hash: string) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onSignOut: () => void;
  onOpenSwimmerApp: () => void;
}) {
  const [data, setData] = useState<OwnerData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastSeq = useRef(0);

  const toast = useCallback((msg: string) => {
    const kind: Toast['kind'] = /could not|failed|error|denied|invalid|cannot|already/i.test(msg) ? 'warn' : 'success';
    const id = ++toastSeq.current;
    setToasts((list) => [...list.slice(-2), { id, msg, kind }]);
    window.setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 3600);
  }, []);

  const loadAll = useCallback(async (silent = false) => {
    if (!silent) setData(null);
    setError(null);
    try {
      const [users, audit, settings, coachCodes, adminCodes] = await Promise.all([
        ownerListUsers(),
        ownerAuditLog(300),
        ownerLoadSettings(),
        ownerListCoachCodes(),
        ownerListAdminCodes(),
      ]);
      setData({ users, audit, settings, coachCodes, adminCodes, loadedAt: new Date().toISOString() });
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Could not load the owner panel';
      setError(msg);
      if (silent) toast(msg);
    }
  }, [toast]);

  useEffect(() => {
    loadAll();
  }, [loadAll, reloadTick]);

  const actions: OwnerActions = useMemo(() => {
    const refresh = async () => {
      await loadAll(true);
    };
    return {
      refresh,
      toast,
      navigate,
      setRole: async (u: OwnerUserRow, role: 'athlete' | 'coach' | 'admin') => {
        try {
          await ownerSetUserRole(u.id, role);
          toast(`Role updated: ${u.full_name || u.email} → ${role}`);
          await loadAll(true);
          return null;
        } catch (e) {
          const msg = e instanceof Error ? e.message : 'Could not change role';
          toast(msg);
          return msg;
        }
      },
      setStatus: async (u: OwnerUserRow, status: 'active' | 'suspended') => {
        try {
          await ownerSetAccountStatus(u.id, status);
          toast(status === 'suspended' ? `${u.full_name || u.email} suspended` : `${u.full_name || u.email} restored`);
          await loadAll(true);
          return null;
        } catch (e) {
          const msg = e instanceof Error ? e.message : 'Could not update account status';
          toast(msg);
          return msg;
        }
      },
      saveSettings: async (input) => {
        try {
          await ownerUpdateSettings(input);
          toast('Platform settings saved');
          await loadAll(true);
          return null;
        } catch (e) {
          const msg = e instanceof Error ? e.message : 'Could not save settings';
          toast(msg);
          return msg;
        }
      },
      createCoachCode: async (label, days) => {
        try {
          const row = await ownerCreateCoachCode(label, days);
          toast('Coach access code created');
          await loadAll(true);
          return row;
        } catch (e) {
          toast(e instanceof Error ? e.message : 'Could not create coach code');
          return null;
        }
      },
      revokeCoachCode: async (id) => {
        try {
          await ownerRevokeCoachCode(id);
          toast('Coach access code cancelled');
          await loadAll(true);
        } catch (e) {
          toast(e instanceof Error ? e.message : 'Could not cancel coach code');
        }
      },
      createAdminCode: async (label, days) => {
        try {
          const row = await ownerCreateAdminCode(label, days);
          toast('Admin access code created');
          await loadAll(true);
          return row;
        } catch (e) {
          toast(e instanceof Error ? e.message : 'Could not create admin code');
          return null;
        }
      },
      revokeAdminCode: async (id) => {
        try {
          await ownerRevokeAdminCode(id);
          toast('Admin access code cancelled');
          await loadAll(true);
        } catch (e) {
          toast(e instanceof Error ? e.message : 'Could not cancel admin code');
        }
      },
    };
  }, [loadAll, toast, navigate]);

  const pendingCoaches = useMemo(
    () => (data ? data.users.filter((u) => u.role === 'coach' && u.coach_status === 'pending') : []),
    [data],
  );

  let page: ReactNode = null;
  if (!data) {
    page = error ? (
      <div className="c-empty">
        <h3>Could not load the Owner Control Panel</h3>
        <p style={{ marginBottom: 12 }}>{error}</p>
        <button className="btn btn-primary" type="button" onClick={() => setReloadTick((t) => t + 1)}>
          Try again
        </button>
      </div>
    ) : (
      <Skeleton />
    );
  } else {
    const ctx = { data, actions };
    switch (route.page) {
      case 'overview':
        page = <OwnerOverview {...ctx} pendingCoaches={pendingCoaches} />;
        break;
      case 'users':
        page = <OwnerUsers {...ctx} />;
        break;
      case 'roles':
        page = <OwnerRoles {...ctx} />;
        break;
      case 'coaches':
        page = <OwnerCoaches {...ctx} />;
        break;
      case 'admins':
        page = <OwnerAdmins {...ctx} />;
        break;
      case 'audit':
        page = <OwnerAudit {...ctx} />;
        break;
      case 'settings':
        page = <OwnerSettings {...ctx} me={user.email ?? ''} />;
        break;
      default:
        page = <OwnerOverview {...ctx} pendingCoaches={pendingCoaches} />;
    }
  }

  return (
    <>
      <OwnerShell
        route={route}
        navigate={navigate}
        email={user.email ?? ''}
        name={(user.user_metadata?.full_name as string | undefined) ?? ''}
        theme={theme}
        onToggleTheme={onToggleTheme}
        onSignOut={onSignOut}
        onOpenSwimmerApp={onOpenSwimmerApp}
      >
        {page}
      </OwnerShell>

      <div className="toast-stack" aria-live="polite" aria-atomic="false">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`} role="status">
            <span className="toast-icon" aria-hidden="true">
              {t.kind === 'warn' ? <IconSparkle size={15} /> : <IconCheck size={15} />}
            </span>
            {t.msg}
          </div>
        ))}
      </div>
    </>
  );
}

export type { OwnerPlatformSettings };
