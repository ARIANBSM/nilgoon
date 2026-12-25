import { useLang } from "../../lib/i18n/react";
import { t as i18t } from "../../lib/i18n/store";
import { useState } from 'react';
import type { ReactNode } from 'react';
import type { OwnerPage, OwnerRoute } from '../../lib/ownerNav';
import { OWNER_NAV, OWNER_TITLES, ownerHash } from '../../lib/ownerNav';
import { fmtLong, todayISO } from '../../lib/utils';
import { IconMenu, IconClose, IconMoon, IconSun, IconArrowRight, IconShield } from '../icons';
import { LanguageSwitch } from '../LanguageSwitch';
import teamMark from '../../assets/nilgoon-mark.png';
export function OwnerShell({
  route,
  navigate,
  email,
  name,
  theme,
  onToggleTheme,
  onSignOut,
  onOpenSwimmerApp,
  children
}: {
  route: OwnerRoute;
  navigate: (hash: string) => void;
  email: string;
  name: string;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onSignOut: () => void;
  onOpenSwimmerApp: () => void;
  children: ReactNode;
}) {
  useLang();
  const [open, setOpen] = useState(false);
  const go = (page: OwnerPage) => {
    setOpen(false);
    navigate(ownerHash(page));
  };
  return <div className="coach-app owner-shell">
      <aside className={`coach-side${open ? ' open' : ''}`} aria-label={i18t("Owner navigation")}>
        <div className="coach-brand">
          <div className="brand-mark owner-mark">
            <img src={teamMark} alt={i18t("NILGOON team logo")} />
          </div>
          <div>
            <div className="brand-name">{i18t("NILGOON")}</div>
            <div className="brand-sub">{i18t("Owner control panel")}</div>
          </div>
          <button className="coach-side-close" onClick={() => setOpen(false)} aria-label={i18t("Close menu")} type="button">
            <IconClose size={18} />
          </button>
        </div>

        <nav className="coach-nav">
          {OWNER_NAV.map(n => {
          const Icon = n.icon;
          return <button key={n.page} type="button" className={`coach-nav-item${route.page === n.page ? ' active' : ''}`} onClick={() => go(n.page)} aria-current={route.page === n.page ? 'page' : undefined}>
                <Icon size={18} />
                <span>{n.label}</span>
              </button>;
        })}
        </nav>

        <div className="coach-side-foot">
          <div className="coach-account">
            <div className="coach-account-name">{name || i18t('Owner')}</div>
            <div className="coach-account-email" title={email}>
              {email}
            </div>
            <div className="coach-role-chip owner-chip">
              <IconShield size={11} />{' '}{i18t("Verified owner")}</div>
          </div>
          <button className="coach-side-btn" type="button" onClick={onOpenSwimmerApp}>
            <IconArrowRight size={15} />{i18t("My swimmer dashboard")}</button>
          <div className="coach-side-row">
            <button className="coach-side-btn" type="button" onClick={onToggleTheme}>
              {theme === 'light' ? <IconMoon size={15} /> : <IconSun size={15} />}
              {theme === 'light' ? i18t('Dark theme') : i18t('Light theme')}
            </button>
            <button className="coach-side-btn danger" type="button" onClick={onSignOut}>{i18t("Log out")}</button>
          </div>
        </div>
      </aside>

      {open && <div className="coach-scrim" onClick={() => setOpen(false)} aria-hidden="true" />}

      <div className="coach-main">
        <header className="coach-top">
          <button className="coach-burger" type="button" onClick={() => setOpen(true)} aria-label={i18t("Open menu")}>
            <IconMenu size={20} />
          </button>
          <div className="coach-top-titles">
            <div className="coach-top-title">{OWNER_TITLES[route.page]}</div>
            <div className="coach-top-sub">{fmtLong(todayISO())}</div>
          </div>
          <div className="coach-top-right">
            <LanguageSwitch compact className="coach-lang" />
            <span className="owner-top-tag">
              <IconShield size={12} />{' '}{i18t("Owner only")}</span>
          </div>
        </header>
        <main className="coach-page" id="owner-main">
          {children}
        </main>
      </div>
    </div>;
}
