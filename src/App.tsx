import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { loadData, upsertCheck, deleteCheck, upsertSession, deleteSession, type CheckDraft } from './lib/storage';
import type { NilgoonData, MorningCheck, TrainingSession } from './lib/types';
import { todayISO, fmtLong, isCheckLocked } from './lib/utils';
import { buildDailyReport } from './lib/scoring';
import { routeFromHash, TITLES, navFor } from './lib/nav';
import type { Route } from './lib/nav';
import { useViewport } from './lib/viewport';
import { supabase, isSupabaseConfigured } from './lib/supabase';
import {
  loadCloudData,
  saveProfileRow,
  saveSettingsRow,
  saveCheckRow,
  deleteCheckRow,
  saveSessionRow,
  deleteSessionRow,
  importLocalData,
  restoreMissingRows,
  deleteOwnAccount,
  wipeUserRecords,
} from './lib/cloud';
import { MorningCheckModal } from './components/MorningCheckModal';
import { MobileShell } from './components/MobileShell';
import { TabletShell } from './components/TabletShell';
import { CommandPalette } from './components/CommandPalette';
import { PanelDrawer } from './components/PanelDrawer';
import { AuthScreen, ResetPasswordScreen, SetupRequired } from './components/AuthScreen';
import { Dashboard } from './pages/Dashboard';
import { CoachConnect } from './pages/CoachConnect';
import { DailyRoutine } from './pages/DailyRoutine';
import { CoachCodeForm } from './components/CoachCodeForm';
import { parseCoachHash } from './lib/coachNav';
import { parseOwnerHash, ownerHash } from './lib/ownerNav';
import { fetchMyAccount, ATHLETE_ACCOUNT, type MyAccount } from './lib/roles';
import { IconPlus, IconSun, IconMoon, IconSearch, IconCheck, IconSparkle, IconArrowUp, IconMenu } from './components/icons';
import teamMark from './assets/nilgoon-mark.png';

const Performance = lazy(() => import('./pages/Performance').then((m) => ({ default: m.Performance })));
const Training = lazy(() => import('./pages/Training').then((m) => ({ default: m.Training })));
const History = lazy(() => import('./pages/History').then((m) => ({ default: m.History })));
const ProfilePage = lazy(() => import('./pages/Profile').then((m) => ({ default: m.ProfilePage })));
const Methodology = lazy(() => import('./pages/Methodology').then((m) => ({ default: m.Methodology })));
const CoachApp = lazy(() => import('./pages/coach/CoachApp').then((m) => ({ default: m.CoachApp })));
const OwnerApp = lazy(() => import('./pages/owner/OwnerApp').then((m) => ({ default: m.OwnerApp })));
const AdminConsole = lazy(() => import('./pages/AdminConsole').then((m) => ({ default: m.AdminConsole })));

type Toast = { id: number; msg: string; kind: 'success' | 'warn' };

/* ===========================================================================
   Root: authentication gate. Nothing inside the dashboard renders until a
   verified Supabase session exists, and every query is scoped to that user.
   =========================================================================== */
