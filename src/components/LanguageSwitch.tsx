import { useSyncExternalStore } from 'react';
import { LANGUAGES, type Lang } from '../lib/i18n/core';
import { getLang, setLang, subscribeLang } from '../lib/i18n/store';
import { IconLanguage } from './icons';

/**
 * Compact language selector. Each option is shown in its own native name
 * (English / فارسی) — never translated — and applies instantly.
 * With an `onChange` it is controlled by the caller (signed-in Settings saves
 * the choice to the account); without it, it switches the language locally.
 */
export function LanguageSwitch({
  value,
  onChange,
  compact = false,
  className = '',
}: {
  value?: Lang;
  onChange?: (lang: Lang) => void;
  /** Icon-only button that toggles between the two languages (used in the top bar). */
  compact?: boolean;
  className?: string;
}) {
  const stored = useSyncExternalStore(subscribeLang, getLang, getLang);
  const active = value ?? stored;

  if (compact) {
    const next: Lang = active === 'fa' ? 'en' : 'fa';
    const target = LANGUAGES.find((l) => l.code === next) ?? LANGUAGES[0];
    return (
      <button
        type="button"
        className={`btn btn-ghost btn-sm lang-toggle ${className}`.trim()}
        onClick={() => (onChange ? onChange(next) : setLang(next))}
        aria-label={`Change language to ${target.englishName}`}
        title={`${target.englishName} (${target.nativeName})`}
      >
        <IconLanguage size={15} />
        <span>{target.nativeName}</span>
      </button>
    );
  }

  return (
    <div className={`lang-switch ${className}`.trim()} role="group" aria-label="Language">
      {LANGUAGES.map((l) => {
        const selected = active === l.code;
        return (
          <button
            key={l.code}
            type="button"
            className={`btn btn-sm lang-option ${selected ? 'btn-primary' : 'btn-ghost'}`}
            aria-pressed={selected}
            lang={l.code === 'fa' ? 'fa-IR' : 'en'}
            dir={l.dir}
            onClick={() => {
              if (selected) return;
              if (onChange) onChange(l.code);
              else setLang(l.code);
            }}
          >
            {l.nativeName}
          </button>
        );
      })}
    </div>
  );
}
