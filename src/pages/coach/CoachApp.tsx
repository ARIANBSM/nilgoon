import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { User } from '@supabase/supabase-js';
import type { CoachRoute } from '../../lib/coachNav';
import type { MyAccount } from '../../lib/roles';
import type { CoachActions, CoachDataset } from '../../lib/coachTypes';
import type { AlertConfig, AthleteSummary, CoachAlert } from '../../lib/coachInsights';
import { buildAthleteSummary, normalizeAlertConfig, profileFromRoster } from '../../lib/coachInsights';
import {
  createGroup,
  createInvitation as apiCreateInvitation,
  createNote,
  deleteGroup as apiDeleteGroup,
  deleteNote as apiDeleteNote,
  loadAlertReviews,
  loadAthleteChecks,
  loadAthleteSessions,
  loadCoachAlertConfig,
  loadConnections,
  loadGroups,
  loadInvitations,
  loadNotes,
  loadRosterProfiles,
  markAlertReviewed,
  renameGroup as apiRenameGroup,
  revokeConnection as apiRevokeConnection,
  revokeInvitation as apiRevokeInvitation,
  saveCoachAlertConfig,
  setAthleteGroup,
  updateNote,
  type ConnectionRow,
  type NoteRow,
  type RosterProfileRow,
} from '../../lib/coachCloud';
import { todayISO } from '../../lib/utils';
import { CoachShell } from '../../components/coach/CoachShell';
import { Skeleton } from '../../components/coach/bits';
import { Overview } from './Overview';
import { Swimmers } from './Swimmers';
import { SwimmerDetail } from './SwimmerDetail';
import { Attention } from './Attention';
import { Analytics } from './Analytics';
import { Groups } from './Groups';
import { Invitations } from './Invitations';
import { Notes } from './Notes';
import { Settings } from './Settings';
import { Admin } from './Admin';
import { IconCheck, IconSparkle } from '../../components/icons';

type Toast = { id: number; msg: string; kind: 'success' | 'warn' };