export default function App() {
  const configured = isSupabaseConfigured;
  const [session, setSession] = useState<Session | null>(null);
  const [checked, setChecked] = useState(!configured);
  const [recovery, setRecovery] = useState(false);
  const [cloudData, setCloudData] = useState<NilgoonData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [accountState, setAccountState] = useState<{ uid: string; account: MyAccount } | null>(null);
  const [swimmerWhilePending, setSwimmerWhilePending] = useState(false);

  /* remove the instant-paint boot splash on every entry path (auth, setup, app) */
  useEffect(() => {
    const boot = document.getElementById('boot');
    if (!boot) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const t = window.setTimeout(
      () => {
        boot.classList.add('boot-out');
        window.setTimeout(() => boot.remove(), 500);
      },
      reduced ? 120 : 520,
    );
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!configured || !supabase) return;
    let alive = true;
    supabase.auth.getSession().then(({ data }) => {      if (!alive) return;
      setSession(data.session);
      setChecked(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'PASSWORD_RECOVERY') setRecovery(true);
      if (event === 'SIGNED_OUT') {
        setCloudData(null);
        setRecovery(false);
        setLoadError(null);
        setAccountState(null);
        setSwimmerWhilePending(false);
      }
      setSession(s);
    });
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, [configured]);

  const userId = session?.user?.id;
  const userEmail = session?.user?.email ?? '';
  const confirmed = Boolean(session?.user?.email_confirmed_at);

  useEffect(() => {
    if (!configured || !userId || recovery || !confirmed) return;
    let alive = true;
    setLoadError(null);
    loadCloudData(userId, userEmail)
      .then((d) => {
        if (alive) setCloudData(d);
      })
      .catch((err) => {
        if (alive) setLoadError(err instanceof Error ? err.message : 'Could not load your data');
      });
    return () => {
      alive = false;
    };
  }, [configured, userId, userEmail, recovery, confirmed, reloadTick]);

  /* Account is tied to the current user id so a previous account's role can
     never leak into the next session during the brief load window. */
  useEffect(() => {
    if (!configured || !userId || recovery || !confirmed) return;
    let alive = true;
    fetchMyAccount(userId)
      .then((a) => {
        if (alive) setAccountState({ uid: userId, account: a });
      })
      .catch(() => {
        if (alive) setAccountState({ uid: userId, account: ATHLETE_ACCOUNT });
      });
    return () => {
      alive = false;
    };
  }, [configured, userId, recovery, confirmed, reloadTick]);

  const account = accountState && accountState.uid === userId ? accountState.account : null;

  const signOut = useCallback(async () => {
    window.location.hash = '';
    if (supabase) await supabase.auth.signOut();
  }, []);

  if (!configured) return <SetupRequired />;
  if (!checked) return <AuthLoading label="Checking your session…" />;
  if (recovery) return <ResetPasswordScreen onDone={() => setRecovery(false)} />;
  if (!session) return <AuthScreen />;

  if (!confirmed) return <VerifyEmailGate email={userEmail} onSignOut={signOut} />;

  if (!cloudData) {
    if (loadError)
      return (
        <AuthLoading
          label="Could not load your data"
          detail={loadError}
          action={
            <button className="btn btn-primary" onClick={() => setReloadTick((t) => t + 1)}>
              Try again
            </button>
          }
        />
      );
    return <AuthLoading label="Loading your dashboard…" />;
  }

  if (!account) return <AuthLoading label="Loading your account…" />;

  const coachCodeFromUrl = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('coachcode') ?? '';

  if (account.isSuspended) {
    return (
      <RoleGate
        badge="Account suspended"
        title="This account has been suspended"
        body="Access to every NILGOON area is blocked while the account is suspended. Your data has not been deleted. Contact the NILGOON Owner if you believe this is a mistake."
        actions={
          <button className="btn btn-primary" onClick={signOut}>
            Log out
          </button>
        }
      />
    );
  }

  if (account.role === 'coach' && account.coachStatus === 'pending' && !swimmerWhilePending) {
    return (
      <RoleGate
        badge="⏳ Awaiting approval"
        title="Your coach account is being reviewed"
        body={`Coach access is only granted by the NILGOON Owner. ${userEmail} currently has normal swimmer access only — no coach dashboard and no athlete data is visible to it.`}
        actions={
          <>
            <div style={{ width: '100%', marginBottom: 6 }}>
              <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 8 }}>
                Have a coach access code from the Owner?
              </div>
              <CoachCodeForm
                align="center"
                initialCode={coachCodeFromUrl}
                onRedeemed={() => {
                  setSwimmerWhilePending(false);
                  setReloadTick((t) => t + 1);
                }}
                note="Coach access codes are single-use. Your account becomes an approved Coach the moment the code is accepted."
              />
            </div>
            <button className="btn btn-primary" onClick={() => setReloadTick((t) => t + 1)}>
              Check approval status
            </button>
            <button className="btn btn-ghost" onClick={() => setSwimmerWhilePending(true)}>
              Continue as a swimmer
            </button>
            <button className="btn btn-ghost" onClick={signOut}>
              Log out
            </button>
          </>
        }
      />
    );
  }

  if (account.role === 'coach' && account.coachStatus === 'rejected' && !swimmerWhilePending) {
    return (
      <RoleGate
        badge="Coach access not approved"
        title="Your coach request was not approved"
        body="You can keep using NILGOON as a swimmer. Coach roles are assigned exclusively by the website Owner — if you believe this is a mistake, contact the Owner."
        actions={
          <>
            <button className="btn btn-primary" onClick={() => setSwimmerWhilePending(true)}>
              Continue as a swimmer
            </button>
            <button className="btn btn-ghost" onClick={signOut}>
              Log out
            </button>
          </>
        }
      />
    );
  }

  return (
    <AuthedApp
      key={session.user.id}
      user={session.user}
      account={account}
      initialData={cloudData}
      onAccountRefresh={() => setReloadTick((t) => t + 1)}
      onSignOut={signOut}
      onChangePassword={async (pw: string) => {
        if (!supabase) throw new Error('Not configured');
        const { error } = await supabase.auth.updateUser({ password: pw });
        if (error) throw error;
      }}
      onDeleteAccount={async () => {
        await deleteOwnAccount();
        if (supabase) await supabase.auth.signOut();
      }}
    />
  );
}

