import { useState } from "react";
import { CalendarClock, ChevronRight, History, ListChecks, Undo2 } from "lucide-react";
import { Dialog } from "../../design/Controls.jsx";
import { NoteMark, noteCover } from "./Cover.jsx";
import { noteDay } from "./model.js";

/** Přehled poznámek (1:1 s preview): Kroky, K revizi, Nedávné. */
export default function OverviewDialog({
  open,
  initialTab = "steps",
  notes,
  prefs,
  canEdit,
  getChecklist,
  onChecklist,
  onOpenNote,
  onClose,
}) {
  const [tab, setTab] = useState(initialTab);
  const [showDone, setShowDone] = useState(false);
  const [lastDone, setLastDone] = useState(null);

  if (!open) return null;

  const today = noteDay();
  const active = notes.filter((n) => !n.archived);
  const groups = active
    .map((note) => ({ note, items: getChecklist?.(note) || [] }))
    .filter((g) => g.items.length > 0);

  const totalSteps = groups.reduce((sum, g) => sum + g.items.length, 0);
  const openSteps = groups.reduce((sum, g) => sum + g.items.filter((i) => !i.checked).length, 0);
  const doneSteps = totalSteps - openSteps;
  const visibleGroups = groups
    .map((g) => ({ note: g.note, items: g.items.filter((i) => showDone || !i.checked) }))
    .filter((g) => g.items.length > 0);

  const reviews = active
    .filter((n) => prefs.review?.[n.id])
    .sort((a, b) => String(prefs.review[a.id]).localeCompare(String(prefs.review[b.id])));

  const recent = (prefs.recent || [])
    .map((id) => active.find((n) => n.id === id))
    .filter(Boolean)
    .slice(0, 10);

  const handleToggle = (note, item) => {
    const nextChecked = !item.checked;
    onChecklist?.(note, item, nextChecked);
    setLastDone(nextChecked ? { note, item } : null);
  };

  return (
    <Dialog open title="Přehled poznámek" onClose={onClose}>
      <div className="nl-hub">
        <div className="nl-hub-tabs" role="tablist" aria-label="Přehled poznámek">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "steps"}
            aria-pressed={tab === "steps"}
            onClick={() => { setTab("steps"); setLastDone(null); }}
          >
            <ListChecks size={16} aria-hidden="true" />
            <span>Kroky <b>{openSteps}</b></span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "reviews"}
            aria-pressed={tab === "reviews"}
            onClick={() => { setTab("reviews"); setLastDone(null); }}
          >
            <CalendarClock size={16} aria-hidden="true" />
            <span>K revizi <b>{reviews.length}</b></span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "recent"}
            aria-pressed={tab === "recent"}
            onClick={() => { setTab("recent"); setLastDone(null); }}
          >
            <History size={16} aria-hidden="true" />
            <span>Nedávné <b>{recent.length}</b></span>
          </button>
        </div>

        {tab === "steps" && (
          <div className="nl-hub-body">
            {totalSteps > 0 ? (
              <>
                <div className="nl-progress-card">
                  <div className="nl-progress-head">
                    <strong>Hotovo {doneSteps} z {totalSteps}</strong>
                    <button type="button" className="nl-link" onClick={() => setShowDone((v) => !v)}>
                      {showDone ? "Jen zbývající" : "Včetně hotových"}
                    </button>
                  </div>
                  <div className="nl-progress-track" aria-hidden="true">
                    <i style={{ width: `${Math.round((doneSteps / Math.max(1, totalSteps)) * 100)}%` }} />
                  </div>
                </div>

                {lastDone && (
                  <div className="nl-undo-bar" role="status">
                    <span>Zaškrtnuto v poznámce</span>
                    <button
                      type="button"
                      className="nl-link"
                      onClick={() => {
                        onChecklist?.(lastDone.note, lastDone.item, false);
                        setLastDone(null);
                      }}
                    >
                      <Undo2 size={14} /> Vrátit zpět
                    </button>
                  </div>
                )}

                {visibleGroups.length > 0 ? (
                  visibleGroups.map(({ note, items }) => (
                    <div className="nl-step-group" key={note.id}>
                      <button
                        type="button"
                        className="nl-note-row-btn"
                        onClick={() => { onClose(); onOpenNote(note.id); }}
                      >
                        <NoteMark note={note} cover={noteCover(note, prefs)} />
                        <span className="nl-note-row-text">{note.title || "Bez názvu"}</span>
                        <ChevronRight size={16} aria-hidden="true" />
                      </button>
                      <div className="nl-step-list">
                        {items.map((item) => (
                          <label className={`nl-check-row ${item.checked ? "is-done" : ""}`} key={`${note.id}:${item.index}`}>
                            <input
                              type="checkbox"
                              aria-label={`${item.checked ? "Obnovit" : "Dokončit"} ${item.text}`}
                              disabled={!canEdit || note.hasUnsavedContent}
                              checked={item.checked}
                              onChange={() => handleToggle(note, item)}
                            />
                            <span>{item.text || "Krok bez textu"}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="nl-muted-empty">Všechny kroky jsou splněné.</p>
                )}
              </>
            ) : (
              <p className="nl-muted-empty">V poznámkách zatím nejsou žádné kontrolní seznamy.</p>
            )}
          </div>
        )}

        {tab === "reviews" && (
          <div className="nl-hub-body">
            {reviews.length > 0 ? (
              reviews.map((n) => {
                const due = prefs.review[n.id];
                const isDue = due <= today;
                return (
                  <button
                    key={n.id}
                    type="button"
                    className="nl-note-row-btn"
                    onClick={() => { onClose(); onOpenNote(n.id); }}
                  >
                    <NoteMark note={n} cover={noteCover(n, prefs)} />
                    <span className="nl-note-row-text">
                      <strong>{n.title || "Bez názvu"}</strong>
                      <small className={isDue ? "is-due" : ""}>
                        {due < today ? `Po termínu · ${due}` : due === today ? "Dnes k revizi" : `Revize ${due}`}
                      </small>
                    </span>
                    <ChevronRight size={16} aria-hidden="true" />
                  </button>
                );
              })
            ) : (
              <p className="nl-muted-empty">Žádná poznámka nemá naplánovanou revizi. Datum nastavíš v editoru přes „Vrátit se“.</p>
            )}
          </div>
        )}

        {tab === "recent" && (
          <div className="nl-hub-body">
            {recent.length > 0 ? (
              recent.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  className="nl-note-row-btn"
                  onClick={() => { onClose(); onOpenNote(n.id); }}
                >
                  <NoteMark note={n} cover={noteCover(n, prefs)} />
                  <span className="nl-note-row-text">{n.title || "Bez názvu"}</span>
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              ))
            ) : (
              <p className="nl-muted-empty">Zatím jsi neotevřel žádnou poznámku.</p>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