export function CoachApp({
  user,
  account,
  route,
  navigate,
  theme,
  onToggleTheme,
  onSignOut,
  onOpenSwimmerApp,
}: {
  user: User;
  account: MyAccount;
  route: CoachRoute;
  navigate: (hash: string) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onSignOut: () => void;
  onOpenSwimmerApp: () => void;
}) {
  const userId = user.id;
  const [dataset, setDataset] = useState<CoachDataset | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastSeq = useRef(0);
  const today = todayISO();

  const toast = useCallback((msg: string) => {
    const kind: Toast['kind'] = /could not|failed|error|cannot|denied|expired|invalid/i.test(msg) ? 'warn' : 'success';
    const id = ++toastSeq.current;
    setToasts((list) => [...list.slice(-2), { id, msg, kind }]);
    window.setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 3400);
  }, []);

  const loadAll = useCallback(async (silent = false) => {
    if (!silent) setDataset(null);
    setError(null);
    try {
      const connections = await loadConnections(userId);
      const activeIds = [...new Set(connections.filter((c) => c.status === 'active').map((c) => c.athlete_id))];
      const [rosterRows, checks, sessions, groups, invitations, notes, reviews, rawConfig] = await Promise.all([
        loadRosterProfiles(activeIds),
        loadAthleteChecks(activeIds),
        loadAthleteSessions(activeIds),
        loadGroups(userId),
        loadInvitations(userId),
        loadNotes(userId),
        loadAlertReviews(userId),
        loadCoachAlertConfig(userId),
      ]);
      const roster: Record<string, RosterProfileRow> = {};
      for (const r of rosterRows) roster[r.id] = r;
      setDataset({
        connections,
        roster,
        checks,
        sessions,
        groups,
        invitations,
        notes,
        reviews,
        alertConfig: normalizeAlertConfig(rawConfig),
        loadedAt: new Date().toISOString(),
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Could not load your swimmers';
      setError(msg);
      if (silent) toast(msg);
    }
  }, [userId, toast]);

  useEffect(() => {
    loadAll();
  }, [loadAll, reloadTick]);

  const summaries: AthleteSummary[] = useMemo(() => {
    if (!dataset) return [];
    const { connections, roster, checks, sessions, groups, alertConfig } = dataset;
    const list = connections
      .filter((c) => c.status === 'active')
      .map((c) => {
        const r = roster[c.athlete_id] ?? null;
        const name = (r?.full_name ?? '').trim() || 'Swimmer';
        const g = groups.find((x) => x.id === c.group_id);
        return buildAthleteSummary(
          {
            id: c.athlete_id,
            name,
            connectionId: c.id,
            connectedAt: c.connected_at,
            groupId: c.group_id,
            groupName: g?.name ?? 'No group',
            roster: r,
            profile: profileFromRoster(r ?? {}),
            checks: checks[c.athlete_id] ?? [],
            sessions: sessions[c.athlete_id] ?? [],
          },
          today,
          alertConfig,
        );
      });
    return list.sort((a, b) => a.name.localeCompare(b.name));
  }, [dataset, today]);

  const patchDataset = useCallback((patch: (d: CoachDataset) => CoachDataset) => {
    setDataset((d) => (d ? patch(d) : d));
  }, []);

  const actions: CoachActions = useMemo(() => {
    const toCtx = (e: unknown, fallback: string) => {
      toast(e instanceof Error ? e.message : fallback);
    };
    return {
      summaries,
      refresh: async () => {
        await loadAll(true);
        toast('Refreshed');
      },
      toast,
      navigate,
      addGroup: async (name) => {
        try {
          const g = await createGroup(userId, name);
          patchDataset((d) => ({ ...d, groups: [...d.groups, g] }));
          toast(`Group “${g.name}” created`);
        } catch (e) {
          toCtx(e, 'Could not create group');
        }
      },
      renameGroup: async (id, name) => {
        try {
          await apiRenameGroup(id, name);
          patchDataset((d) => ({ ...d, groups: d.groups.map((g) => (g.id === id ? { ...g, name: name.trim() } : g)) }));
          toast('Group renamed');
        } catch (e) {
          toCtx(e, 'Could not rename group');
        }
      },
      deleteGroup: async (id) => {
        try {
          await apiDeleteGroup(id);
          patchDataset((d) => ({
            ...d,
            groups: d.groups.filter((g) => g.id !== id),
            connections: d.connections.map((c) => (c.group_id === id ? { ...c, group_id: null } : c)),
          }));
          toast('Group deleted — swimmers stay connected');
        } catch (e) {
          toCtx(e, 'Could not delete group');
        }
      },
      assignGroup: async (connectionId, groupId) => {
        try {
          await setAthleteGroup(connectionId, groupId);
          patchDataset((d) => ({
            ...d,
            connections: d.connections.map((c: ConnectionRow) =>
              c.id === connectionId ? { ...c, group_id: groupId } : c,
            ),
          }));
          toast(groupId ? 'Swimmer assigned to group' : 'Swimmer removed from group');
        } catch (e) {
          toCtx(e, 'Could not update group');
        }
      },
      revokeConnection: async (connectionId) => {
        try {
          await apiRevokeConnection(connectionId);
          patchDataset((d) => ({
            ...d,
            connections: d.connections.map((c) =>
              c.id === connectionId ? { ...c, status: 'revoked', revoked_at: new Date().toISOString() } : c,
            ),
          }));
          toast('Access revoked — swimmer removed from your dashboard');
          navigate('/coach/swimmers');
        } catch (e) {
          toCtx(e, 'Could not revoke access');
        }
      },
      createInvitation: async (label, days) => {
        try {
          const expiresAt = new Date(Date.now() + days * 86400000).toISOString();
          const inv = await apiCreateInvitation(userId, label, expiresAt);
          patchDataset((d) => ({ ...d, invitations: [inv, ...d.invitations] }));
          toast('Invitation code generated');
          return inv;
        } catch (e) {
          toCtx(e, 'Could not create invitation');
          return null;
        }
      },
      revokeInvitation: async (id) => {
        try {
          await apiRevokeInvitation(id);
          const now = new Date().toISOString();
          patchDataset((d) => ({
            ...d,
            invitations: d.invitations.map((i) => (i.id === id ? { ...i, revoked_at: now } : i)),
          }));
          toast('Invitation cancelled');
        } catch (e) {
          toCtx(e, 'Could not cancel invitation');
        }
      },
      saveNote: async ({ id, athleteId, title, body }) => {
        try {
          if (id) {
            const updated = await updateNote(id, title, body);
            patchDataset((d) => ({ ...d, notes: d.notes.map((n) => (n.id === id ? updated : n)) }));
            toast('Note updated');
          } else {
            const created = await createNote(userId, athleteId, title, body);
            patchDataset((d) => ({ ...d, notes: [created, ...d.notes] }));
            toast('Note saved');
          }
          return true;
        } catch (e) {
          toCtx(e, 'Could not save note');
          return false;
        }
      },
      deleteNote: async (id) => {
        try {
          await apiDeleteNote(id);
          patchDataset((d) => ({ ...d, notes: d.notes.filter((n: NoteRow) => n.id !== id) }));
          toast('Note deleted');
        } catch (e) {
          toCtx(e, 'Could not delete note');
        }
      },
      markReviewed: async (a: CoachAlert) => {
        try {
          const summary = `${a.title} — ${a.previousLabel}: ${a.previousValue}; ${a.latestLabel}: ${a.latestValue}`;
          const row = await markAlertReviewed(userId, a.athleteId, a.key, a.rule, summary, `${a.detectedOn}T00:00:00.000Z`);
          patchDataset((d) => {
            const exists = d.reviews.some((r) => r.alert_key === row.alert_key);
            return { ...d, reviews: exists ? d.reviews.map((r) => (r.alert_key === row.alert_key ? row : r)) : [row, ...d.reviews] };
          });
          toast('Alert marked as reviewed');
        } catch (e) {
          toCtx(e, 'Could not save review');
        }
      },
      saveConfig: async (config: AlertConfig) => {
        try {
          await saveCoachAlertConfig(userId, config);
          patchDataset((d) => ({ ...d, alertConfig: config }));
          toast('Alert thresholds saved');
        } catch (e) {
          toCtx(e, 'Could not save thresholds');
        }
      },
    };
  }, [summaries, loadAll, toast, navigate, patchDataset, userId]);

  const displayName = (user.user_metadata?.full_name as string | undefined) ?? '';
  const attentionCount = summaries.filter(
    (s) => s.health === 'attention' || s.alerts.some((a) => a.severity === 'attention'),
  ).length;

  let page: ReactNode = null;
  if (!dataset) {
    page = error ? (
      <div className="c-empty">
        <h3>Could not load your coach dashboard</h3>
        <p style={{ marginBottom: 12 }}>{error}</p>
        <button className="btn btn-primary" type="button" onClick={() => setReloadTick((t) => t + 1)}>
          Try again
        </button>
      </div>
    ) : (
      <Skeleton />
    );
  } else {
    const ctx = { summaries, data: dataset, actions };
    switch (route.page) {
      case 'overview':
        page = <Overview {...ctx} />;
        break;
      case 'swimmers':
        page = <Swimmers {...ctx} />;
        break;
      case 'athlete':
        page = <SwimmerDetail {...ctx} athleteId={route.athleteId ?? ''} />;
        break;
      case 'attention':
        page = <Attention {...ctx} />;
        break;
      case 'analytics':
        page = <Analytics {...ctx} />;
        break;
      case 'groups':
        page = <Groups {...ctx} />;
        break;
      case 'invitations':
        page = <Invitations data={dataset} actions={actions} />;
        break;
      case 'notes':
        page = <Notes {...ctx} />;
        break;
      case 'settings':
        page = (
          <Settings
            data={dataset}
            actions={actions}
            account={account}
            email={user.email ?? ''}
            name={displayName}
            theme={theme}
            onToggleTheme={onToggleTheme}
            onOpenSwimmerApp={onOpenSwimmerApp}
            onSignOut={onSignOut}
          />
        );
        break;
      case 'admin':
        page = account.isAdmin ? (
          <Admin actions={actions} />
        ) : (
          <div className="c-empty">
            <h3>Administrator access required</h3>
          </div>
        );
        break;
      default:
        page = <Overview {...ctx} />;
    }
  }

  return (
    <>
      <CoachShell
        route={route}
        navigate={navigate}
        email={user.email ?? ''}
        name={displayName}
        roleLabel={account.isAdmin ? 'Administrator' : 'Approved coach'}
        isAdmin={account.isAdmin}
        attentionCount={attentionCount}
        theme={theme}
        onToggleTheme={onToggleTheme}
        onSignOut={onSignOut}
        onOpenSwimmerApp={onOpenSwimmerApp}
      >
        {page}
      </CoachShell>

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
