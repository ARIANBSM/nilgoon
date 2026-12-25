/* Language store shared by React components and plain modules (utils, scoring).
   Kept free of React imports so Node unit tests can load it directly. */
import {
  applyDocumentLang,
  DEFAULT_LANG,
  isLang,
  readStoredLang,
  writeStoredLang,
  type Lang,
} from './core';
import { en } from './en';
import { fa } from './fa';

/** Translation packs kept in their own files: one per language. */
export const PACKS: Record<Lang, Record<string, string>> = { en, fa };

let current: Lang = readStoredLang();
const listeners = new Set<() => void>();

export function getLang(): Lang {
  return current;
}

/** Switch language instantly (no reload) and persist it on this device. */
export function setLang(lang: Lang): void {
  const next = isLang(lang) ? lang : DEFAULT_LANG;
  if (typeof localStorage !== 'undefined') writeStoredLang(next);
  if (typeof document !== 'undefined') applyDocumentLang(next, document);
  if (next === current) return;
  current = next;
  listeners.forEach((fn) => fn());
}

/**
 * Adopt the language saved on a signed-in account after sign-in. With
 * `persist` it is also cached on the device for the next visit.
 */
export function adoptAccountLang(lang: Lang, opts?: { persist?: boolean }): void {
  const next = isLang(lang) ? lang : DEFAULT_LANG;
  if (opts?.persist && typeof localStorage !== 'undefined') writeStoredLang(next);
  if (typeof document !== 'undefined') applyDocumentLang(next, document);
  if (next === current) return;
  current = next;
  listeners.forEach((fn) => fn());
}

export function subscribeLang(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Plain (non-React) translation for the active language. */
export function t(text: string, vars?: Record<string, string | number>): string {
  if (current === 'en') return interpolate(text, vars);
  const hit = PACKS.fa[text];
  return interpolate(hit !== undefined && hit !== '' ? hit : text, vars);
}

function interpolate(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (m, key: string) => (key in vars ? String(vars[key]) : m));
}
