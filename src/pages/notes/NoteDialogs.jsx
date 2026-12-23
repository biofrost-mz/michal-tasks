import { useState } from "react";
import { Archive, CalendarClock, ChevronRight, Copy, Download, CodeXml, LayoutTemplate, Link2, Pin, Search, Trash2 } from "lucide-react";
import { Button } from "../../components/ui/index.js";
import { Dialog, Field, Select } from "../../design/Controls.jsx";
import TagsPickerSheet from "../../components/task-drawer/TagsPickerSheet.jsx";
import { ProjectGlyph } from "../../components/pickers/pickers.jsx";
import { NOTE_STATUSES } from "../../constants.js";
import { getNoteProjectIds, getNoteTaskIds } from "../../services/noteRelationsService.js";
import { Cover, hues, marks, NoteMark, noteCover } from "./Cover.jsx";
import { downloadNote } from "../../components/notes/noteDownload.js";
import { foldNote, noteDay, noteWordCount, relatedNotes, wordsLabel } from "./model.js";

function addDaysKey(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return noteDay(d);
}

/** Editor modál: Vrátit se, Souvislosti, Vzhled, Historie verzí (1:1 s preview). */
export default function NoteDialogs({
  kind,
  note,
  notes,
  projects = [],
  tasks = [],
  onCreateTag,
  onAction,
  tags = [],
  prefs,
  savePrefs,
  canEdit,
  onUpdateNote,
  onClose,
  onOpenNote,
  onRestoreVersion,
}) {
  const [linkQuery, setLinkQuery] = useState("");
  const [tagsOpen, setTagsOpen] = useState(false);

  if (!note || !kind) return null;

  const selId = note.id;
  const cover = noteCover(note, prefs);
  const titles = {
    review: "Vrátit se k poznámce",
    links: "Souvislosti",
    cover: "Vzhled poznámky",
    versions: "Historie verzí",
    properties: "Vlastnosti",
    menu: "Možnosti poznámky",
  };

  const manualLinks = prefs.links?.[selId] || [];
  const suggested = kind === "links" ? relatedNotes(note, notes, manualLinks) : [];
  const suggestedIds = new Set(suggested.map((s) => s.note.id));
  const otherNotes =
    kind === "links"
      ? notes
          .filter((n) => n.id !== selId && !n.archived)
          .filter((n) => !linkQuery.trim() || foldNote(n.title || "").includes(foldNote(linkQuery.trim())))
          .sort((a, b) => Number(manualLinks.includes(b.id)) - Number(manualLinks.includes(a.id)))
      : [];

  const toggleManualLink = (otherId) => {
    const next = { ...(prefs.links || {}) };
    const isLinked = (next[selId] || []).includes(otherId);
    const update = (from, to) => {
      next[from] = isLinked
        ? (next[from] || []).filter((x) => x !== to)
        : [...new Set([...(next[from] || []), to])];
    };
    update(selId, otherId);
    update(otherId, selId);
    savePrefs({ ...prefs, links: next });
  };

  const versions = prefs.versions?.[selId] || [];

  return (
    <Dialog
      open
      title={titles[kind] || "Možnosti"}
      onClose={onClose}
      footer={<Button onClick={onClose}>Hotovo</Button>}
    >
      <div className="nl-dialog-actions">
        {kind === "menu" && <div className="nl-action-menu">
          <button type="button" onClick={()=>onAction("source")}><CodeXml size={17}/> HTML kód</button>
          <button type="button" onClick={()=>{downloadNote(note,"html");onClose();}}><Download size={17}/> Stáhnout HTML</button>
          <button type="button" onClick={()=>{downloadNote(note,"md");onClose();}}><Download size={17}/> Stáhnout Markdown</button>
          {canEdit && <><button type="button" onClick={()=>onAction("pin")}><Pin size={17}/>{note.pinned ? "Odepnout" : "Připnout"}</button><button type="button" onClick={()=>onAction("duplicate")}><Copy size={17}/> Duplikovat</button><button type="button" onClick={()=>onAction("template")}><LayoutTemplate size={17}/> Uložit jako šablonu</button><button type="button" onClick={()=>onAction("archive")}><Archive size={17}/>{note.archived ? "Obnovit z archivu" : "Archivovat"}</button><button type="button" className="nl-danger" onClick={()=>onAction("delete")}><Trash2 size={17}/> Smazat poznámku</button></>}
        </div>}
        {kind === "review" && (
          <>
            <div className="nl-quick-dates">
              <Button variant="secondary" onClick={() => savePrefs({ ...prefs, review: { ...prefs.review, [selId]: noteDay() } })}>
                <CalendarClock size={15} /> Dnes
              </Button>
              <Button variant="secondary" onClick={() => savePrefs({ ...prefs, review: { ...prefs.review, [selId]: addDaysKey(1) } })}>
                Zítra
              </Button>
              <Button variant="secondary" onClick={() => savePrefs({ ...prefs, review: { ...prefs.review, [selId]: addDaysKey(7) } })}>
                Za týden
              </Button>
            </div>
            <Field label="Datum revize">
              <input
                type="date"
                className="detail-input"
                value={prefs.review?.[selId] || ""}
                onChange={(e) => savePrefs({ ...prefs, review: { ...prefs.review, [selId]: e.target.value } })}
              />
            </Field>
            {prefs.review?.[selId] && (
              <Button variant="secondary" onClick={() => savePrefs({ ...prefs, review: { ...prefs.review, [selId]: "" } })}>
                Zrušit termín
              </Button>
            )}
            <small className="nl-hint">Osobní připomenutí zobrazené v Přehledu poznámek (bez notifikací).</small>
          </>
        )}

        {kind === "links" && (
          <>
            {suggested.length > 0 && (
              <div className="nl-link-section">
                <h3>Automatické návrhy</h3>
                {suggested.slice(0, 6).map(({ note: rel, reasons }) => (
                  <div className="nl-link-row" key={rel.id}>
                    <button
                      type="button"
                      className="nl-note-row-btn"
                      onClick={() => { onClose(); onOpenNote?.(rel.id); }}
                    >
                      <NoteMark note={rel} cover={noteCover(rel, prefs)} />
                      <span className="nl-note-row-text">
                        <strong>{rel.title || "Bez názvu"}</strong>
                        <small>{reasons.join(" · ")}</small>
                      </span>
                      <ChevronRight size={15} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="nl-link-section">
              <h3><Link2 size={14} aria-hidden="true" /> Ruční propojení</h3>
              <label className="nl-search">
                <Search size={15} aria-hidden="true" />
                <input
                  value={linkQuery}
                  onChange={(e) => setLinkQuery(e.target.value)}
                  placeholder="Hledat poznámku…"
                  aria-label="Hledat poznámku k propojení"
                />
              </label>
              <div className="nl-link-checks">
                {otherNotes.map((n) => (
                  <label key={n.id} className="nl-checkbox-row">
                    <input
                      type="checkbox"
                      aria-label={n.title || "Bez názvu"}
                      checked={manualLinks.includes(n.id)}
                      onChange={() => toggleManualLink(n.id)}
                    />
                    <span>
                      <strong>{n.title || "Bez názvu"}</strong>
                      {suggestedIds.has(n.id) && <small>Má společné vazby</small>}
                    </span>
                  </label>
                ))}
                {!otherNotes.length && <p className="nl-muted-empty">Žádná další poznámka neodpovídá.</p>}
              </div>
            </div>
          </>
        )}

        {kind === "cover" && (
          <>
            <div className={`nl-template-hero nl-cover-preview${prefs.titlePosition === "below" ? " nl-title-below" : ""}`}>
              <Cover color={cover.color} />
              <NoteMark note={note} cover={cover} />
              <strong>{note.title || "Bez názvu"}</strong>
            </div>
            <Field label="Umístění názvu" hint="Platí pro všechny poznámky v tomto prostoru.">
              <div className="nl-quick-dates" role="group" aria-label="Umístění názvu">
                {[["inline","Vedle ikony"],["below","Pod ikonou"]].map(([value,label]) => <Button key={value} aria-pressed={(prefs.titlePosition || "inline") === value} variant={(prefs.titlePosition || "inline") === value ? "primary" : "secondary"} onClick={() => savePrefs({...prefs,titlePosition:value})}>{label}</Button>)}
              </div>
            </Field>
            <Field label="Barva obálky">
              <div className="nl-colors">
                {hues.map((color, i) => (
                  <button
                    key={color}
                    type="button"
                    aria-label={`Barva obálky ${i + 1}`}
                    aria-pressed={cover.color === i}
                    style={{ background: color }}
                    onClick={() =>
                      savePrefs({
                        ...prefs,
                        covers: { ...prefs.covers, [selId]: { ...cover, color: i } },
                      })
                    }
                  />
                ))}
              </div>
            </Field>
            <Field label="Ikona">
              <div className="nl-colors">
                {Object.entries(marks).map(([key, _Glyph]) => (
                  <button
                    key={key}
                    type="button"
                    aria-label={`Ikona ${key}`}
                    aria-pressed={cover.icon === key}
                    onClick={() =>
                      savePrefs({
                        ...prefs,
                        covers: { ...prefs.covers, [selId]: { ...cover, icon: key } },
                      })
                    }
                  >
                    <_Glyph size={20} />
                  </button>
                ))}
              </div>
            </Field>
          </>
        )}

        {kind === "versions" && (
          versions.length > 0 ? (
            versions.map((v, i) => {
              const words = noteWordCount(v.content);
              return (
                <div className="nl-version" key={`${v.at}-${i}`}>
                  <strong>{v.title || "Bez názvu"}</strong>
                  <small>
                    {new Date(v.at).toLocaleString("cs-CZ")}
                    {words > 0 ? ` · ${wordsLabel(words)}${v.keep ? " · před první úpravou" : ""}` : ""}
                  </small>
                  <Button
                    variant="secondary"
                    disabled={!canEdit || note.hasUnsavedContent}
                    onClick={() => onRestoreVersion?.(v)}
                  >
                    Obnovit verzi
                  </Button>
                </div>
              );
            })
          ) : (
            <p className="nl-muted-empty">Zatím nejsou uložené předchozí verze v tomto prohlížeči.</p>
          )
        )}

        {kind === "properties" && (() => {
          const noteProjIds = getNoteProjectIds(note);
          const noteTags = Array.isArray(note.tags) ? note.tags : [];
          const noteTaskIds = getNoteTaskIds(note);
          const availableTags = [...tags, ...noteTags.filter(name => !tags.some(t => foldNote(t.name) === foldNote(name))).map(name => ({id: `note:${name}`, name}))];
          return (
            <>
              <Field label="Stav">
                <Select
                  aria-label="Stav"
                  value={note.status || "draft"}
                  disabled={!canEdit}
                  onChange={(status) => onUpdateNote?.({ status })}
                  options={Object.entries(NOTE_STATUSES).map(([value, s]) => ({ value, label: s.label }))}
                />
              </Field>
              <Field label="Osobní priorita">
                <div className="nl-priority-options" role="group" aria-label="Osobní priorita">
                  {[["none", "Bez priority"], ["low", "Nízká"], ["medium", "Střední"], ["high", "Vysoká"]].map(([value,label]) => <button key={value} type="button" data-priority={value} aria-pressed={(prefs.priorities?.[selId] || note.priority || "none") === value} disabled={!canEdit} onClick={() => savePrefs({...prefs,priorities:{...prefs.priorities,[selId]:value}})}><i/>{label}</button>)}
                </div>
              </Field>
              {projects.length > 0 && (
                <Field label="Projekty">
                  <div className="nl-quick-dates">
                    {projects.map((p) => {
                      const active = noteProjIds.includes(p.id);
                      return (
                        <Button
                          key={p.id}
                          variant={active ? "primary" : "secondary"}
                          disabled={!canEdit}
                          onClick={() => {
                            const next = active
                              ? noteProjIds.filter((id) => id !== p.id)
                              : [...noteProjIds, p.id];
                            onUpdateNote?.({
                              primaryProjectId: next[0] || null,
                              extraProjectIds: next.slice(1),
                            });
                          }}
                        >
                          <ProjectGlyph project={p} size={16} />{p.name}
                        </Button>
                      );
                    })}
                  </div>
                </Field>
              )}

              <Field label="Propojené úkoly">
                {tasks.length ? <div className="nl-link-checks">{tasks.map(task => <label key={task.id} className="nl-checkbox-row"><input type="checkbox" disabled={!canEdit} checked={noteTaskIds.includes(task.id)} onChange={() => {const next = noteTaskIds.includes(task.id) ? noteTaskIds.filter(id => id !== task.id) : [...noteTaskIds, task.id]; onUpdateNote?.({primaryTaskId:next[0] || null, extraTaskIds:next.slice(1)});}}/><span>{task.title}</span></label>)}</div> : <small className="nl-hint">V prostoru nejsou žádné úkoly.</small>}
              </Field>
              <Field label="Štítky">
                <button
                  type="button"
                  className="nl-picker-row"
                  aria-label="Vybrat štítky"
                  onClick={() => setTagsOpen(true)}
                >
                  <span className={noteTags.length ? "" : "is-empty"}>
                    {noteTags.length ? noteTags.join(", ") : "Vybrat štítky…"}
                  </span>
                  <ChevronRight size={16} aria-hidden="true" />
                </button>
              </Field>
              {tagsOpen && (
                <Dialog
                  open
                  title="Štítky"
                  subtitle={note?.title || undefined}
                  onClose={() => setTagsOpen(false)}
                >
                  <TagsPickerSheet
                    tags={availableTags}
                    selectedIds={availableTags.filter((t) => noteTags.some((nt) => foldNote(nt) === foldNote(t.name))).map((t) => t.id)}
                    canEditContent={canEdit}
                    doneLabel="Hotovo"
                    onCreateTag={onCreateTag ? async (name, color) => {await onCreateTag(name, color); if (!noteTags.some(t => foldNote(t) === foldNote(name))) onUpdateNote?.({tags:[...noteTags,name]});} : undefined}
                    onToggleTag={(id) => {
                      const tagName = availableTags.find(t => t.id === id)?.name;
                      if (!tagName || !canEdit) return;
                      const exists = noteTags.some((nt) => foldNote(nt) === foldNote(tagName));
                      onUpdateNote?.({
                        tags: exists ? noteTags.filter((nt) => foldNote(nt) !== foldNote(tagName)) : [...noteTags, tagName],
                      });
                    }}
                    onDone={() => setTagsOpen(false)}
                  />
                </Dialog>
              )}
            </>
          );
        })()}
      </div>
    </Dialog>
  );
}
