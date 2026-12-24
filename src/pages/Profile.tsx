import { useMemo, useRef, useState } from 'react';
import type { NilgoonData, Profile, Stroke, Level, Settings } from '../lib/types';
import { round, computeBaseline, todayISO, mean } from '../lib/utils';
import { Card, CardHead, Empty, Bar } from '../components/ui';
import { IconDownload, IconTrash, IconInfo, IconBook, IconSun, IconMoon, IconUsers } from '../components/icons';
import type { Route } from '../lib/nav';
import { LegalModal } from '../components/LegalModal';
import { checksCsv, sessionsCsv, fullBackupJson, download, stamp } from '../lib/export';
import { sanitizeData, fillLastDays } from '../lib/storage';

const STROKES: Stroke[] = ['Freestyle', 'Backstroke', 'Breaststroke', 'Butterfly', 'Individual Medley'];
const LEVELS: Level[] = ['Club', 'Regional', 'National', 'International', 'Elite'];

export function ProfilePage({
  data,
  onChange,
  onEraseAll,
  onToast,
  onRestoreBackup,
  onAddSampleDays,
  onNavigate,
  onSettingsChange,
  accountEmail,
  accountCreatedAt,
  onChangePassword,
  onLogout,
  onDeleteAccount,
}: {
  data: NilgoonData;
  onChange: (p: Profile) => void;
  onEraseAll: () => void;
  onToast: (t: string) => void;
  onRestoreBackup: (backup: NilgoonData) => Promise<{ checks: number; sessions: number }>;
  onAddSampleDays: (filled: NilgoonData) => Promise<number>;
  onNavigate?: (route: Route) => void;
  onSettingsChange?: (patch: Partial<Settings>) => void;
  accountEmail?: string;
  accountCreatedAt?: string;
  onChangePassword?: (pw: string) => Promise<void>;
  onLogout?: () => void;
  onDeleteAccount?: () => Promise<void>;
}) {
  const [confirmErase, setConfirmErase] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [legal, setLegal] = useState<'terms' | 'privacy' | null>(null);
  const [pw1, setPw1] = useState('');
  const [pw2, setPw2] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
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
      const backup = sanitizeData({
        schema: 1,
        profile: parsed.profile,
        checks: parsed.checks,
        sessions: parsed.sessions ?? [],
        settings: parsed.settings,
      });
      const added = await onRestoreBackup(backup);
      onToast(
        added.checks || added.sessions
          ? `Backup restored: ${added.checks} check-ins and ${added.sessions} sessions added`
          : 'Nothing to restore — your account already has those records',
      );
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
              Your records are stored privately in your account’s cloud database and loaded only while you are signed
              in. Exports you download stay on your device.
            </span>
          </div>
        </Card>

        <Card>
          <CardHead title="Privacy & deletion" sub="You are in control of every record" />
          <div className="explain" style={{ marginBottom: 16 }}>
            <IconInfo size={14} />
            <span>
              Every row is protected by row-level security: only your signed-in account can read or change it. NILGOON
              does not run analytics or share your data. See the{' '}
              <button type="button" className="auth-link" onClick={() => setLegal('privacy')}>
                Privacy Policy
              </button>{' '}
              and{' '}
              <button type="button" className="auth-link" onClick={() => setLegal('terms')}>
                Terms of Use
              </button>
              .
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

        <Card className="account-card">
          <CardHead title="Account & security" sub={accountEmail ? `Signed in as ${accountEmail}` : 'Your private NILGOON account'} />
          <div className="kv">
            <span className="k">Email</span>
            <span className="v">{accountEmail || '—'}</span>
          </div>
          <div className="kv">
            <span className="k">Account created</span>
            <span className="v">
              {accountCreatedAt
                ? new Date(accountCreatedAt).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
                : '—'}
            </span>
          </div>

          <div className="pref-row">
            <div>
              <strong>Session</strong>
              <div className="hint">Sign out on this device. Your data stays safely in your account.</div>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onLogout}>
              Log out
            </button>
          </div>

          {onChangePassword && (
            <div className="account-pw">
              <strong>Change password</strong>
              <div className="hint">Use at least 8 characters. You stay signed in after updating.</div>
              <div className="field-row" style={{ marginTop: 10 }}>
                <div className="field">
                  <label htmlFor="acc-pw1">New password</label>
                  <input
                    id="acc-pw1"
                    type="password"
                    autoComplete="new-password"
                    value={pw1}
                    onChange={(e) => setPw1(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="acc-pw2">Confirm new password</label>
                  <input
                    id="acc-pw2"
                    type="password"
                    autoComplete="new-password"
                    value={pw2}
                    onChange={(e) => setPw2(e.target.value)}
                  />
                </div>
              </div>
              {pwMsg && <div className={`auth-banner ${pwMsg.kind}`}>{pwMsg.text}</div>}
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={pwBusy}
                onClick={async () => {
                  setPwMsg(null);
                  if (pw1.length < 8) return setPwMsg({ kind: 'err', text: 'Use at least 8 characters.' });
                  if (pw1 !== pw2) return setPwMsg({ kind: 'err', text: 'Passwords do not match.' });
                  setPwBusy(true);
                  try {
                    await onChangePassword(pw1);
                    setPw1('');
                    setPw2('');
                    setPwMsg({ kind: 'ok', text: 'Password updated successfully.' });
                    onToast('Password updated');
                  } catch {
                    setPwMsg({ kind: 'err', text: 'Could not update password. Please try again.' });
                  } finally {
                    setPwBusy(false);
                  }
                }}
              >
                {pwBusy ? 'Updating…' : 'Update password'}
              </button>
            </div>
          )}

          {onDeleteAccount && (
            <div className="account-danger">
              {confirmDelete ? (
                <>
                  <div className="account-danger-text">
                    Permanently delete your account and every check-in, session and profile detail? This cannot be undone.
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      disabled={deleteBusy}
                      onClick={async () => {
                        setDeleteBusy(true);
                        try {
                          await onDeleteAccount();
                        } catch {
                          onToast('Could not delete account — please try again');
                          setDeleteBusy(false);
                        }
                      }}
                    >
                      {deleteBusy ? 'Deleting…' : 'Yes, permanently delete my account'}
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmDelete(false)}>
                      Cancel
                    </button>
                  </div>
                </>
              ) : (
                <button type="button" className="btn btn-danger btn-sm" onClick={() => setConfirmDelete(true)}>
                  <IconTrash size={14} /> Delete account
                </button>
              )}
            </div>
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
              <div className="hint">Fills missing days from the last 14 days with sample check-ins and saves them to your account so you can explore the charts.</div>
            </div>
            <button
              className="btn btn-ghost btn-sm"
              onClick={async () => {
                if (!window.confirm('Add 14 days of sample check-ins to your account?')) return;
                try {
                  const added = await onAddSampleDays(fillLastDays(data, 14));
                  onToast(added ? `Sample check-ins added: ${added} days` : 'Nothing to add — the last 14 days are already filled');
                } catch {
                  onToast('Could not add sample check-ins — check your connection');
                }
              }}
            >
              Add 14 days
            </button>
          </div>
        </Card>

        <Card>
          <CardHead title="Coach connection" sub="Share your check-ins with a coach — only with your approval" />
          <p style={{ fontSize: 13, color: 'var(--text-soft)', lineHeight: 1.55, marginBottom: 12 }}>
            A coach can only see your data after you enter their invitation code and approve the connection. You can
            review what is shared and disconnect at any time.
          </p>
          <button className="btn btn-ghost" style={{ width: '100%' }} onClick={() => onNavigate?.('connect')}>
            <IconUsers size={15} /> Open coach connection
          </button>
        </Card>

        <Card className="only-mobile">
          <CardHead title="How scores work" sub="Every formula, scale and baseline rule" />
          <button className="btn btn-ghost" style={{ width: '100%' }} onClick={() => onNavigate?.('methodology')}>
            <IconBook size={15} /> Open Methodology
          </button>
        </Card>
      </div>
      <LegalModal kind={legal} onClose={() => setLegal(null)} />
    </>
  );
}
