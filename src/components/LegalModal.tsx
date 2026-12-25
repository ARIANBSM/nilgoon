import { useLang } from "../lib/i18n/react";
import { t as i18t } from "../lib/i18n/store";
import { IconClose } from './icons';
const TERMS = [['Use of NILGOON', 'NILGOON is a training-monitoring aid for swimmers. It provides decision support, not medical advice, diagnosis or treatment. Always follow your coach and clinician.'], ['Your account', 'You are responsible for the accuracy of the information you enter and for keeping your login details private. One account is for one person.'], ['Your data', 'Morning checks, training reports and profile details you save are stored in your private account and are only accessible to you while signed in.'], ['Acceptable use', 'Do not attempt to access other users’ records, disrupt the service, or upload unlawful content.'], ['Changes', 'These terms may be updated as the platform evolves. Continued use after an update means you accept the revised terms.']];
const PRIVACY = [['What we collect', 'Your name, email address, and the swimming data you choose to enter: morning check-ins, training sessions, profile details and display preferences (theme, motion, units and interface language).'], ['Why we collect it', 'Only to provide your account, calculate your readiness and performance scores, and sync your history across your devices.'], ['Where it is stored', 'In your private Supabase account database with row-level security. Passwords are never stored by NILGOON and are handled by Supabase Auth. Your language choice, when picked in Settings, is saved in your account settings; before signing in it is kept only on this device (localStorage) so the interface opens in your language. The Persian interface font (Vazirmatn) is bundled with the app; the Latin interface fonts load from the Google Fonts stylesheet.'], ['Who can see it', 'Only you. Database policies restrict every record to the signed-in account that created it. NILGOON does not sell or share your data.'], ['Your choices', 'You can export all records as CSV/JSON, delete individual entries, or delete your entire account from the Profile page. Deleting your account removes its records.'], ['Contact', 'For privacy questions, contact the NILGOON team through the address used to create your account.']];

/** Concise Terms of Use / Privacy Policy sheet. */
export function LegalModal({
  kind,
  onClose
}: {
  kind: 'terms' | 'privacy' | null;
  onClose: () => void;
}) {
  useLang();
  if (!kind) return null;
  const title = kind === 'terms' ? i18t('Terms of Use') : i18t('Privacy Policy');
  const sections = kind === 'terms' ? TERMS : PRIVACY;
  return <div className="overlay" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className="modal legal-modal" role="dialog" aria-modal="true" aria-labelledby="legal-title">
        <div className="modal-head">
          <div>
            <h2 id="legal-title">{title}</h2>
            <div className="sub">{i18t("NILGOON — swimmer performance & monitoring")}</div>
          </div>
          <button className="icon-btn" style={{
          marginInlineStart: 'auto'
        }} onClick={onClose} aria-label={i18t("Close")}>
            <IconClose size={16} />
          </button>
        </div>
        <div className="modal-body legal-body">
          {sections.map(([h, body]) => <section key={h}>
              <h4>{i18t(h)}</h4>
              <p>{i18t(body)}</p>
            </section>)}
          <p className="legal-foot">{i18t("Last updated: December 2026")}</p>
        </div>
        <div className="modal-foot">
          <div className="spacer" />
          <button className="btn btn-primary" onClick={onClose}>{i18t("Close")}</button>
        </div>
      </div>
    </div>;
}
