import { useLang } from "../lib/i18n/react";
import { t as i18t } from "../lib/i18n/store";
import { useEffect, useState } from 'react';
import teamMark from '../assets/nilgoon-mark.png';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { LegalModal } from '../components/LegalModal';
import { LanguageSwitch } from './LanguageSwitch';
import { getPlatformSettings, DEFAULT_PLATFORM_SETTINGS, type PlatformSettings } from '../lib/roles';
import { IconCheck, IconArrowRight, IconSparkle } from '../components/icons';
type Mode = 'login' | 'signup' | 'forgot' | 'verify';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function friendlyError(message: string, mode: Mode): string {
  const m = message.toLowerCase();
  if (m.includes('invalid login')) return i18t('Email or password is incorrect.');
  if (m.includes('email not confirmed')) return i18t('Please verify your email first — check your inbox for the confirmation link.');
  if (m.includes('already registered') || m.includes('already been registered')) return i18t('We could not create an account with those details. If you already have one, try logging in.');
  if (m.includes('rate limit') || m.includes('too many')) return i18t('Too many attempts. Please wait a moment and try again.');
  if (m.includes('registration is currently closed')) return i18t('New registrations are currently closed by the platform owner.');
  if (m.includes('password')) return i18t('Password must be at least 8 characters long.');
  if (m.includes('network') || m.includes('fetch')) return i18t('Network error — check your connection and try again.');
  if (mode === 'forgot') return i18t('If an account exists for that email, a reset link is on its way.');
  return i18t('Something went wrong. Please try again.');
}

