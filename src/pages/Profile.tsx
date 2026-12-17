import { useMemo, useRef, useState } from 'react';
import type { NilgoonData, Profile, Stroke, Level, Settings } from '../lib/types';
import { round, computeBaseline, todayISO, mean } from '../lib/utils';
import { Card, CardHead, Empty, Bar } from '../components/ui';
import { IconDownload, IconTrash, IconInfo, IconBook, IconSun, IconMoon } from '../components/icons';
import { checksCsv, sessionsCsv, fullBackupJson, download, stamp } from '../lib/export';
import { loadData, fillLastDays } from '../lib/storage';

const STROKES: Stroke[] = ['Freestyle', 'Backstroke', 'Breaststroke', 'Butterfly', 'Individual Medley'];
const LEVELS: Level[] = ['Club', 'Regional', 'National', 'International', 'Elite'];

export function ProfilePage({
  data,
  onChange,
  onEraseAll,
  onToast,
  onReplaceData,
  onNavigate,
  onSettingsChange,
}: {
  data: NilgoonData;
  onChange: (p: Profile) => void;
  onEraseAll: () => void;
  onToast: (t: string) => void;
  onReplaceData: (next: NilgoonData) => void;
  onNavigate?: (route: 'methodology') => void;
  onSettingsChange?: (patch: Partial<Settings>) => void;
}) {
  const [confirmErase, setConfirmErase] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const p = data.profile;

  const age = p.birthYear ? new Date().getFullYear() - p.birthYear : null;

  const baselines = useMemo(() => {
    const today = todayISO();
    const rhrs = data.checks.filter((c) => c.rhr !== null).map((c) => c.rhr as number);
    const hrvs = data.checks.filter((c) => c.hrv !== null).map((c) => c.hrv as number);
    const sleeps = data.checks.map((c) => c.sleepDurationMin / 60);
    const rhrB = computeBaseline(
      data.checks.filter((c) => c.rhr !== null).map((c) => ({ date: c.date, value: c.rhr as number })),
      today,
      2,
      3650,
      3,
    );
    const hrvB = computeBaseline(
      data.checks.filter((c) => c.hrv !== null).map((c) => ({ date: c.date, value: c.hrv as number })),
      today,
      1,
      3650,
      3,
    );
    return {
      rhrMean: rhrs.length ? round(mean(rhrs), 0) : null,
      rhrSd: rhrB ? round(rhrB.sd, 1) : null,
      hrvsMean: hrvs.length ? round(mean(hrvs), 0) : null,
      hrvSd: hrvB ? round(hrvB.sd, 1) : null,
      sleepMean: sleeps.length ? round(mean(sleeps), 1) : null,
      n: data.checks.length,
    };
  }, [data.checks]);

  const set = <K extends keyof Profile>(k: K, v: Profile[K]) => onChange({ ...p, [k]: v });

  const importBackup = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed.checks || !Array.isArray(parsed.checks)) throw new Error('Invalid backup file');
      // write into localStorage then reload through the normal loader (sanitises + sorts)
      localStorage.setItem(
        'nilgoon.data.v1',
        JSON.stringify({ schema: 1, profile: parsed.profile, checks: parsed.checks, sessions: parsed.sessions ?? [], settings: parsed.settings }),
      );
      onReplaceData(loadData());
      onToast('Backup restored');
    } catch (e) {
      onToast(e instanceof Error ? `Import failed: ${e.message}` : 'Import failed');
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Swimmer profile</h1>
          <p>
            Your profile personalises scoring: sleep need drives the sleep target, and the baselines below decide how
            heart-rate data is interpreted.
          </p>
        </div>
        <div className="page-head-actions">
          <button
            className="btn btn-ghost"
            onClick={() => download(`nilgoon-checks-${stamp()}.csv`, checksCsv(data.checks), 'text/csv')}
            disabled={!data.checks.length}
          >
            <IconDownload size={15} /> Checks CSV
          </button>
          <button
            className="btn btn-ghost"
            onClick={() => download(`nilgoon-sessions-${stamp()}.csv`, sessionsCsv(data.sessions), 'text/csv')}
            disabled={!data.sessions.length}
          >
            <IconDownload size={15} /> Sessions CSV
          </button>
        </div>
      </div>

      <div className="grid grid-dash" style={{ marginBottom: 16 }}>
        <Card>
          <CardHead title="Identity" sub="Used for greetings and context only" />
          <div className="field">
            <label htmlFor="p-name">Full name</label>
            <input id="p-name" value={p.fullName} onChange={(e) => set('fullName', e.target.value)} placeholder="e.g. Arian Bastam" maxLength={60} />
          </div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="p-year">Birth year</label>
              <input
                id="p-year"
                type="number"
                min={1930}
                max={new Date().getFullYear()}
                value={p.birthYear ?? ''}
                placeholder="e.g. 2011"
                onChange={(e) => set('birthYear', e.target.value === '' ? null : Number(e.target.value))}
              />
              {age !== null && <div className="hint">Age {age}</div>}
            </div>
            <div className="field">
              <label htmlFor="p-club">Club (optional)</label>
              <input id="p-club" value={p.club ?? ''} onChange={(e) => set('club', e.target.value)} maxLength={60} />
            </div>
          </div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="p-stroke">Swimming specialty</label>
              <select id="p-stroke" value={p.stroke} onChange={(e) => set('stroke', e.target.value as Stroke)}>
                {STROKES.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="p-level">Level</label>
              <select id="p-level" value={p.level} onChange={(e) => set('level', e.target.value as Level)}>
                {LEVELS.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="field-row">
            <div className="field">
              <label htmlFor="p-hours">Weekly training hours</label>
              <input
                id="p-hours"
                type="number"
                min={0}
                max={40}
                step={0.5}
                value={p.weeklyHours ?? ''}
                placeholder="e.g. 18"
                onChange={(e) => set('weeklyHours', e.target.value === '' ? null : Number(e.target.value))}
              />
            </div>
            <div className="field">
              <label htmlFor="p-sleep">Personal sleep need (hours)</label>
              <input
                id="p-sleep"
                type="number"
                min={5}
                max={12}
                step={0.25}
                value={p.sleepNeedHours}
                onChange={(e) => set('sleepNeedHours', Math.min(12, Math.max(5, Number(e.target.value) || 8)))}
              />
              <div className="hint">Swimmers typically need 8–10 h. This sets your sleep target.</div>
            </div>
          </div>
        </Card>

        <Card>
          <CardHead title="Personal baselines" sub="Computed from your own history" />
          {baselines.n === 0 ? (
            <Empty title="No entries yet" body="Baselines appear once you have a few morning checks recorded." />
          ) : (
            <>
              <div className="kv">
                <span className="k">Entries recorded</span>
                <span className="v">{baselines.n}</span>
              </div>
              <div className="kv">
                <span className="k">Resting HR (mean)</span>
                <span className="v">
                  {baselines.rhrMean ? `${baselines.rhrMean} bpm` : '—'}
                  {baselines.rhrSd !== null && (
                    <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}> · ±{baselines.rhrSd}</span>
                  )}
                </span>
              </div>
              <div className="kv">
                <span className="k">HRV rMSSD (mean)</span>
                <span className="v">
                  {baselines.hrvsMean ? `${baselines.hrvsMean} ms` : '—'}
                  {baselines.hrvSd !== null && (
                    <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}> · ±{baselines.hrvSd}</span>
                  )}
                </span>
              </div>
              <div className="kv">
                <span className="k">Sleep (mean)</span>
                <span className="v">{baselines.sleepMean ? `${baselines.sleepMean} h` : '—'}</span>
              </div>

              <div style={{ marginTop: 16 }}>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 6 }}>
                  Data volume toward a stable 28-day baseline
                </div>
                <Bar value={Math.min(100, (baselines.n / 28) * 100)} color="var(--blue-500)" height={6} />
                <div className="hint">
                  {baselines.n} / 28 entries — readiness scoring uses a rolling 28-day window that needs 5 samples.
                </div>
              </div>

              <div className="explain" style={{ marginTop: 16 }}>
                <IconInfo size={14} />
                <span>
                  Baseline SD is floored (2 bpm for RHR, 1 ms for HRV) so a very stable history does not turn a normal
                  2 bpm change into an extreme z-score.
                </span>
              </div>
            </>
          )}
        </Card>
      </div>

      <div className="grid grid-2">
        <Card>
          <CardHead title="Your data" sub="Export, back up or erase" />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
            <button
              className="btn btn-ghost"
              onClick={() => download(`nilgoon-backup-${stamp()}.json`, fullBackupJson(data), 'application/json')}
            >
              <IconDownload size={15} /> Full backup (JSON)
            </button>
            <button className="btn btn-ghost" onClick={() => fileRef.current?.click()}>
              Restore backup
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json"
              style={{ display: 'none' }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void importBackup(f);
                e.target.value = '';
              }}
            />
          </div>

          <div className="explain">
            <IconInfo size={14} />
            <span>
              Everything is stored in this browser's local storage under the key <code>nilgoon.data.v1</code>. Nothing is
              uploaded. Clearing site data permanently removes it.
            </span>
          </div>
        </Card>

        <Card>
          <CardHead title="Privacy & deletion" sub="You are in control of every record" />
          <div className="explain" style={{ marginBottom: 16 }}>
            <IconInfo size={14} />
            <span>
              NILGOON is a local-first MVP. There is no account, no server and no analytics. Your data never leaves this
              device unless you export it.
            </span>
          </div>
          {confirmErase ? (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ fontSize: 13, color: 'var(--attention)', fontWeight: 600 }}>
                Delete all {data.checks.length} checks and {data.sessions.length} sessions?
              </span>
              <button
                className="btn btn-danger btn-sm"
                onClick={() => {
                  onEraseAll();
                  setConfirmErase(false);
                }}
              >
                Yes, delete everything
              </button>
              <button className="btn btn-ghost btn-sm" onClick={() => setConfirmErase(false)}>
                Cancel
              </button>
            </div>
          ) : (
            <button className="btn btn-danger" onClick={() => setConfirmErase(true)}>
              <IconTrash size={15} /> Delete all stored records
            </button>
          )}
        </Card>

        <Card className="appearance-card">
          <CardHead title="Appearance & data" sub="Theme, motion and sample data" />
          <div className="pref-row">
            <div>
              <strong>Theme</strong>
              <div className="hint">Dark is the default look; your choice is saved on this device.</div>
            </div>
            <div className="pref-choice">
              <button
                className={`btn btn-sm ${data.settings.theme === 'dark' ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => onSettingsChange?.({ theme: 'dark' })}
                aria-pressed={data.settings.theme === 'dark'}
              >
                <IconMoon size={14} /> Dark
              </button>
              <button
                className={`btn btn-sm ${data.settings.theme === 'light' ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => onSettingsChange?.({ theme: 'light' })}
                aria-pressed={data.settings.theme === 'light'}
              >
                <IconSun size={14} /> Light
              </button>
            </div>
          </div>
          <div className="pref-row">
            <div>
              <strong>Reduce motion</strong>
              <div className="hint">Turns off decorative page and card animations.</div>
            </div>
            <button
              className={`btn btn-sm ${data.settings.motion === 'reduced' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => onSettingsChange?.({ motion: data.settings.motion === 'reduced' ? 'system' : 'reduced' })}
              aria-pressed={data.settings.motion === 'reduced'}
            >
              {data.settings.motion === 'reduced' ? 'On' : 'Off'}
            </button>
          </div>
          <div className="pref-row">
            <div>
              <strong>Demo week</strong>
              <div className="hint">Fills missing days from the last 14 days with sample check-ins so you can explore the charts.</div>
            </div>
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => {
                if (!window.confirm('Add 14 days of sample check-ins to your local data?')) return;
                onReplaceData(fillLastDays(data, 14));
                onToast('Sample check-ins added');
              }}
            >
              Add 14 days
            </button>
          </div>
        </Card>

        <Card className="only-mobile">
          <CardHead title="How scores work" sub="Every formula, scale and baseline rule" />
          <button className="btn btn-ghost" style={{ width: '100%' }} onClick={() => onNavigate?.('methodology')}>
            <IconBook size={15} /> Open Methodology
          </button>
        </Card>
      </div>
    </>
  );
}
