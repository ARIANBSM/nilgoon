import { useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { makeTranslator, type Lang, type Translator } from './core';
import { getLang, PACKS, subscribeLang } from './store';

export { LANGUAGES, DEFAULT_LANG, dirFor, localeFor, isLang, langMeta } from './core';

/** Hook: active language; the component re-renders instantly on switch. */
export function useLang(): Lang {
  return useSyncExternalStore(subscribeLang, getLang, getLang);
}

/** Hook: translator for the active language (`t('English source')`). */
export function useT(): Translator {
  const lang = useLang();
  return makeTranslator(lang, PACKS[lang] ?? {});
}

/**
 * Render a translated string as JSX. Interpolation values may be React nodes
 * (inline <strong>, links…):
 *   <T k="Device has {c} checks and {s} sessions" vars={{ c: <strong>3</strong>, s: <strong>2</strong> }} />
 * Translation files use {c} / {s} in the same sentence.
 */
export function translateNode(
  text: string,
  lang: Lang,
  vars?: Record<string, ReactNode>,
  t?: Translator,
): ReactNode {
  const template = t ? t(text) : (lang === 'en' ? text : (PACKS[lang][text] ?? text));
  if (!vars) return template;
  const parts: ReactNode[] = [];
  const re = /\{(\w+)\}/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let key = 0;
  while ((m = re.exec(template))) {
    if (m.index > last) parts.push(template.slice(last, m.index));
    const name = m[1];
    parts.push(name in vars ? vars[name] : m[0]);
    last = m.index + m[0].length;
    key += 1;
  }
  if (last < template.length) parts.push(template.slice(last));
  if (parts.length === 1) return parts[0];
  return parts.map((p, i) => <span key={i}>{p}</span>);
}

/** Inline translated text that re-renders when the language changes. */
export function T({
  k,
  vars,
  as,
  className,
}: {
  k: string;
  vars?: Record<string, ReactNode>;
  as?: 'span' | 'strong' | 'em' | 'small';
  className?: string;
}) {
  const lang = useLang();
  const t = useT();
  const node = translateNode(k, lang, vars, t);
  if (!as) return <>{node}</>;
  const Tag = as;
  return <Tag className={className}>{node}</Tag>;
}
