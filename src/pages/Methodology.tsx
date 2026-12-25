import { useLang } from "../lib/i18n/react";
import { t as i18t } from "../lib/i18n/store";
import { Card, CardHead } from '../components/ui';
const SECTIONS = [{
  title: '1 · What NILGOON computes',
  body: `Six scores, all on a 0–100 scale where higher is better:
· Sleep — duration vs your personal need, quality, continuity
· Fatigue — inverted perceived fatigue, adjusted for your baseline
· Stress — inverted perceived stress, adjusted for your baseline
· Wellness — Hooper-informed mix of wellness, mood, motivation, soreness, fatigue
· Recovery — sleep + fatigue + soreness + RHR/HRV vs baseline, penalised for a hard previous day
· Overall readiness — weighted composite, scaled by yesterday's training load

Readiness is decision support. It is not a clinical measurement and it is not a substitute for a coach or physician.`
}, {
  title: '2 · Subjective scales',
  body: `Fatigue, stress, soreness, mood, motivation and general wellness use a 1–10 scale.
Sleep quality and sleep disturbance use a 1–5 scale.

Normalisation (higher = better):
· "10 is worst" items → (10 − rating) / 9 × 100
· "10 is best" items  → (rating − 1) / 9 × 100
· "5 is worst" items  → (5 − rating) / 4 × 100
· "5 is best" items   → (rating − 1) / 4 × 100`
}, {
  title: '3 · Sleep score',
  body: `Sleep = 0.45·duration + 0.35·quality + 0.20·continuity

Duration is graded against your own sleep need (default 8 h, editable in Profile):
· inside 93%–115% of need → 100
· below the band → −20 points per hour short
· above the band → −12 points per hour long

Continuity uses sleep disturbance, so a long night broken by three wake-ups does not score as a perfect night.`
}, {
  title: '4 · Personal baselines (why heart rate is not a fixed threshold)',
  body: `Resting HR and HRV are never compared with population cut-offs like "60 bpm is good". A junior, a tapering swimmer and an athlete with a naturally high RHR all get fair treatment because the comparison is against their own history.

· Window: rolling 28 days, ending the day before the scored day (a value never contributes to its own baseline)
· Minimum: 5 prior samples, otherwise the metric is excluded
· Baseline = mean and standard deviation of that window
· SD floors: 2 bpm for RHR, 1 ms for HRV — prevents a very stable history from exploding into extreme z-scores

RHR:  z = (today − mean) / SD ;  score = 82 − 27·z
HRV:  z = (today − mean) / SD ;  score = 82 + 24·z when above baseline, 82 + 30·z when below

An average morning scores 82 (Normal). One SD lower RHR adds ~27 points; one SD higher RHR removes ~27. HRV drops are penalised slightly harder than rises are rewarded.`
}, {
  title: '5 · Fatigue and stress',
  body: `Base score = (10 − rating) / 9 × 100
If a personal baseline exists:  score = base − min(25, max(0, z)·8)
where z = (rating − baseline mean) / baseline SD.

This means rating "4" is not automatically good: if your normal is 2, a 4 is a meaningful deviation and is docked accordingly.`
}, {
  title: '6 · Wellness',
  body: `Wellness = 0.30·general wellness + 0.20·mood + 0.20·motivation
         + 0.20·inverted soreness + 0.10·inverted fatigue

The item set follows the Hooper Index tradition (sleep quality, stress, fatigue, muscle soreness), extended with mood, motivation and a general wellness anchor — the combination most commonly used in athlete-monitoring studies.`
}, {
  title: '7 · Recovery',
  body: `Recovery = 0.30·sleep + 0.20·fatigue + 0.15·soreness
         + 0.20·RHR-vs-baseline + 0.15·HRV-vs-baseline

· Missing RHR/HRV (measurement or baseline) removes that weight and renormalises the rest
· If yesterday's session load exceeded 1.3× your chronic daily average, up to 8 points are removed
  (residual fatigue after a hard day is expected, not a fault)`
}, {
  title: '8 · Overall readiness',
  body: `Readiness = 0.30·sleep + 0.30·recovery + 0.15·fatigue + 0.10·stress + 0.15·wellness

Training-load factor:
· ratio = yesterday's session load ÷ chronic daily load (28-day average)
· factor = clamp(1 − 0.04·(ratio − 1), 0.92, 1) when ratio > 1
· readiness × factor

So a big day yesterday can shave at most 8% off readiness, and only once there are at least five training days of history.

Status bands:
· 80–100 Good — green
· 65–79 Normal — blue
· 45–64 Moderate — yellow
· 0–44 Needs attention — red`
}, {
  title: '9 · Missing data policy',
  body: `Missing data is never treated as zero.

· Each composite checks the share of intended weight that is actually available
· Below 60% coverage the score is reported as null → "Insufficient data"
· Between 60% and 100% the score is marked "partial" internally and shown normally
· Charts draw gaps where no entry exists — lines are never interpolated across missing days

This is deliberately conservative: a plausible-looking number built from missing inputs would be worse than no number.`
}, {
  title: '10 · Training load',
  body: `Session load (AU) = duration (min) × session RPE (1–10)

This is the session-RPE method (Foster et al.) — the most widely used internal-load model in team and individual sport monitoring.

· Daily load = sum of session loads that day
· 7-day and 28-day rolling totals
· Acute:chronic ratio = (7-day load ÷ 7) ÷ (28-day load ÷ 28)
  · > 1.5 → elevated strain flag
  · < 0.8 → taper or reduced availability
· Requires at least 5 training days of history before it is reported`
}, {
  title: '11 · Scientific grounding and limitations',
  body: `Methods are modelled on published athlete-monitoring practice:
· Hooper & Mackinnon (1995) wellness questionnaire and the Hooper Index
· Session-RPE load (Foster et al., 2001)
· HRV-guided training literature (rMSSD, rolling baseline + SWC-style deviation)
· Athlete self-report monitoring reviews (e.g. Saw et al., 2016)
· Acute:chronic workload ratio literature (Gabbett) — used as a flag only

Limitations, stated plainly:
· Weights are practitioner-style defaults, not individually validated coefficients
· Scores are relative indicators — they do not predict performance or injury for an individual
· HRV is only meaningful with consistent measurement conditions (same device, same time, similar posture)
· No clinical thresholds are applied; persistent poor scores warrant a conversation with a coach or doctor`
}];
export function Methodology() {
  useLang();
  return <>
      <div className="page-head">
        <div>
          <h1>{i18t("Methodology")}</h1>
          <p>{i18t("Full transparency on every formula NILGOON uses. Nothing is hidden, and nothing is invented per-day.")}</p>
        </div>
      </div>

      <div className="grid" style={{
      gap: 16
    }}>
        {SECTIONS.map(s => <Card key={s.title}>
            <CardHead title={i18t(s.title)} />
            <div className="formula">{i18t(s.body)}</div>
          </Card>)}
      </div>

      <Card style={{
      marginTop: 16
    }}>
        <CardHead title={i18t("Data & privacy")} />
        <div className="formula">{i18t(`Storage: Supabase Postgres, one row per record, scoped to your account by row-level security; your interface language is saved with your account settings
Local storage: the painted theme and the interface language ("nilgoon.lang.v1") stay on this device; the legacy "nilgoon.data.v1" store holds only pre-account records offered for import
Transmission: Supabase Auth + REST over HTTPS; no analytics, ads or third-party trackers (Google Fonts stylesheet for the Latin interface fonts; the Persian font Vazirmatn is bundled with the app)
Export: CSV (checks, sessions) and JSON full backup
Deletion: per-entry within 10 minutes of submitting, or "Delete all stored records" in Profile`)}</div>
      </Card>
    </>;
}
