import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { NilgoonData, MorningCheck, TrainingSession } from './lib/types';
import { loadData, saveData, clearData, upsertCheck, deleteCheck, upsertSession, deleteSession, EMPTY_DATA, type CheckDraft } from './lib/storage';
import { todayISO, fmtLong } from './lib/utils';
import { buildDailyReport } from './lib/scoring';
import { MorningCheckModal } from './components/MorningCheckModal';
import { Dashboard } from './pages/Dashboard';
import { Performance } from './pages/Performance';
import { Training } from './pages/Training';
import { History } from './pages/History';
import { ProfilePage } from './pages/Profile';
import { Methodology } from './pages/Methodology';
import {
  IconGrid,
  IconGauge,
  IconDumbbell,
  IconList,
  IconUser,
  IconBook,
  IconPlus,
  IconSun,
  IconMoon,
} from './components/icons';
import teamMark from './assets/nilgoon-mark.png';

export type Route = 'dashboard' | 'performance' | 'training' | 'history' | 'profile' | 'methodology';

const NAV: { key: Route; label: string; short: string; icon: (p: { size?: number }) => React.ReactElement }[] = [
  { key: 'dashboard', label: 'Dashboard', short: 'Home', icon: IconGrid },
  { key: 'performance', label: 'Performance', short: 'Scores', icon: IconGauge },
  { key: 'training', label: 'Training', short: 'Load', icon: IconDumbbell },
  { key: 'history', label: 'History', short: 'Log', icon: IconList },
  { key: 'profile', label: 'Profile', short: 'Profile', icon: IconUser },
  { key: 'methodology', label: 'Methodology', short: 'Methods', icon: IconBook },
];

const TITLES: Record<Route, string> = {
  dashboard: 'Dashboard',
  performance: 'Performance',
  training: 'Training load',
  history: 'History',
  profile: 'Swimmer profile',
  methodology: 'Methodology',
};

export default function App() {
  const [data, setData] = useState<NilgoonData>(() => loadData());
  const [route, setRoute] = useState<Route>('dashboard');
  const [modalOpen, setModalOpen] = useState(false);
  const [modalDate, setModalDate] = useState(todayISO());
  const [toast, setToast] = useState<string | null>(null);

  // initial route from hash so links are shareable
  const routeFromHash = (): Route | null => {
    const h = window.location.hash.replace(/^#\/?/, '') as Route;
    return NAV.some((n) => n.key === h) ? h : null;
  };

  useEffect(() => {
    const initial = routeFromHash();
    if (initial) setRoute(initial);
    // keep the app in sync with the address bar: deep links, browser
    // back/forward and hash edits must all route, not just first load.
    const onHash = () => {
      const next = routeFromHash();
      if (next) setRoute(next);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);


  useEffect(() => {
    window.location.hash = `/${route}`;
  }, [route]);

  useEffect(() => {
    document.documentElement.dataset.theme = data.settings.theme;
  }, [data.settings.theme]);

  const saveError = useRef(false);
  useEffect(() => {
    const ok = saveData(data);
    if (!ok && !saveError.current) {
      saveError.current = true;
      setToast('Could not save to this browser — storage may be full or blocked');
    }
  }, [data]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const today = todayISO();
  const todayReport = useMemo(() => buildDailyReport(today, data.checks, data.sessions, data.profile), [data, today]);
  const hasToday = Boolean(data.checks.find((c) => c.date === today));

  const openCheck = (date = today, existing?: MorningCheck | null) => {
    setModalDate(date);
    setExisting(existing ?? data.checks.find((c) => c.date === date) ?? null);
    setModalOpen(true);
  };
  const [existing, setExisting] = useState<MorningCheck | null>(null);

  const handleSaveCheck = useCallback(
    (draft: CheckDraft) => {
      setData((d) => upsertCheck(d, draft, existing?.id));
      setToast('Morning Check saved');
    },
    [existing],
  );

  const handleDeleteCheck = useCallback((id: string) => {
    setData((d) => deleteCheck(d, id));
    setToast('Entry deleted');
  }, []);

  const handleSaveSession = useCallback((draft: Omit<TrainingSession, 'id' | 'createdAt'>, id?: string) => {
    setData((d) => upsertSession(d, draft, id));
    setToast(id ? 'Session updated' : 'Session logged');
  }, []);

  const handleDeleteSession = useCallback((id: string) => {
    setData((d) => deleteSession(d, id));
    setToast('Session deleted');
  }, []);

  const toggleTheme = () =>
    setData((d) => ({ ...d, settings: { ...d.settings, theme: d.settings.theme === 'light' ? 'dark' : 'light' } }));

  const eraseAll = () => {
    clearData();
    setData(structuredClone(EMPTY_DATA));
    setToast('All local data deleted');
    setRoute('dashboard');
  };

  return (
    <div className="app">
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

        <nav className="nav">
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

      <main className="main">
        <header className="topbar">
          <div className="mobile-brand">
            <div className="brand-mark">
              <img src={teamMark} alt="NILGOON team logo" />
            </div>
          </div>
          <div>
            <div className="topbar-title">{TITLES[route]}</div>
            <div className="topbar-date">{fmtLong(today)}</div>
          </div>
          <div className="topbar-actions">
            <button className="icon-btn" onClick={toggleTheme} aria-label="Toggle colour theme" title="Toggle theme">
              {data.settings.theme === 'light' ? <IconMoon size={16} /> : <IconSun size={16} />}
            </button>
            <button className="btn btn-primary btn-sm" onClick={() => openCheck()}>
              <IconPlus size={15} />
              {hasToday ? 'Edit check' : 'Morning Check'}
            </button>
          </div>
        </header>

        <div className="page" key={route}>
          {route === 'dashboard' && (
            <Dashboard
              data={data}
              report={todayReport}
              onOpenCheck={openCheck}
              onNavigate={setRoute}
            />
          )}
          {route === 'performance' && (
            <Performance data={data} onOpenCheck={openCheck} />
          )}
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
              onToast={setToast}
              onReplaceData={(next) => setData(next)}
            />
          )}
          {route === 'methodology' && <Methodology />}
        </div>
      </main>

      <MorningCheckModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSave={handleSaveCheck}
        onDelete={handleDeleteCheck}
        profile={data.profile}
        initialDate={modalDate}
        existing={existing}
      />

      {toast && (
        <div className="toast-stack">
          <div className="toast">{toast}</div>
        </div>
      )}
    </div>
  );
}
