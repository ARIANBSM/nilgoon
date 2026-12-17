import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { NilgoonData, MorningCheck, TrainingSession } from './lib/types';
import { loadData, saveData, clearData, upsertCheck, deleteCheck, upsertSession, deleteSession, EMPTY_DATA, type CheckDraft } from './lib/storage';
import { todayISO, fmtLong } from './lib/utils';
import { buildDailyReport } from './lib/scoring';
import { routeFromHash, TITLES } from './lib/nav';
import type { Route } from './lib/nav';
import { useViewport } from './lib/viewport';
import { MorningCheckModal } from './components/MorningCheckModal';
import { MobileShell } from './components/MobileShell';
import { TabletShell } from './components/TabletShell';
import { CommandPalette } from './components/CommandPalette';
import { Dashboard } from './pages/Dashboard';
import { NAV } from './lib/nav';
import { IconPlus, IconSun, IconMoon, IconSearch, IconCheck, IconSparkle, IconArrowUp } from './components/icons';
import teamMark from './assets/nilgoon-mark.png';

const Performance = lazy(() => import('./pages/Performance').then((m) => ({ default: m.Performance })));
const Training = lazy(() => import('./pages/Training').then((m) => ({ default: m.Training })));
const History = lazy(() => import('./pages/History').then((m) => ({ default: m.History })));
const ProfilePage = lazy(() => import('./pages/Profile').then((m) => ({ default: m.ProfilePage })));
const Methodology = lazy(() => import('./pages/Methodology').then((m) => ({ default: m.Methodology })));

type Toast = { id: number; msg: string; kind: 'success' | 'warn' };

export default function App() {
  const [data, setData] = useState<NilgoonData>(() => loadData());
  const [route, setRoute] = useState<Route>('dashboard');
  const [modalOpen, setModalOpen] = useState(false);
  const [modalDate, setModalDate] = useState(todayISO());
  const [existing, setExisting] = useState<MorningCheck | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [showTop, setShowTop] = useState(false);
  const toastSeq = useRef(0);
  const viewport = useViewport();

  useEffect(() => {
    const onScroll = () => setShowTop(window.scrollY > 620);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const notify = useCallback((msg: string) => {
    const kind: Toast['kind'] = /could not|failed|error|cannot/i.test(msg) ? 'warn' : 'success';
    const id = ++toastSeq.current;
    setToasts((list) => [...list.slice(-2), { id, msg, kind }]);
    window.setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 3200);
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

  // initial route from hash so links are shareable
  useEffect(() => {
    const initial = routeFromHash(window.location.hash);
    if (initial) setRoute(initial);
    const onHash = () => {
      const next = routeFromHash(window.location.hash);
      if (next) setRoute(next);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    window.location.hash = `/${route}`;
  }, [route]);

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

  /* global shortcuts: ⌘K / Ctrl+K opens search, Escape closes overlays */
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

  const saveError = useRef(false);
  useEffect(() => {
    const ok = saveData(data);
    if (!ok && !saveError.current) {
      saveError.current = true;
      notify('Could not save to this browser — storage may be full or blocked');
    }
  }, [data, notify]);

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
    (draft: CheckDraft) => {
      setData((d) => upsertCheck(d, draft, existing?.id));
      notify('Morning Check saved');
    },
    [existing, notify],
  );

  const handleDeleteCheck = useCallback(
    (id: string) => {
      setData((d) => deleteCheck(d, id));
      notify('Entry deleted');
    },
    [notify],
  );

  const handleSaveSession = useCallback(
    (draft: Omit<TrainingSession, 'id' | 'createdAt'>, id?: string) => {
      setData((d) => upsertSession(d, draft, id));
      notify(id ? 'Session updated' : 'Session logged');
    },
    [notify],
  );

  const handleDeleteSession = useCallback(
    (id: string) => {
      setData((d) => deleteSession(d, id));
      notify('Session deleted');
    },
    [notify],
  );

  const toggleTheme = useCallback(
    () =>
      setData((d) => ({
        ...d,
        settings: { ...d.settings, theme: d.settings.theme === 'light' ? 'dark' : 'light' },
      })),
    [],
  );

  const eraseAll = () => {
    clearData();
    setData(structuredClone(EMPTY_DATA));
    notify('All local data deleted');
    setRoute('dashboard');
  };

  /* ---- the page tree is shared by all three shells: identical props,
     identical business logic, only the surrounding chrome differs. ---- */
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
            onNavigate={setRoute}
            onSaveSession={handleSaveSession}
          />
        )}
        {route === 'performance' && <Performance data={data} onOpenCheck={openCheck} />}
        {route === 'training' && (
          <Training data={data} onSave={handleSaveSession} onDelete={handleDeleteSession} />
        )}
        {route === 'history' && (
          <History
            data={data}
            onEdit={(c) => openCheck(c.date, c)}
            onDelete={handleDeleteCheck}
            onOpenCheck={openCheck}
          />
        )}
        {route === 'profile' && (
          <ProfilePage
            data={data}
            onChange={(profile) => setData((d) => ({ ...d, profile }))}
            onEraseAll={eraseAll}
            onToast={notify}
            onReplaceData={(next) => setData(next)}
            onNavigate={setRoute}
            onSettingsChange={(patch) => setData((d) => ({ ...d, settings: { ...d.settings, ...patch } }))}
          />
        )}
        {route === 'methodology' && <Methodology />}
      </Suspense>
    </div>
  );

  const dateLabel = fmtLong(today);
  const shellProps = {
    route,
    onNavigate: setRoute,
    onOpenCheck: () => openCheck(),
    onOpenSearch: () => setPaletteOpen(true),
    hasToday,
    theme: data.settings.theme,
    onToggleTheme: toggleTheme,
    dateLabel,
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
            {NAV.map((n) => {
              const Icon = n.icon;
              return (
                <button
                  key={n.key}
                  className={`nav-item ${route === n.key ? 'active' : ''}`}
                  onClick={() => setRoute(n.key)}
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
            <div className="mini-stat">
              <span>Storage</span>
              <strong>Local only</strong>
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
              <button className="btn btn-primary btn-sm" onClick={() => openCheck()}>
                <IconPlus size={15} />
                {hasToday ? 'Edit check' : 'Morning Check'}
              </button>
            </div>
          </header>

          <div className="page">{pages}</div>
        </main>
      </div>
    );

  return (
    <>
      {chrome}

      <MorningCheckModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSave={handleSaveCheck}
        onDelete={handleDeleteCheck}
        profile={data.profile}
        initialDate={modalDate}
        existing={existing}
      />

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        route={route}
        onNavigate={setRoute}
        theme={data.settings.theme}
        onToggleTheme={toggleTheme}
        onOpenCheck={() => openCheck()}
        data={data}
        onEditCheck={(c) => openCheck(c.date, c)}
      />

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
