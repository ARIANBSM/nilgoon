import { useMemo, useState } from 'react';
import type { CoachActions, CoachDataset } from '../../lib/coachTypes';
import type { AthleteSummary } from '../../lib/coachInsights';
import { Modal } from '../../components/coach/bits';
import { coachHash } from '../../lib/coachNav';
import { IconPlus, IconTrash, IconSearch } from '../../components/icons';

export function Notes({
  summaries,
  data,
  actions,
}: {
  summaries: AthleteSummary[];
  data: CoachDataset;
  actions: CoachActions;
}) {
  const [q, setQ] = useState('');
  const [swimmer, setSwimmer] = useState('all');
  const [modal, setModal] = useState<{ id?: string; athleteId: string; title: string; body: string } | null>(null);

  const nameOf = (id: string) => summaries.find((s) => s.id === id)?.name ?? 'Swimmer (disconnected)';

  const notes = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return data.notes.filter((n) => {
      if (swimmer !== 'all' && n.athlete_id !== swimmer) return false;
      if (needle && !`${n.title} ${n.body} ${nameOf(n.athlete_id)}`.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [data.notes, q, swimmer, summaries]); // eslint-disable-line react-hooks/exhaustive-deps

  const openNew = () => setModal({ athleteId: swimmer !== 'all' ? swimmer : summaries[0]?.id ?? '', title: '', body: '' });

  return (
    <>
      <div className="c-head">
        <div>
          <h1>Coach notes</h1>
          <p>
            Private observations for your own swimmers. Notes never change an athlete’s Morning Check-in or Readiness
            Score, and athletes cannot see them.
          </p>
        </div>
        <div className="c-head-right">
          <button className="btn btn-primary btn-sm" type="button" onClick={openNew} disabled={!summaries.length}>
            <IconPlus size={14} /> New note
          </button>
        </div>
      </div>

      <div className="c-panel">
        <div className="c-toolbar">
          <div className="c-search">
            <IconSearch size={15} />
            <input
              type="search"
              placeholder="Search notes…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Search notes"
            />
          </div>
          <select className="c-select" value={swimmer} onChange={(e) => setSwimmer(e.target.value)} aria-label="Filter by swimmer">
            <option value="all">All swimmers</option>
            {summaries.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            {notes.length} note{notes.length === 1 ? '' : 's'}
          </span>
        </div>

        {notes.length === 0 ? (
          <div className="c-empty">
            <h3>No notes yet</h3>
            <p>Capture a private note on any connected swimmer — it will also appear on their profile.</p>
          </div>
        ) : (
          <div className="alert-list">
            {notes.map((n) => (
              <article className="note-card" key={n.id}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <h3>{n.title}</h3>
                  <button
                    className="btn btn-ghost btn-sm"
                    type="button"
                    onClick={() => actions.navigate(coachHash('athlete', n.athlete_id))}
                    style={{ marginLeft: 'auto' }}
                  >
                    {nameOf(n.athlete_id)}
                  </button>
                </div>
                {n.body && <div className="body">{n.body}</div>}
                <div className="meta">
                  <span>Created {new Date(n.created_at).toLocaleDateString()}</span>
                  <span>Updated {new Date(n.updated_at).toLocaleDateString()}</span>
                  <span className="actions">
                    <button
                      className="btn btn-ghost btn-sm"
                      type="button"
                      onClick={() => setModal({ id: n.id, athleteId: n.athlete_id, title: n.title, body: n.body })}
                    >
                      Edit
                    </button>
                    <button
                      className="btn btn-danger btn-sm"
                      type="button"
                      onClick={() => window.confirm('Delete this note?') && actions.deleteNote(n.id)}
                      aria-label={`Delete note ${n.title}`}
                    >
                      <IconTrash size={13} />
                    </button>
                  </span>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {modal && (
        <Modal
          title={modal.id ? 'Edit note' : 'New coach note'}
          sub="Private to you (and platform administrators for support)."
          onClose={() => setModal(null)}
          footer={
            <>
              <button className="btn btn-ghost" type="button" onClick={() => setModal(null)}>
                Cancel
              </button>
              <div className="spacer" />
              <button
                className="btn btn-primary"
                type="button"
                disabled={!modal.title.trim() || !modal.athleteId}
                onClick={async () => {
                  const ok = await actions.saveNote({
                    id: modal.id,
                    athleteId: modal.athleteId,
                    title: modal.title,
                    body: modal.body,
                  });
                  if (ok) setModal(null);
                }}
              >
                Save note
              </button>
            </>
          }
        >
          {!modal.id && (
            <div className="field">
              <label htmlFor="note-swimmer">Swimmer</label>
              <select
                id="note-swimmer"
                className="c-select"
                style={{ width: '100%' }}
                value={modal.athleteId}
                onChange={(e) => setModal({ ...modal, athleteId: e.target.value })}
              >
                {summaries.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="field">
            <label htmlFor="notes-title">Title</label>
            <input
              id="notes-title"
              value={modal.title}
              maxLength={120}
              onChange={(e) => setModal({ ...modal, title: e.target.value })}
              placeholder="Short summary"
            />
          </div>
          <div className="field">
            <label htmlFor="notes-body">Note</label>
            <textarea
              id="notes-body"
              className="c-input"
              value={modal.body}
              onChange={(e) => setModal({ ...modal, body: e.target.value })}
              placeholder="What did you notice? What was agreed?"
            />
          </div>
        </Modal>
      )}
    </>
  );
}
