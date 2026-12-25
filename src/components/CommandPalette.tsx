import { useLang } from "../lib/i18n/react";
import { t as i18t } from "../lib/i18n/store";
import { useEffect, useMemo, useRef, useState } from 'react';
import { sessionTypeLabel } from '../lib/workoutCategories';
import type { NilgoonData, MorningCheck } from '../lib/types';
import type { Route } from '../lib/nav';
import { NAV } from '../lib/nav';
import { fmtShort, fmtLong, relativeDay, isCheckLocked } from '../lib/utils';
import { fullBackupJson, download, stamp } from '../lib/export';
import { IconSearch, IconClose, IconArrowRight } from './icons';
type Item = {
  id: string;
  group: string;
  label: string;
  hint?: string;
  glyph?: string;
  /** Extra hidden keywords (dates, notes) that still match the query. */
  search?: string;
  run: () => void;
};

/** Keyboard-first command palette: pages, quick actions and your own records. */
export function CommandPalette({
  open,
  onClose,
  route,
  onNavigate,
  theme,
  onToggleTheme,
  onOpenCheck,
  data,
  onEditCheck,
  onSignOut
}: {
  open: boolean;
  onClose: () => void;
  route: Route;
  onNavigate: (r: Route) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onOpenCheck: () => void;
  data: NilgoonData;
  onEditCheck: (c: MorningCheck) => void;
  onSignOut?: () => void;
}) {
  const lang = useLang();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActive(0);
    const t = setTimeout(() => inputRef.current?.focus(), 30);
    return () => clearTimeout(t);
  }, [open]);
  const items = useMemo<Item[]>(() => {
    const close = () => onClose();
    const pages: Item[] = NAV.map(n => ({
      id: `page-${n.key}`,
      group: i18t('Pages'),
      label: n.label,
      hint: n.key === route ? i18t('Current page') : i18t('Open {page}', { page: n.label }),
      glyph: '↗',
      run: () => {
        onNavigate(n.key);
        close();
      }
    }));
    const actions: Item[] = [{
      id: 'action-check',
      group: i18t('Actions'),
      label: i18t('Morning Check-In'),
      hint: (() => {
        const t = data.checks.find(c => c.date === new Date().toISOString().slice(0, 10));
        if (!t) return i18t('Start today’s check');
        return isCheckLocked(t) ? i18t('View today’s check') : i18t('Edit today’s check');
      })(),
      glyph: '＋',
      run: () => {
        onOpenCheck();
        close();
      }
    }, {
      id: 'action-theme',
      group: i18t('Actions'),
      label: theme === 'dark' ? i18t('Switch to light theme') : i18t('Switch to dark theme'),
      hint: i18t('Appearance'),
      glyph: '◐',
      run: () => {
        onToggleTheme();
        close();
      }
    }, {
      id: 'action-export',
      group: i18t('Actions'),
      label: i18t('Export full backup'),
      hint: i18t('Download all data as JSON'),
      glyph: '↓',
      run: () => {
        download(`nilgoon-backup-${stamp()}.json`, fullBackupJson(data), 'application/json');
        close();
      }
    }, {
      id: 'action-methods',
      group: i18t('Actions'),
      label: i18t('How scores are calculated'),
      hint: i18t('Open Methodology'),
      glyph: '≡',
      run: () => {
        onNavigate('methodology');
        close();
      }
    }, ...(onSignOut ? [{
      id: 'action-signout',
      group: i18t('Actions'),
      label: i18t('Log out'),
      hint: i18t('Sign out on this device'),
      glyph: '⎋',
      run: () => {
        close();
        onSignOut();
      }
    }] : [])];
    const q = query.trim().toLowerCase();
    const match = (s: string) => !q || q.split(/\s+/).every(t => s.toLowerCase().includes(t));
    const checks: Item[] = data.checks.flatMap(c => {
      const label = i18t('Morning Check · {date}', { date: fmtShort(c.date) });
      const hint = i18t('Sleep {h} h · edit entry', { h: (c.sleepDurationMin / 60).toFixed(1) });
      return [{
        id: `check-${c.id}`,
        group: i18t('Your check-ins'),
        label,
        hint,
        search: `${fmtLong(c.date)} ${c.notes ?? ''} ${relativeDay(c.date)}`,
        glyph: '☑',
        run: () => {
          onEditCheck(c);
          close();
        }
      }];
    });
    const sessions: Item[] = data.sessions.flatMap(s => {
      const label = `${i18t(sessionTypeLabel(s))} · ${fmtShort(s.date)}`;
      const hint = i18t('{n} min · RPE {rpe} · edit in Training', { n: s.durationMin, rpe: s.rpe });
      return [{
        id: `session-${s.id}`,
        group: i18t('Your sessions'),
        label,
        hint,
        search: s.notes ?? '',
        glyph: '◈',
        run: () => {
          onNavigate('training');
          close();
        }
      }];
    });
    const all = [...pages, ...actions, ...checks, ...sessions];
    const filtered = q ? all.filter(i => match(`${i.label} ${i.hint ?? ''} ${i.search ?? ''}`)) : all;
    const seen: Record<string, number> = {};
    return filtered.filter(i => {
      const n = seen[i.group] = (seen[i.group] ?? 0) + 1;
      if (i.group === i18t('Your check-ins')) return n <= 8;
      if (i.group === i18t('Your sessions')) return n <= 4;
      return true;
    });
  }, [lang, query, data.checks, data.sessions, route, theme, onClose, onNavigate, onOpenCheck, onToggleTheme, onEditCheck]);
  useEffect(() => {
    if (active >= items.length) setActive(0);
  }, [items.length, active]);
  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.querySelector<HTMLElement>(`[data-idx="${active}"]`);
    el?.scrollIntoView({
      block: 'nearest'
    });
  }, [active, open]);
  if (!open) return null;
  const groups: {
    name: string;
    items: {
      item: Item;
      idx: number;
    }[];
  }[] = [];
  items.forEach((item, idx) => {
    const g = groups.find(x => x.name === item.group);
    if (g) g.items.push({
      item,
      idx
    });else groups.push({
      name: item.group,
      items: [{
        item,
        idx
      }]
    });
  });
  return <div className="cmdk-overlay" onMouseDown={e => {
    if (e.target === e.currentTarget) onClose();
  }}>
      <div className="cmdk" role="dialog" aria-modal="true" aria-label={i18t("Search NILGOON")}>
        <div className="cmdk-input-row">
          <IconSearch size={18} />
          <input ref={inputRef} value={query} onChange={e => {
          setQuery(e.target.value);
          setActive(0);
        }} placeholder={i18t("Search pages, actions, check-ins…")} aria-label={i18t("Search pages, actions and check-ins")} aria-controls="cmdk-results" aria-activedescendant={items[active] ? `cmdk-opt-${items[active].id}` : undefined} autoComplete="off" spellCheck={false} onKeyDown={e => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActive(a => items.length ? (a + 1) % items.length : 0);
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive(a => items.length ? (a - 1 + items.length) % items.length : 0);
          } else if (e.key === 'Enter') {
            e.preventDefault();
            items[active]?.run();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            onClose();
          }
        }} />
          <button className="cmdk-esc" onClick={onClose} aria-label={i18t("Close search")}>
            <IconClose size={14} />{' '}{i18t("Esc")}</button>
        </div>

        <div className="cmdk-results" id="cmdk-results" role="listbox" ref={listRef}>
          {items.length === 0 ? <div className="cmdk-empty">
              <div className="cmdk-empty-title">{i18t("No matches")}</div>
              <div className="cmdk-empty-sub">{i18t("Try “history”, “sleep”, “training” or a date like “dec 12”.")}</div>
            </div> : groups.map(g => <div key={g.name} className="cmdk-group">
                <div className="cmdk-group-title">{g.name}</div>
                {g.items.map(({
            item,
            idx
          }) => <button key={item.id} id={`cmdk-opt-${item.id}`} data-idx={idx} role="option" aria-selected={idx === active} className={`cmdk-item ${idx === active ? 'active' : ''}`} onMouseEnter={() => setActive(idx)} onClick={() => item.run()}>
                    <span className="cmdk-glyph" aria-hidden="true">
                      {item.glyph ?? '→'}
                    </span>
                    <span className="cmdk-text">
                      <span className="cmdk-label">{item.label}</span>
                      {item.hint && <span className="cmdk-hint">{item.hint}</span>}
                    </span>
                    <IconArrowRight size={14} />
                  </button>)}
              </div>)}
        </div>

        <div className="cmdk-foot">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd>{' '}{i18t("navigate")}</span>
          <span>
            <kbd>↵</kbd>{' '}{i18t("select")}</span>
          <span>
            <kbd>{i18t("esc")}</kbd>{' '}{i18t("close")}</span>
        </div>
      </div>
    </div>;
}