/** First screen for visitors: branded login / create-account / recovery. */
export function AuthScreen() {
  useLang();
  const [mode, setMode] = useState<Mode>('login');
  const [legal, setLegal] = useState<'terms' | 'privacy' | null>(null);
  const [busy, setBusy] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [showPw2, setShowPw2] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [agree, setAgree] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pendingEmail, setPendingEmail] = useState('');
  const [role, setRole] = useState<'athlete' | 'coach'>('athlete');
  const [platform, setPlatform] = useState<PlatformSettings>(DEFAULT_PLATFORM_SETTINGS);
  useEffect(() => {
    let alive = true;
    getPlatformSettings().then(p => {
      if (alive) setPlatform(p);
    });
    return () => {
      alive = false;
    };
  }, []);
  const resetMessages = () => {
    setErrors({});
    setServerError(null);
    setNotice(null);
  };
  const switchMode = (next: Mode) => {
    resetMessages();
    setMode(next);
    setPassword('');
    setConfirm('');
    setShowPw(false);
    setShowPw2(false);
  };
  useEffect(() => {
    if (!platform.allow_coach_requests && role === 'coach') setRole('athlete');
  }, [platform.allow_coach_requests, role]);
  const validate = (): boolean => {
    const e: Record<string, string> = {};
    if (mode === 'signup') {
      if (!platform.allow_new_signups) e.form = i18t('New registrations are currently closed.');
      if (fullName.trim().length < 2) e.fullName = i18t('Please enter your full name.');
      if (!EMAIL_RE.test(email.trim())) e.email = i18t('Enter a valid email address.');
      if (password.length < 8) e.password = i18t('Use at least 8 characters.');
      if (confirm !== password) e.confirm = i18t('Passwords do not match.');
      if (!agree) e.agree = i18t('Please accept the Terms and Privacy Policy.');
    } else if (mode === 'login') {
      if (!EMAIL_RE.test(email.trim())) e.email = i18t('Enter a valid email address.');
      if (!password) e.password = i18t('Enter your password.');
    } else if (mode === 'forgot') {
      if (!EMAIL_RE.test(email.trim())) e.email = i18t('Enter the email you signed up with.');
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };
  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    resetMessages();
    if (!validate() || !supabase) return;
    setBusy(true);
    try {
      if (mode === 'login') {
        const {
          error
        } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password
        });
        if (error) throw error;
        // AuthGate listens to onAuthStateChange and opens the dashboard.
      } else if (mode === 'signup') {
        const redirectTo = `${window.location.origin}${window.location.pathname}`;
        const {
          data,
          error
        } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              full_name: fullName.trim(),
              requested_role: role
            },
            emailRedirectTo: redirectTo
          }
        });
        if (error) throw error;
        if (!data.session) {
          setPendingEmail(email.trim());
          setMode('verify');
        }
      } else if (mode === 'forgot') {
        const redirectTo = `${window.location.origin}${window.location.pathname}`;
        const {
          error
        } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo
        });
        if (error) throw error;
        setNotice(i18t('If an account exists for that email, a password reset link is on its way.'));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : i18t('Request failed');
      setServerError(friendlyError(msg, mode));
    } finally {
      setBusy(false);
    }
  };
  const resend = async () => {
    if (!supabase || !pendingEmail) return;
    setBusy(true);
    setNotice(null);
    setServerError(null);
    try {
      const {
        error
      } = await supabase.auth.resend({
        type: 'signup',
        email: pendingEmail,
        options: {
          emailRedirectTo: `${window.location.origin}${window.location.pathname}`
        }
      });
      if (error) throw error;
      setNotice(i18t('Confirmation email sent again. Check your inbox and spam folder.'));
    } catch (err) {
      setServerError(friendlyError(err instanceof Error ? err.message : '', 'signup'));
    } finally {
      setBusy(false);
    }
  };
  const pwToggle = (which: 'first' | 'second') => <button type="button" className="auth-eye" onClick={() => which === 'first' ? setShowPw(v => !v) : setShowPw2(v => !v)} aria-label={which === 'first' ? showPw ? i18t('Hide password') : i18t('Show password') : showPw2 ? i18t('Hide password') : i18t('Show password')}>
      {which === 'first' ? showPw ? i18t('Hide') : i18t('Show') : showPw2 ? i18t('Hide') : i18t('Show')}
    </button>;
  return <div className="auth-page">
      <div className="auth-glow" aria-hidden="true" />

      <header className="auth-top">
        <div className="auth-brand">
          <div className="auth-mark">
            <img src={teamMark} alt="" />
          </div>
          <div>
            <div className="auth-brand-name">{i18t("NILGOON")}</div>
            <div className="auth-brand-sub">{i18t("Swimmer monitoring")}</div>
          </div>
        </div>
        <div className="auth-top-right">
          <a className="auth-top-link" href="#/methodology" onClick={e => e.preventDefault()}>{i18t("Private by design · Syncs securely")}</a>
          <LanguageSwitch compact className="auth-lang" />
        </div>
      </header>

      <main className="auth-grid">
        <section className="auth-hero">
          <div className="auth-eyebrow">
            <IconSparkle size={14} />{' '}{i18t("Performance intelligence for swimmers")}</div>
          <h1>{i18t("Know your readiness.")}{' '}
            <br />{i18t("Swim your")}{' '}<span>{i18t("best")}</span>.
          </h1>
          <p className="auth-lead">{i18t("Daily morning checks, baseline-aware readiness scores, training load and recovery trends — built for competitive swimmers and their coaches.")}</p>
          <ul className="auth-points">
            <li>
              <span className="auth-tick">
                <IconCheck size={13} />
              </span>
              <span>{i18t("60-second Morning Check → readiness, sleep, recovery & load risk")}</span>
            </li>
            <li>
              <span className="auth-tick">
                <IconCheck size={13} />
              </span>
              <span>{i18t("Personal baselines — every score compared with")}{' '}<em>{i18t("your")}</em>{' '}{i18t("normal")}</span>
            </li>
            <li>
              <span className="auth-tick">
                <IconCheck size={13} />
              </span>
              <span>{i18t("Training reports, 7/30/90-day trends and a daily briefing")}</span>
            </li>
          </ul>
          <div className="auth-trust">
            <span>{i18t("🔒 Private account")}</span>
            <span>{i18t("📱 Works on every device")}</span>
            <span>{i18t("⚡ Syncs automatically")}</span>
          </div>
        </section>

        <section className="auth-card" aria-live="polite">
          {mode === 'verify' ? <div className="auth-view">
              <div className="auth-badge">{i18t("✉️ Check your inbox")}</div>
              <h2>{i18t("Verify your email")}</h2>
              <p className="auth-sub">{i18t("We sent a confirmation link to")}<strong>{pendingEmail}</strong>{i18t(". Click it to activate your account, then come back and log in.")}</p>
              {notice && <div className="auth-banner ok">{notice}</div>}
              {serverError && <div className="auth-banner err">{serverError}</div>}
              <button className="btn btn-primary auth-submit" onClick={resend} disabled={busy}>
                {busy ? i18t('Sending…') : i18t('Resend confirmation email')}
              </button>
              <button className="btn btn-ghost auth-submit" onClick={() => switchMode('login')} type="button">{i18t("Back to log in")}</button>
              <p className="auth-foot-note">{i18t("Didn’t get it? Check spam, or resend above.")}</p>
            </div> : <>
              {mode !== 'forgot' && <div className="auth-tabs" role="tablist" aria-label={i18t("Account access")}>
                  <button role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'active' : ''} onClick={() => switchMode('login')} type="button">{i18t("Log in")}</button>
                  <button role="tab" aria-selected={mode === 'signup'} className={mode === 'signup' ? 'active' : ''} onClick={() => switchMode('signup')} type="button">{i18t("Create account")}</button>
                </div>}

              <div className="auth-view">
                {mode === 'login' && <>
                    <h2>{i18t("Welcome back")}</h2>
                    <p className="auth-sub">{i18t("Log in to continue to your dashboard and your saved history.")}</p>
                  </>}
                {mode === 'signup' && <>
                    <h2>{i18t("Create your account")}</h2>
                    <p className="auth-sub">{i18t("One account keeps your checks and performance history on every device.")}</p>
                    {!platform.allow_new_signups && <div className="auth-banner err" role="alert" style={{
                marginTop: 10
              }}>{i18t("New registrations are currently closed by the platform owner. Existing accounts can still log in.")}</div>}
                  </>}
                {mode === 'forgot' && <>
                    <h2>{i18t("Reset password")}</h2>
                    <p className="auth-sub">{i18t("Enter your email and we’ll send you a secure reset link.")}</p>
                  </>}

                <form onSubmit={submit} noValidate className="auth-form">
                  {mode === 'signup' && <div className="field">
                      <span className="c-label" style={{
                  display: 'block',
                  marginBottom: 6
                }}>{i18t("I am a…")}</span>
                      <div className="auth-role-toggle" role="radiogroup" aria-label={i18t("Account type")}>
                        <button type="button" role="radio" aria-checked={role === 'athlete'} className={`auth-role-option${role === 'athlete' ? ' active' : ''}`} onClick={() => setRole('athlete')}>
                          <strong>{i18t("Swimmer")}</strong>
                          <span>{i18t("Morning Check-ins, readiness & training load")}</span>
                        </button>
                        {platform.allow_coach_requests && <button type="button" role="radio" aria-checked={role === 'coach'} className={`auth-role-option${role === 'coach' ? ' active' : ''}`} onClick={() => setRole('coach')}>
                            <strong>{i18t("Coach")}</strong>
                            <span>{i18t("Request coach access — approved by the Owner")}</span>
                          </button>}
                      </div>
                      {role === 'coach' && platform.allow_coach_requests ? <div className="hint" style={{
                  marginTop: 8
                }}>{i18t("Coach accounts are reviewed and approved only by the NILGOON Owner before the Coach Dashboard unlocks. You will never see a swimmer’s data without their explicit approval.")}</div> : <div className="hint" style={{
                  marginTop: 8
                }}>{i18t("Coach roles are assigned exclusively by the website Owner. New accounts start as swimmers.")}</div>}
                    </div>}
                  {mode === 'signup' && <div className="field">
                      <label htmlFor="auth-name">{i18t("Full name")}</label>
                      <input id="auth-name" value={fullName} onChange={e => setFullName(e.target.value)} placeholder={i18t("e.g. Arian Bastam")} autoComplete="name" aria-invalid={Boolean(errors.fullName)} />
                      {errors.fullName && <div className="err">{errors.fullName}</div>}
                    </div>}

                  <div className="field">
                    <label htmlFor="auth-email">{i18t("Email address")}</label>
                    <input id="auth-email" type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder={i18t("you@example.com")} autoComplete="email" inputMode="email" aria-invalid={Boolean(errors.email)} />
                    {errors.email && <div className="err">{errors.email}</div>}
                  </div>

                  {mode !== 'forgot' && <div className="field">
                      <label htmlFor="auth-password">{i18t("Password")}</label>
                      <div className="auth-pw">
                        <input id="auth-password" type={showPw ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)} placeholder={mode === 'signup' ? i18t('At least 8 characters') : i18t('Your password')} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} aria-invalid={Boolean(errors.password)} />
                        {pwToggle('first')}
                      </div>
                      {errors.password && <div className="err">{errors.password}</div>}
                      {mode === 'signup' && !errors.password && <div className="hint">{i18t("Use 8+ characters with a mix of letters, numbers and symbols.")}</div>}
                    </div>}

                  {mode === 'signup' && <div className="field">
                      <label htmlFor="auth-confirm">{i18t("Confirm password")}</label>
                      <div className="auth-pw">
                        <input id="auth-confirm" type={showPw2 ? 'text' : 'password'} value={confirm} onChange={e => setConfirm(e.target.value)} placeholder={i18t("Repeat your password")} autoComplete="new-password" aria-invalid={Boolean(errors.confirm)} />
                        {pwToggle('second')}
                      </div>
                      {errors.confirm && <div className="err">{errors.confirm}</div>}
                    </div>}

                  {mode === 'signup' && <div className="auth-agree">
                      <label htmlFor="auth-agree" className="auth-check">
                        <input id="auth-agree" type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} />
                        <span>{i18t("I agree to the")}{' '}
                          <button type="button" className="auth-link" onClick={() => setLegal('terms')}>{i18t("Terms of Use")}</button>{' '}{i18t("and")}{' '}
                          <button type="button" className="auth-link" onClick={() => setLegal('privacy')}>{i18t("Privacy Policy")}</button>
                          .
                        </span>
                      </label>
                      {errors.agree && <div className="err">{errors.agree}</div>}
                    </div>}

                  {mode === 'login' && <div className="auth-row">
                      <span className="auth-remember">{i18t("You’ll stay signed in securely on this device.")}</span>
                      <button type="button" className="auth-link" onClick={() => switchMode('forgot')}>{i18t("Forgot password?")}</button>
                    </div>}

                  {serverError && <div className="auth-banner err" role="alert">
                      {serverError}
                    </div>}
                  {notice && <div className="auth-banner ok">{notice}</div>}

                  <button className="btn btn-primary auth-submit" type="submit" disabled={busy}>
                    {busy ? mode === 'login' ? i18t('Logging in…') : mode === 'signup' ? i18t('Creating account…') : i18t('Sending…') : mode === 'login' ? i18t('Log in') : mode === 'signup' ? i18t('Create Account') : i18t('Send reset link')}
                    {!busy && <IconArrowRight size={16} />}
                  </button>
                </form>

                {mode === 'forgot' ? <p className="auth-switch">{i18t("Remembered it?")}{' '}
                    <button type="button" className="auth-link" onClick={() => switchMode('login')}>{i18t("Back to log in")}</button>
                  </p> : mode === 'login' ? <p className="auth-switch">{i18t("New to NILGOON?")}{' '}
                    <button type="button" className="auth-link" onClick={() => switchMode('signup')}>{i18t("Create an account")}</button>
                  </p> : <p className="auth-switch">{i18t("Already have an account?")}{' '}
                    <button type="button" className="auth-link" onClick={() => switchMode('login')}>{i18t("Log in")}</button>
                  </p>}

                <p className="auth-legal">{i18t("By continuing you agree to our")}{' '}
                  <button type="button" className="auth-link" onClick={() => setLegal('terms')}>{i18t("Terms")}</button>{' '}{i18t("and")}{' '}
                  <button type="button" className="auth-link" onClick={() => setLegal('privacy')}>{i18t("Privacy Policy")}</button>
                  .
                </p>
              </div>
            </>}
        </section>
      </main>

      <LegalModal kind={legal} onClose={() => setLegal(null)} />
    </div>;
}

