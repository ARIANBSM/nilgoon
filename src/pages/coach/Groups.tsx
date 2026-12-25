import { useLang } from "../../lib/i18n/react";
import { t as i18t } from "../../lib/i18n/store";
import { useMemo, useState } from 'react';
import type { CoachActions, CoachDataset } from '../../lib/coachTypes';
import type { AthleteSummary } from '../../lib/coachInsights';
import { groupSummary } from '../../lib/coachInsights';
import { Avatar, HealthPill } from '../../components/coach/bits';
import { coachHash } from '../../lib/coachNav';
import { fmtScore, fmtDateTime } from '../../lib/coachInsights';
import { round, todayISO } from '../../lib/utils';
import { IconPlus, IconTrash } from '../../components/icons';
export function Groups({
  summaries,
  data,
  actions
}: {
  summaries: AthleteSummary[];
  data: CoachDataset;
  actions: CoachActions;
}) {
  useLang();
  const today = todayISO();
  const [newName, setNewName] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [busy, setBusy] = useState(false);
  const ungrouped = useMemo(() => summaries.filter(s => !s.groupId), [summaries]);
  const membersOf = (gid: string) => summaries.filter(s => s.groupId === gid);
  const create = async () => {
    const name = newName.trim();
    if (!name) return;
    setBusy(true);
    await actions.addGroup(name);
    setNewName('');
    setBusy(false);
  };
  const saveRename = async (id: string) => {
    const name = editName.trim();
    if (!name) return;
    await actions.renameGroup(id, name);
    setEditing(null);
  };
  return <>
      <div className="c-head">
        <div>
          <h1>{i18t("Training groups")}</h1>
          <p>{i18t("Organise connected swimmers into squads for filtering and aggregate comparison. Group membership is only visible to you — other athletes never see it.")}</p>
        </div>
      </div>

      <section className="c-panel">
        <div className="c-panel-head" style={{
        marginBottom: 10
      }}>
          <div>
            <h2>{i18t("Create a group")}</h2>
            <div className="sub">{i18t("e.g. Beginner, Intermediate, Advanced, Competitive, Elite")}</div>
          </div>
        </div>
        <div style={{
        display: 'flex',
        gap: 8,
        flexWrap: 'wrap'
      }}>
          <input className="c-input" style={{
          maxWidth: 280
        }} value={newName} maxLength={60} onChange={e => setNewName(e.target.value)} placeholder={i18t("Group name")} aria-label={i18t("New group name")} onKeyDown={e => e.key === 'Enter' && create()} />
          <button className="btn btn-primary btn-sm" type="button" onClick={create} disabled={busy || !newName.trim()}>
            <IconPlus size={14} />{' '}{i18t("Create group")}</button>
        </div>
      </section>

      {data.groups.length === 0 ? <div className="c-empty">
          <h3>{i18t("No training groups yet")}</h3>
          <p>{i18t("Create your first group, then assign connected swimmers to it.")}</p>
        </div> : <div className="group-grid">
          {data.groups.map(g => {
        const members = membersOf(g.id);
        const stats = groupSummary(summaries, g.id, g.name, today);
        const candidates = ungrouped;
        return <section className="group-card" key={g.id}>
                <div className="group-card-head">
                  {editing === g.id ? <>
                      <input className="c-input sm" value={editName} maxLength={60} onChange={e => setEditName(e.target.value)} aria-label={i18t("Rename group")} autoFocus onKeyDown={e => e.key === 'Enter' && saveRename(g.id)} />
                      <button className="btn btn-primary btn-sm" type="button" onClick={() => saveRename(g.id)}>{i18t("Save")}</button>
                      <button className="btn btn-ghost btn-sm" type="button" onClick={() => setEditing(null)}>{i18t("Cancel")}</button>
                    </> : <>
                      <h3>{g.name}</h3>
                      <button className="btn btn-ghost btn-sm" type="button" onClick={() => {
                setEditing(g.id);
                setEditName(g.name);
              }}>{i18t("Rename")}</button>
                      <button className="btn btn-danger btn-sm" type="button" onClick={() => {
                if (window.confirm(i18t('Delete group “{name}”? Swimmers stay connected and become ungrouped.', { name: g.name }))) actions.deleteGroup(g.id);
              }} aria-label={i18t('Delete group {name}', { name: g.name })}>
                        <IconTrash size={13} />
                      </button>
                    </>}
                </div>

                <div className="group-stats">
                  <div className="group-stat">
                    <div className="k">{i18t("Swimmers")}</div>
                    <div className="v">{stats.swimmers}</div>
                  </div>
                  <div className="group-stat">
                    <div className="k">{i18t("Today")}</div>
                    <div className="v">
                      {stats.checkedInToday}/{stats.swimmers}
                    </div>
                  </div>
                  <div className="group-stat">
                    <div className="k">{i18t("Avg readiness")}</div>
                    <div className="v">{fmtScore(stats.avg7dReadiness ?? stats.avgReadiness)}</div>
                  </div>
                </div>
                <div className="c-chart-note" style={{
            padding: 0
          }}>{i18t("7-day average readiness (")}{stats.avg7dReadiness === null ? '—' : stats.avg7dReadiness}{i18t(") · 7-day completion")}{' '}
                  {stats.completion7d === null ? '—' : `${round(stats.completion7d * 100, 0)}%`} {i18t("· 7-day sleep quality")}{' '}
                  {stats.avgSleepQuality7d === null ? '—' : `${stats.avgSleepQuality7d}/5`} {i18t("· fatigue")}{' '}
                  {stats.avgFatigue7d === null ? '—' : `${stats.avgFatigue7d}/10`}
                </div>

                <div>
                  {members.length === 0 ? <div className="c-chart-note" style={{
              padding: '4px 0'
            }}>{i18t("No swimmers in this group yet.")}</div> : members.map(m => <div className="group-member" key={m.id}>
                        <Avatar name={m.name} initials={m.initials} size={26} />
                        <button className="nm" type="button" style={{
                textAlign: 'start',
                fontWeight: 600
              }} onClick={() => actions.navigate(coachHash('athlete', m.id))}>
                          {m.name}
                        </button>
                        <HealthPill health={m.health} small />
                        <button className="btn btn-ghost btn-sm" type="button" onClick={() => actions.assignGroup(m.connectionId, null)}>{i18t("Remove")}</button>
                      </div>)}
                </div>

                {candidates.length > 0 && <select className="c-select sm" value="" aria-label={i18t('Assign a swimmer to {group}', { group: g.name })} onChange={e => {
            const target = candidates.find(c => c.id === e.target.value);
            if (target) actions.assignGroup(target.connectionId, g.id);
          }}>
                    <option value="">{i18t("+ Assign swimmer…")}</option>
                    {candidates.map(c => <option key={c.id} value={c.id}>
                        {c.name}
                      </option>)}
                  </select>}
                <div className="c-chart-note" style={{
            padding: 0
          }}>{i18t("Created")}{fmtDateTime(g.created_at)}
                </div>
              </section>;
      })}
        </div>}

      <section className="c-panel">
        <div className="c-panel-head">
          <div>
            <h2>{i18t("Not in a group (")}{ungrouped.length})</h2>
            <div className="sub">{i18t("Assign these connected swimmers to a training group")}</div>
          </div>
        </div>
        {ungrouped.length === 0 ? <div className="c-empty" style={{
        padding: 20
      }}>
            {summaries.length === 0 ? i18t('No connected swimmers yet.') : i18t('Every connected swimmer is assigned to a group.')}
          </div> : <div className="c-table-wrap cardify">
            <table className="ctable responsive compact">
              <thead>
                <tr>
                  <th>{i18t("Swimmer")}</th>
                  <th>{i18t("Readiness")}</th>
                  <th>{i18t("Assign to")}</th>
                </tr>
              </thead>
              <tbody>
                {ungrouped.map(s => <tr key={s.id} className="no-hover">
                    <td className="cell-person" data-label={i18t("Swimmer")}>
                      <Avatar name={s.name} initials={s.initials} size={30} />
                      <div className="nm">{s.name}</div>
                    </td>
                    <td data-label={i18t("Readiness")}>{fmtScore(s.readiness)}</td>
                    <td data-label={i18t("Assign to")}>
                      <select className="c-select sm" value="" aria-label={i18t('Assign {name} to a group', { name: s.name })} onChange={e => e.target.value && actions.assignGroup(s.connectionId, e.target.value)} disabled={!data.groups.length}>
                        <option value="">{data.groups.length ? i18t('Choose group…') : i18t('Create a group first')}</option>
                        {data.groups.map(g => <option key={g.id} value={g.id}>
                            {g.name}
                          </option>)}
                      </select>
                    </td>
                  </tr>)}
              </tbody>
            </table>
          </div>}
      </section>
    </>;
}