/* ---------- small auth helper screens ---------- */

function RoleGate({
  badge,
  title,
  body,
  actions,
}: {
  badge: string;
  title: string;
  body: string;
  actions: React.ReactNode;
}) {
  return (
    <div className="role-gate">
      <main className="role-gate-card">
        <div className="auth-mark" style={{ margin: '0 auto 10px' }}>
          <img src={teamMark} alt="" />
        </div>
        <div className="auth-badge">{badge}</div>
        <h2>{title}</h2>
        <p>{body}</p>
        <div className="actions">{actions}</div>
      </main>
    </div>
  );
}

function AuthLoading({
  label,
  detail,
  action,
}: {
  label: string;
  detail?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="auth-page">
      <div className="auth-glow" aria-hidden="true" />
      <main className="auth-loading" role="status">
        <div className="auth-mark auth-mark-lg">
          <img src={teamMark} alt="" />
        </div>
        <div className="auth-brand-name">NILGOON</div>
        <div className="auth-spinner" aria-hidden="true" />
        <p className="auth-loading-label">{label}</p>
        {detail && <p className="auth-loading-detail">{detail}</p>}
        {action}
      </main>
    </div>
  );
}

function VerifyEmailGate({ email, onSignOut }: { email: string; onSignOut: () => void }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const resend = async () => {
    if (!supabase) return;
    setBusy(true);
    setNote(null);
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email,
        options: { emailRedirectTo: `${window.location.origin}${window.location.pathname}` },
      });
      if (error) throw error;
      setNote('Confirmation email sent again.');
    } catch {
      setNote('Could not resend right now — try again shortly.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="auth-page">
      <div className="auth-glow" aria-hidden="true" />
      <main className="auth-single">
        <section className="auth-card">
          <div className="auth-view">
            <div className="auth-badge">✉️ Verify your email</div>
            <h2>Confirm your email to continue</h2>
            <p className="auth-sub">
              We sent a confirmation link to <strong>{email}</strong>. Click it, then reload this page.
            </p>
            {note && <div className="auth-banner ok">{note}</div>}
            <button className="btn btn-primary auth-submit" onClick={resend} disabled={busy}>
              {busy ? 'Sending…' : 'Resend confirmation email'}
            </button>
            <button className="btn btn-ghost auth-submit" onClick={onSignOut}>
              Sign out
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}

/* ===========================================================================
   The signed-in application (same UI and scoring as before, now cloud-backed)
   =========================================================================== */
function AuthedApp({
  user,
  account,
  initialData,
  onAccountRefresh,
  onSignOut,
  onChangePassword,
  onDeleteAccount,
}: {
  user: User;
  account: MyAccount;
  initialData: NilgoonData;
  onAccountRefresh: () => void;
  onSignOut: () => void;
  onChangePassword: (pw: string) => Promise<void>;
  onDeleteAccount: () => Promise<void>;
}) {
  const [data, setData] = useState<NilgoonData>(initialData);
  const defaultHash = account.isOwner ? '/owner/overview' : account.canCoach ? '/coach/overview' : '/dashboard';
  const [hash, setHash] = useState(() => window.location.hash || `#${defaultHash}`);
  const navigate = useCallback((h: string) => {
    const next = h.startsWith('/') ? h : `/${h}`;
    if (window.location.hash === `#${next}`) setHash(`#${next}`);
    else window.location.hash = `#${next}`;
  }, []);
  const coachRoute = parseCoachHash(hash);
  const ownerRoute = parseOwnerHash(hash);
  const navItems = useMemo(() => navFor(account.isAdmin), [account.isAdmin]);
  const route: Route = routeFromHash(hash) ?? 'dashboard';
  const inviteParam = useMemo(() => {
    const q = hash.split('?')[1] ?? '';
    return new URLSearchParams(q).get('invite') ?? undefined;
  }, [hash]);
  const coachCodeParam = useMemo(() => {
    const q = hash.split('?')[1] ?? '';
    return new URLSearchParams(q).get('coachcode') ?? undefined;
  }, [hash]);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalDate, setModalDate] = useState(todayISO());
  const [existing, setExisting] = useState<MorningCheck | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [panelsOpen, setPanelsOpen] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [showTop, setShowTop] = useState(false);
  const [migration, setMigration] = useState<NilgoonData | null>(null);
  const [migrating, setMigrating] = useState(false);
  const toastSeq = useRef(0);
  const viewport = useViewport();
  const profileTimer = useRef<number | null>(null);
  const settingsTimer = useRef<number | null>(null);

  useEffect(() => {
    setData(initialData);
  }, [initialData]);

  const notify = useCallback((msg: string) => {
    const kind: Toast['kind'] = /could not|failed|error|cannot|sync/i.test(msg) ? 'warn' : 'success';
    const id = ++toastSeq.current;
    setToasts((list) => [...list.slice(-2), { id, msg, kind }]);
    window.setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 3200);
  }, []);

  /* offer, never silently upload, legacy localStorage records */
  useEffect(() => {
    try {
      const skip = localStorage.getItem(`nilgoon.import.skip.${user.id}`);
      const legacy = loadData();
      const hasLocal = legacy.checks.length > 0 || legacy.sessions.length > 0;
      const cloudEmpty = initialData.checks.length === 0 && initialData.sessions.length === 0;
      if (hasLocal && cloudEmpty && !skip) setMigration(legacy);
    } catch {
      /* ignore malformed legacy data */
    }
  }, [initialData, user.id]);

  const runImport = async () => {
    if (!migration) return;
    setMigrating(true);
    try {
      await importLocalData(user.id, user.email ?? '', migration);
      setData((d) => ({ ...d, checks: migration.checks, sessions: migration.sessions }));
      setMigration(null);
      notify(`Imported ${migration.checks.length} check-ins and ${migration.sessions.length} sessions`);
    } catch {
      notify('Could not import records — check your connection and try again');
    } finally {
      setMigrating(false);
    }
  };

  const skipImport = () => {
    try {
      localStorage.setItem(`nilgoon.import.skip.${user.id}`, '1');
    } catch {
      /* ignore */
    }
    setMigration(null);
  };

  useEffect(() => {
    const onScroll = () => setShowTop(window.scrollY > 620);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  /* remove the instant-paint boot splash once React has mounted */
  useEffect(() => {
    const boot = document.getElementById('boot');
    if (!boot) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const t = window.setTimeout(
      () => {
        boot.classList.add('boot-out');
        window.setTimeout(() => boot.remove(), 500);
      },
      reduced ? 120 : 620,
    );
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!window.location.hash) window.location.hash = `#${defaultHash}`;
    const onHash = () => setHash(window.location.hash);
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [defaultHash]);

  /* protected routes: anyone without the matching role is sent back */
  useEffect(() => {
    if (coachRoute && !account.canCoach) navigate('/dashboard');
  }, [coachRoute, account.canCoach, navigate]);

  useEffect(() => {
    if (ownerRoute && !account.isOwner) navigate('/dashboard');
  }, [ownerRoute, account.isOwner, navigate]);

  useEffect(() => {
    if (route === 'admin' && !account.isAdmin && !account.isOwner) navigate('/dashboard');
  }, [route, account.isAdmin, navigate]);

  useEffect(() => {
    const theme = data.settings.theme;
    document.documentElement.dataset.theme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#070d19' : '#f7f9fc');
  }, [data.settings.theme]);

  useEffect(() => {
    if (data.settings.motion === 'reduced') document.documentElement.dataset.motion = 'reduced';
    else delete document.documentElement.dataset.motion;
  }, [data.settings.motion]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if (e.key === 'Escape') {
        if (paletteOpen) setPaletteOpen(false);
        else if (modalOpen) setModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [paletteOpen, modalOpen]);

  /* re-evaluate the 10-minute check-in edit window periodically */
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, []);

  const today = todayISO();
  const todayReport = useMemo(() => buildDailyReport(today, data.checks, data.sessions, data.profile), [data, today]);
  const hasToday = Boolean(data.checks.find((c) => c.date === today));

  const openCheck = useCallback(
    (date = today, edit?: MorningCheck | null) => {
      setModalDate(date);
      setExisting(edit ?? data.checks.find((c) => c.date === date) ?? null);
      setModalOpen(true);
    },
    [data.checks, today],
  );

  const handleSaveCheck = useCallback(
    async (draft: CheckDraft): Promise<boolean> => {
      const before = data.checks.find((c) => (existing ? c.id === existing.id : c.date === draft.date)) ?? null;
      if (before && isCheckLocked(before, Date.now())) {
        notify('This check-in is locked — it can only be edited within 10 minutes of submitting');
        return false;
      }
      const next = upsertCheck(data, draft, existing?.id ?? before?.id);
      const saved = next.checks.find((c) => c.date === draft.date) ?? null;
      setData(next);
      if (!saved) return false;
      try {
        await saveCheckRow(user.id, saved);
        notify('Morning Check saved');
        return true;
      } catch {
        // Undo only this write, so any other change made meanwhile survives.
        setData((d) => ({
          ...d,
          checks: before
            ? d.checks.map((c) => (c.id === before.id ? before : c))
            : d.checks.filter((c) => c.id !== saved.id),
        }));
        notify('Sync failed — your check was not saved to your account');
        return false;
      }
    },
    [data, existing, user.id, notify],
  );

  const handleDeleteCheck = useCallback(
    async (id: string): Promise<boolean> => {
      const target = data.checks.find((c) => c.id === id);
      if (target && isCheckLocked(target, Date.now())) {
        notify('This check-in is locked — it can only be deleted within 10 minutes of submitting');
        return false;
      }
      setData(deleteCheck(data, id));
      try {
        await deleteCheckRow(user.id, id);
        notify('Entry deleted');
        return true;
      } catch {
        if (target) {
          setData((d) =>
            d.checks.some((c) => c.id === target.id)
              ? d
              : { ...d, checks: [target, ...d.checks].sort((a, b) => (a.date < b.date ? 1 : -1)) },
          );
        }
        notify('Sync failed — entry was not deleted from your account');
        return false;
      }
    },
    [data, user.id, notify],
  );

  const handleSaveSession = useCallback(
    async (draft: Omit<TrainingSession, 'id' | 'createdAt'>, id?: string): Promise<boolean> => {
      const before = id ? data.sessions.find((s) => s.id === id) ?? null : null;
      const next = upsertSession(data, draft, id);
      const saved = id
        ? next.sessions.find((s) => s.id === id) ?? null
        : next.sessions.find((s) => !data.sessions.some((o) => o.id === s.id)) ?? null;
      setData(next);
      if (!saved) return false;
      try {
        await saveSessionRow(user.id, saved);
        notify(id ? 'Session updated' : 'Session logged');
        return true;
      } catch {
        setData((d) => ({
          ...d,
          sessions: before
            ? d.sessions.map((s) => (s.id === before.id ? before : s))
            : d.sessions.filter((s) => s.id !== saved.id),
        }));
        notify('Sync failed — session was not saved to your account');
        return false;
      }
    },
    [data, user.id, notify],
  );

  const handleDeleteSession = useCallback(
    async (id: string): Promise<boolean> => {
      const target = data.sessions.find((s) => s.id === id) ?? null;
      setData(deleteSession(data, id));
      try {
        await deleteSessionRow(user.id, id);
        notify('Session deleted');
        return true;
      } catch {
        if (target) {
          setData((d) =>
            d.sessions.some((s) => s.id === target.id)
              ? d
              : { ...d, sessions: [target, ...d.sessions].sort((a, b) => (a.date < b.date ? 1 : -1)) },
          );
        }
        notify('Sync failed — session was not deleted from your account');
        return false;
      }
    },
    [data, user.id, notify],
  );

  /** Profile: backup restore uploads only missing rows; demo week uploads its sample checks. */
  const handleRestoreBackup = useCallback(
    async (backup: NilgoonData): Promise<{ checks: number; sessions: number }> => {
      const checks = backup.checks.filter((c) => !data.checks.some((own) => own.date === c.date));
      const sessions = backup.sessions.filter((s) => !data.sessions.some((own) => own.id === s.id));
      if (checks.length || sessions.length) {
        await restoreMissingRows(user.id, checks, sessions);
        const checkMap = new Map(data.checks.map((c) => [c.date, c]));
        for (const c of checks) checkMap.set(c.date, c);
        const sessionMap = new Map(data.sessions.map((s) => [s.id, s]));
        for (const s of sessions) sessionMap.set(s.id, s);
        setData((d) => ({
          ...d,
          checks: [...checkMap.values()].sort((a, b) => (a.date < b.date ? 1 : -1)),
          sessions: [...sessionMap.values()].sort((a, b) => (a.date < b.date ? 1 : -1)),
        }));
      }
      return { checks: checks.length, sessions: sessions.length };
    },
    [data, user.id],
  );

  const handleAddSampleDays = useCallback(
    async (filled: NilgoonData): Promise<number> => {
      const checks = filled.checks.filter((c) => !data.checks.some((own) => own.date === c.date));
      if (!checks.length) return 0;
      await restoreMissingRows(user.id, checks, []);
      const checkMap = new Map(data.checks.map((c) => [c.date, c]));
      for (const c of checks) checkMap.set(c.date, c);
      setData((d) => ({
        ...d,
        checks: [...checkMap.values()].sort((a, b) => (a.date < b.date ? 1 : -1)),
      }));
      return checks.length;
    },
    [data, user.id],
  );

  const scheduleProfileSave = useCallback(
    (profile: NilgoonData['profile']) => {
      if (profileTimer.current) window.clearTimeout(profileTimer.current);
      profileTimer.current = window.setTimeout(() => {
        saveProfileRow(user.id, profile, user.email ?? '').catch(() => notify('Profile sync failed'));
      }, 700);
    },
    [user.id, user.email, notify],
  );

  const scheduleSettingsSave = useCallback(
    (settings: NilgoonData['settings']) => {
      if (settingsTimer.current) window.clearTimeout(settingsTimer.current);
      settingsTimer.current = window.setTimeout(() => {
        saveSettingsRow(user.id, settings).catch(() => notify('Settings sync failed'));
      }, 400);
    },
    [user.id, notify],
  );

  const toggleTheme = useCallback(() => {
    setData((d) => {
      const next = {
        ...d,
        settings: { ...d.settings, theme: d.settings.theme === 'light' ? ('dark' as const) : ('light' as const) },
      };
      scheduleSettingsSave(next.settings);
      return next;
    });
  }, [scheduleSettingsSave]);

  const eraseAll = () => {
    wipeUserRecords(user.id).then(
      () => {
        setData((d) => ({ ...d, checks: [], sessions: [] }));
        notify('All stored records deleted');
        navigate('/dashboard');
      },
      () => notify('Could not delete records — check your connection'),
    );
  };

  if (ownerRoute && account.isOwner) {
    return (
      <Suspense
        fallback={
          <div className="coach-app" style={{ gridTemplateColumns: '1fr' }}>
            <div className="coach-page">
              <div className="c-skeleton" role="status" aria-label="Loading owner control panel">
                <div className="skeleton sk-title" />
                <div className="skeleton sk-card" />
                <div className="skeleton sk-card" style={{ height: 200 }} />
              </div>
            </div>
          </div>
        }
      >
        <OwnerApp
          user={user}
          route={ownerRoute}
          navigate={navigate}
          theme={data.settings.theme}
          onToggleTheme={toggleTheme}
          onSignOut={onSignOut}
          onOpenSwimmerApp={() => navigate('/dashboard')}
        />
      </Suspense>
    );
  }

  if (coachRoute && account.canCoach) {
    return (
      <Suspense
        fallback={
          <div className="coach-app" style={{ gridTemplateColumns: '1fr' }}>
            <div className="coach-page">
              <div className="c-skeleton" role="status" aria-label="Loading coach dashboard">
                <div className="skeleton sk-title" />
                <div className="skeleton sk-card" />
                <div className="skeleton sk-card" style={{ height: 200 }} />
              </div>
            </div>
          </div>
        }
      >
        <CoachApp
          user={user}
          account={account}
          route={coachRoute}
          navigate={navigate}
          theme={data.settings.theme}
          onToggleTheme={toggleTheme}
          onSignOut={onSignOut}
          onOpenSwimmerApp={() => navigate('/dashboard')}
        />
      </Suspense>
    );
  }

  const pages = (
    <div className="route-stage" key={route}>
      <Suspense
        fallback={
          <div className="route-loading" role="status" aria-label="Loading page">
            <div className="skeleton sk-title" />
            <div className="skeleton sk-line" />
            <div className="skeleton sk-card" />
            <div className="skeleton sk-card short" />
          </div>
        }
      >
        {route === 'dashboard' && (
          <Dashboard
            data={data}
            report={todayReport}
            onOpenCheck={openCheck}
            onNavigate={(r) => navigate('/' + r)}
            onSaveSession={handleSaveSession}
          />
        )}
        {route === 'performance' && <Performance data={data} onOpenCheck={openCheck} />}
        {route === 'training' && <Training data={data} onSave={handleSaveSession} onDelete={handleDeleteSession} />}
        {route === 'history' && (
          <History
            data={data}
            onEdit={(c) => openCheck(c.date, c)}
            onDelete={handleDeleteCheck}
            onOpenCheck={openCheck}
          />
        )}
        {route === 'routine' && <DailyRoutine userId={user.id} onToast={notify} />}
        {route === 'profile' && (
          <ProfilePage
            data={data}
            onChange={(profile) => {
              setData((d) => ({ ...d, profile }));
              scheduleProfileSave(profile);
            }}
            onEraseAll={eraseAll}
            onToast={notify}
            onRestoreBackup={handleRestoreBackup}
            onAddSampleDays={handleAddSampleDays}
            onNavigate={(r) => navigate('/' + r)}
            onSettingsChange={(patch) =>
              setData((d) => {
                const next = { ...d, settings: { ...d.settings, ...patch } };
                scheduleSettingsSave(next.settings);
                return next;
              })
            }
            accountEmail={user.email ?? ''}
            accountCreatedAt={user.created_at}
            onChangePassword={onChangePassword}
            onLogout={onSignOut}
            onDeleteAccount={onDeleteAccount}
          />
        )}
        {route === 'methodology' && <Methodology />}
        {route === 'connect' && (
          <CoachConnect
            account={account}
            inviteParam={inviteParam}
            coachCodeParam={coachCodeParam}
            onAccountChanged={onAccountRefresh}
            onOpenCoachDashboard={() => navigate('/coach/overview')}
          />
        )}
        {route === 'admin' && (account.isAdmin || account.isOwner) && <AdminConsole />}
      </Suspense>
    </div>
  );

  const dateLabel = fmtLong(today);
  const shellProps = {
    route,
    onNavigate: (r: Route) => navigate('/' + r),
    onOpenCheck: () => openCheck(),
    onOpenSearch: () => setPaletteOpen(true),
    hasToday,
    theme: data.settings.theme,
    onToggleTheme: toggleTheme,
    dateLabel,
    nav: navItems,
    account,
    email: user.email ?? '',
    onOpenPanel: (path: string) => navigate(path),
  };

  const chrome =
    viewport === 'mobile' ? (
      <MobileShell {...shellProps}>{pages}</MobileShell>
    ) : viewport === 'tablet' ? (
      <TabletShell {...shellProps}>{pages}</TabletShell>
    ) : (
      <div className="app">
        <a className="skip-link" href="#main-content">
          Skip to content
        </a>
        <aside className="sidebar">
          <div className="brand only-desktop">
            <div className="brand-mark">
              <img src={teamMark} alt="NILGOON team logo" />
            </div>
            <div>
              <div className="brand-name">NILGOON</div>
              <div className="brand-sub">Swimmer monitoring</div>
            </div>
          </div>

          <nav className="nav" aria-label="Primary">
            {navItems.map((n) => {
              const Icon = n.icon;
              return (
                <button
                  key={n.key}
                  className={`nav-item ${route === n.key ? 'active' : ''}`}
                  onClick={() => navigate('/' + n.key)}
                  aria-current={route === n.key ? 'page' : undefined}
                >
                  <Icon size={18} />
                  <span className="nav-text">{n.label}</span>
                  <span className="nav-text-short">{n.short}</span>
                  {n.key === 'dashboard' && !hasToday && <span className="nav-badge" aria-label="Morning check pending" />}
                </button>
              );
            })}
          </nav>

          <div className="sidebar-footer only-desktop">
            <div className="mini-stat">
              <span>Entries</span>
              <strong>{data.checks.length}</strong>
            </div>
            <div className="mini-stat">
              <span>Sessions</span>
              <strong>{data.sessions.length}</strong>
            </div>
            <div className="mini-account" title={user.email ?? ''}>
              <div className="mini-account-email">{user.email}</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {account.canCoach && (
                  <button className="btn btn-primary btn-sm" onClick={() => navigate('/coach/overview')}>
                    Coach dashboard
                  </button>
                )}
                {account.isOwner && (
                  <button className="btn btn-primary btn-sm" onClick={() => navigate(ownerHash('overview'))}>
                    Owner control panel
                  </button>
                )}
                <button className="btn btn-ghost btn-sm" onClick={onSignOut}>
                  Log out
                </button>
              </div>
            </div>
          </div>
        </aside>

        <main className="main" id="main-content">
          <header className="topbar">
            <div className="mobile-brand">
              <div className="brand-mark">
                <img src={teamMark} alt="NILGOON team logo" />
              </div>
            </div>
            <div>
              <div className="topbar-title">{TITLES[route]}</div>
              <div className="topbar-date">{dateLabel}</div>
            </div>
            <div className="topbar-actions">
              <button className="search-trigger" onClick={() => setPaletteOpen(true)} aria-label="Search NILGOON (Ctrl+K)">
                <IconSearch size={15} />
                <span>Search</span>
                <kbd>⌘K</kbd>
              </button>
              <button
                className="icon-btn"
                onClick={toggleTheme}
                aria-label="Toggle colour theme"
                title="Toggle theme"
              >
                {data.settings.theme === 'light' ? <IconMoon size={16} /> : <IconSun size={16} />}
              </button>
              <button
                type="button"
                className="icon-btn m-menu-btn"
                onClick={() => setPanelsOpen(true)}
                aria-label="Open panels menu"
                aria-haspopup="dialog"
                aria-expanded={panelsOpen}
                title="Panels menu"
              >
                <IconMenu size={18} />
              </button>
              {!hasToday && (
                <button className="btn btn-primary btn-sm" onClick={() => openCheck()}>
                  <IconPlus size={15} />
                  Morning Check
                </button>
              )}
            </div>
          </header>

          <div className="page">{pages}</div>
        </main>
      </div>
    );

  return (
    <>
      {chrome}

      <PanelDrawer
        open={panelsOpen}
        onClose={() => setPanelsOpen(false)}
        account={account}
        email={user.email ?? ''}
        current={route === 'admin' ? 'admin' : route === 'dashboard' ? 'dashboard' : null}
        onNavigate={(path: string) => navigate(path)}
      />

      <MorningCheckModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSave={handleSaveCheck}
        onDelete={handleDeleteCheck}
        profile={data.profile}
        initialDate={modalDate}
        existing={existing}
        locked={existing ? isCheckLocked(existing, nowTick) : false}
      />

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        route={route}
        onNavigate={(r) => navigate('/' + r)}
        theme={data.settings.theme}
        onToggleTheme={toggleTheme}
        onOpenCheck={() => openCheck()}
        data={data}
        onEditCheck={(c) => openCheck(c.date, c)}
        onSignOut={onSignOut}
      />

      {migration && (
        <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && skipImport()}>
          <div className="modal import-modal" role="dialog" aria-modal="true" aria-labelledby="import-title">
            <div className="modal-head">
              <div>
                <h2 id="import-title">Import your existing records?</h2>
                <div className="sub">We found data saved on this device before accounts were added.</div>
              </div>
            </div>
            <div className="modal-body">
              <p style={{ fontSize: 13.5, lineHeight: 1.6, color: 'var(--text-soft)' }}>
                This device has <strong>{migration.checks.length}</strong> morning check
                {migration.checks.length === 1 ? '' : 's'} and <strong>{migration.sessions.length}</strong> training
                session{migration.sessions.length === 1 ? '' : 's'}. They will only be uploaded to your private account
                if you choose to import them. Nothing is uploaded automatically, and the local copy stays untouched.
              </p>
            </div>
            <div className="modal-foot">
              <button className="btn btn-ghost" onClick={skipImport} disabled={migrating}>
                Not now
              </button>
              <div className="spacer" />
              <button className="btn btn-primary" onClick={runImport} disabled={migrating}>
                {migrating ? 'Importing…' : `Import ${migration.checks.length + migration.sessions.length} records`}
              </button>
            </div>
          </div>
        </div>
      )}

      <button
        className={`to-top ${showTop ? 'show' : ''}`}
        onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        aria-label="Back to top"
        tabIndex={showTop ? 0 : -1}
      >
        <IconArrowUp size={17} />
      </button>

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