/** Shown after a password-reset email link opens the app (PASSWORD_RECOVERY). */
export function ResetPasswordScreen({
  onDone
}: {
  onDone: () => void;
}) {
  useLang();
  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setError(null);
    if (pw.length < 8) return setError(i18t('Use at least 8 characters.'));
    if (pw !== confirm) return setError(i18t('Passwords do not match.'));
    if (!supabase) return;
    setBusy(true);
    try {
      const {
        error: err
      } = await supabase.auth.updateUser({
        password: pw
      });
      if (err) throw err;
      setDone(true);
    } catch (err) {
      setError(friendlyError(err instanceof Error ? err.message : '', 'forgot'));
    } finally {
      setBusy(false);
    }
  };
  return <div className="auth-page">
      <div className="auth-glow" aria-hidden="true" />
      <header className="auth-top">
        <div className="auth-brand">
          <div className="auth-mark">
            <img src={teamMark} alt="" />
          </div>
          <div>
            <div className="auth-brand-name">{i18t("NILGOON")}</div>
            <div className="auth-brand-sub">{i18t("Swimmer monitoring")}</div>
          </div>
        </div>
        <LanguageSwitch compact className="auth-lang" />
      </header>
      <main className="auth-single">
        <section className="auth-card">
          <div className="auth-view">
            {done ? <>
                <div className="auth-badge ok">{i18t("✓ Password updated")}</div>
                <h2>{i18t("You’re all set")}</h2>
                <p className="auth-sub">{i18t("Your password has been changed. You can continue to your dashboard.")}</p>
                <button className="btn btn-primary auth-submit" onClick={onDone}>{i18t("Continue to NILGOON")}<IconArrowRight size={16} />
                </button>
              </> : <>
                <h2>{i18t("Choose a new password")}</h2>
                <p className="auth-sub">{i18t("Pick something you haven’t used before — at least 8 characters.")}</p>
                <form onSubmit={submit} noValidate className="auth-form">
                  <div className="field">
                    <label htmlFor="reset-pw">{i18t("New password")}</label>
                    <div className="auth-pw">
                      <input id="reset-pw" type={show ? 'text' : 'password'} value={pw} onChange={e => setPw(e.target.value)} autoComplete="new-password" />
                      <button type="button" className="auth-eye" onClick={() => setShow(v => !v)}>
                        {show ? i18t('Hide') : i18t('Show')}
                      </button>
                    </div>
                  </div>
                  <div className="field">
                    <label htmlFor="reset-pw2">{i18t("Confirm password")}</label>
                    <input id="reset-pw2" type={show ? 'text' : 'password'} value={confirm} onChange={e => setConfirm(e.target.value)} autoComplete="new-password" />
                  </div>
                  {error && <div className="auth-banner err" role="alert">
                      {error}
                    </div>}
                  <button className="btn btn-primary auth-submit" type="submit" disabled={busy}>
                    {busy ? i18t('Updating…') : i18t('Update password')}
                  </button>
                </form>
              </>}
          </div>
        </section>
      </main>
    </div>;
}

/** Honest setup screen shown when the build has no Supabase public config. */
export function SetupRequired() {
  useLang();
  return <div className="auth-page">
      <div className="auth-glow" aria-hidden="true" />
      <header className="auth-top">
        <div className="auth-brand">
          <div className="auth-mark">
            <img src={teamMark} alt="" />
          </div>
          <div>
            <div className="auth-brand-name">{i18t("NILGOON")}</div>
            <div className="auth-brand-sub">{i18t("Swimmer monitoring")}</div>
          </div>
        </div>
        <LanguageSwitch compact className="auth-lang" />
      </header>
      <main className="auth-single">
        <section className="auth-card auth-setup">
          <div className="auth-view">
            <div className="auth-badge warn">{i18t("Setup required")}</div>
            <h2>{i18t("Connect Supabase to enable accounts")}</h2>
            <p className="auth-sub">{i18t("This build has no authentication backend configured, so login and registration are intentionally disabled — NILGOON never fakes a login. Add the two public Supabase values and rebuild to activate accounts.")}</p>
            <ol className="auth-steps">
              <li>{i18t("Create a free project at")}{' '}<strong>{i18t("supabase.com")}</strong>.
              </li>
              <li>{i18t("In")}{' '}<strong>{i18t("SQL Editor")}</strong>{i18t(", run")} <code>{i18t("supabase/schema.sql")}</code>{' '}{i18t("from the repository (creates tables, RLS policies and the signup trigger).")}</li>
              <li>{i18t("In")}{' '}<strong>{i18t("Project Settings → API")}</strong>{i18t(", copy the")} <strong>{i18t("Project URL")}</strong> {i18t("and")}{' '}
                <strong>{i18t("anon public key")}</strong>.
              </li>
              <li>{i18t("Add them as")}{' '}<code>{i18t("VITE_SUPABASE_URL")}</code> {i18t("and")} <code>{i18t("VITE_SUPABASE_ANON_KEY")}</code> {i18t("in")}{' '}
                <code>{i18t(".env.local")}</code>{i18t(", then run")} <code>{i18t("npm run build")}</code>.
              </li>
              <li>{i18t("In")}{' '}<strong>{i18t("Authentication → URL Configuration")}</strong>{i18t(", add your site URL (and localhost) to Redirect URLs so email verification and password reset links return here.")}</li>
            </ol>
            <p className="auth-foot-note">{i18t("Only the public anon key belongs in the frontend. Never put a service-role key in this project.")}</p>
          </div>
        </section>
      </main>
    </div>;
}
export { isSupabaseConfigured };
