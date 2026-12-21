import { useMemo, useState } from "react";
import {
  Archive, CalendarClock, Check, Download, Folder, Grid2X2, LayoutTemplate,
  List, ListChecks, MoreHorizontal, NotebookPen, Pin, Plus, Search, Settings2,
} from "lucide-react";
import { Button } from "../../components/ui/index.js";
import { Dialog, IconButton } from "../../design/Controls.jsx";
import { NOTE_STATUSES } from "../../constants.js";
import { getNoteProjectIds } from "../../services/noteRelationsService.js";
import { relTime } from "../../utils.js";
import { Cover, NoteMark, noteCover } from "./Cover.jsx";
import { exportNoteMarkdown, foldNote, noteDay, plainNote } from "./model.js";
import OverviewDialog from "./OverviewDialog.jsx";
import FiltersDialog from "./FiltersDialog.jsx";
import "./notes.css";

export default function NotesLibrary({
  notes,
  projects,
  tags = [],
  onOpen,
  onCreate,
  onBlank,
  canEdit,
  prefs,
  savePrefs,
  onAction,
  notesLoadError,
  onRetry,
  orphanDrafts,
  onRestore,
  onDismiss,
  getChecklist,
  onChecklist,
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("active");
  const [project, setProject] = useState("all");
  const [status, setStatus] = useState("all");
  const [tag, setTag] = useState("all");
  const [sort, setSort] = useState("updated");
  const [period, setPeriod] = useState("all");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [menu, setMenu] = useState(null);
  const [overviewOpen, setOverviewOpen] = useState(false);
  const [overviewTab, setOverviewTab] = useState("steps");

  const filterCount = [project, status, tag, period].filter((v) => v !== "all").length + (filter === "pinned" ? 1 : 0);

  const tagOptions = useMemo(() => {
    const byKey = new Map();
    for (const t of tags || []) {
      if (t?.name) byKey.set(foldNote(t.name), t);
    }
    for (const n of notes) {
      for (const name of n.tags || []) {
        if (name && !byKey.has(foldNote(name))) {
          byKey.set(foldNote(name), { id: name, name, color: "var(--zt-action)" });
        }
      }
    }
    return [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name, "cs"));
  }, [tags, notes]);

  const active = notes.filter((n) => !n.archived);
  const reviewCount = active.filter((n) => prefs.review?.[n.id] && prefs.review[n.id] <= noteDay()).length;

  const rows = useMemo(() => {
    const startToday = new Date();
    startToday.setHours(0, 0, 0, 0);
    const startWeek = new Date(startToday);
    startWeek.setDate(startWeek.getDate() - 6);
    const q = foldNote(query.trim());

    return notes
      .filter((n) => {
        if (filter === "archive") return n.archived;
        if (n.archived) return false;
        if (filter === "pinned" && !n.pinned) return false;
        if (filter === "review" && !prefs.review?.[n.id]) return false;
        if (project === "none" && getNoteProjectIds(n).length > 0) return false;
        if (project !== "all" && project !== "none" && !getNoteProjectIds(n).includes(project)) return false;
        if (status !== "all" && n.status !== status) return false;
        if (tag !== "all" && !(n.tags || []).some((t) => foldNote(t) === foldNote(tag))) return false;
        if (period === "today" && n.updatedAt < startToday.getTime()) return false;
        if (period === "week" && n.updatedAt < startWeek.getTime()) return false;
        if (q) {
          const hay = foldNote([
            n.title,
            plainNote(n.content),
            ...(n.tags || []),
            ...projects.filter((p) => getNoteProjectIds(n).includes(p.id)).map((p) => p.name),
          ].join(" "));
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (filter === "review") return String(prefs.review[a.id]).localeCompare(String(prefs.review[b.id]));
        if (sort === "title") return (a.title || "").localeCompare(b.title || "", "cs");
        if (sort === "created") return b.createdAt - a.createdAt;
        return b.updatedAt - a.updatedAt;
      });
  }, [notes, projects, query, filter, project, status, tag, period, sort, prefs.review]);

  const pinned = filter === "active" ? rows.filter((n) => n.pinned) : [];
  const remaining = filter === "active" ? rows.filter((n) => !n.pinned) : rows;
  const projectName = (n) => projects.find((p) => p.id === n.primaryProjectId)?.name;

  const card = (n, featured = false) => {
    const cover = noteCover(n, prefs);
    const info = NOTE_STATUSES[n.status] || NOTE_STATUSES.draft;
    const checks = getChecklist?.(n) || [];
    const completed = checks.filter(item => item.checked).length;
    return (
      <article className={`nl-card ${featured ? "nl-featured" : ""}`} key={n.id}>
        {featured && <Cover color={cover.color} />}
        <button type="button" role="button" className="nl-open" onClick={() => onOpen(n.id)}>
          <div className="nl-card-title">
            <NoteMark note={n} cover={cover} />
            <strong title={n.title}>{n.title || "Bez názvu"}</strong>
          </div>
          {!featured && (checks.length >= 2 ? <div className="nl-card-checks">{checks.slice(0, 2).map(item => <div key={item.index} className={item.checked ? "is-done" : ""}><i>{item.checked && <Check size={10}/>}</i><span>{item.text}</span></div>)}</div> : <p>{plainNote(n.content) || "Prázdná poznámka"}</p>)}
          <div className="nl-card-meta">
            <span className="nl-status"><i style={{ background: info.color }} />{info.label}</span>
            {projectName(n) ? <span><Folder size={13} /><span>{projectName(n)}</span></span> : <span>{"Bez projektu"}</span>}
            {checks.length >= 2 ? <small className="nl-card-progress"><i><b style={{width: `${completed / checks.length * 100}%`}}/></i>{completed}/{checks.length}</small> : <small>{prefs.review?.[n.id] ? `Revize ${prefs.review[n.id]}` : n.updatedAt ? relTime(n.updatedAt) : ""}</small>}
          </div>
          {!featured && n.tags?.length > 0 && (
            <div className="nl-tags">
              {n.tags.slice(0, 3).map((t) => <span key={t} title={t} style={{"--note-tag": tagOptions.find(tag => foldNote(tag.name) === foldNote(t))?.color || "var(--zt-muted)"}}>{t}</span>)}
              {n.tags.length > 3 && <span>+{n.tags.length - 3}</span>}
            </div>
          )}
        </button>
        {canEdit && featured && <IconButton className="nl-pin-icon" label={`Odepnout · ${n.title || "Bez názvu"}`} icon={Pin} onClick={() => onAction("pin", n)}/>}
        {canEdit && (
          <IconButton
            className="nl-menu-icon"
            label={`Možnosti · ${n.title || "Bez názvu"}`}
            icon={MoreHorizontal}
            onClick={() => setMenu(n.id)}
          />
        )}
      </article>
    );
  };

  const menuNote = notes.find((n) => n.id === menu);
  const showMenuAction = (action) => {
    setMenu(null);
    onAction(action, menuNote);
  };

  return (
    <main className={`nl-library${prefs.titlePosition === "below" ? " nl-title-below" : ""}`}>
      <header className="nl-heading">
        <h1>Poznámky <small>{active.length}</small></h1>
        <div>
          <Button
            variant="secondary"
            className="nl-overview-btn"
            aria-label="Přehled poznámek"
            onClick={() => { setOverviewTab(reviewCount > 0 ? "reviews" : "steps"); setOverviewOpen(true); }}
          >
            <ListChecks size={16} aria-hidden="true" />
            <span>Přehled</span>
            {reviewCount > 0 && <b className="nl-due-badge">{reviewCount}</b>}
          </Button>
          <IconButton
            label="Archiv"
            icon={Archive}
            aria-pressed={filter === "archive"}
            onClick={() => setFilter(filter === "archive" ? "active" : "archive")}
          />
          {canEdit && (
            <Button className="nl-templates" variant="secondary" onClick={onCreate} aria-label="Šablony" title="Šablony">
              <LayoutTemplate size={16} /><span>Šablony</span>
            </Button>
          )}
          {canEdit && (
            <Button className="nl-new" onClick={onBlank} aria-label="Nová poznámka" title="Nová poznámka">
              <Plus size={16} /><span>Nová<span> poznámka</span></span>
            </Button>
          )}
        </div>
      </header>

      {notesLoadError && (
        <div className="nl-notice nl-error" role="alert">
          <strong>{notes.length ? "Poznámky se nepodařilo obnovit — zobrazuji naposledy načtený seznam." : "Poznámky se nepodařilo načíst"}</strong>
          <Button variant="secondary" onClick={onRetry}>Zkusit načíst znovu</Button>
        </div>
      )}

      {orphanDrafts.length > 0 && (
        <div className="nl-notice">
          <strong>Nalezen neuložený koncept ({orphanDrafts.length})</strong>
          {orphanDrafts.map((d) => (
            <div key={d.id}>
              <span>{d.title || "Nepojmenovaný koncept"}</span>
              <Button disabled={!canEdit} onClick={() => onRestore(d)}>Obnovit koncept</Button>
              <Button variant="secondary" onClick={() => onDismiss(d)}>Zahodit</Button>
            </div>
          ))}
        </div>
      )}

      <div className="nl-toolbar">
        <label className="nl-search">
          <Search size={17} />
          <input
            aria-label="Hledat v poznámkách"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Hledat…"
          />
        </label>
        <Button
          variant="secondary"
          aria-expanded={filtersOpen}
          aria-pressed={filtersOpen || filterCount > 0}
          aria-label="Filtry"
          onClick={() => setFiltersOpen(true)}
        >
          <Settings2 size={16} /> Filtry{filterCount > 0 && ` · ${filterCount}`}
        </Button>
        <div className="nl-view">
          <IconButton label="Galerie" icon={Grid2X2} aria-pressed={prefs.layout === "grid"} onClick={() => savePrefs({ ...prefs, layout: "grid" })} />
          <IconButton label="Seznam" icon={List} aria-pressed={prefs.layout === "list"} onClick={() => savePrefs({ ...prefs, layout: "list" })} />
        </div>
      </div>

      {filter !== "active" && (
        <div className="nl-section-title">
          <h2>{filter === "archive" ? "Archiv" : filter === "pinned" ? "Připnuté" : "K revizi"}</h2>
          <Button variant="secondary" onClick={() => setFilter("active")}>Všechny poznámky</Button>
        </div>
      )}

      {pinned.length > 0 && (
        <>
          <h2 className="nl-section-title"><Pin size={16} /> Připnuté <small>{pinned.length}</small></h2>
          <div className="nl-pinned">{pinned.map((n) => card(n, true))}</div>
        </>
      )}

      {filter === "active" && (
        <div className="nl-section-title">
          <h2>{pinned.length ? "Další poznámky" : "Všechny poznámky"}</h2>
          <button type="button" className="nl-link" onClick={() => { setOverviewTab("reviews"); setOverviewOpen(true); }}>
            <CalendarClock size={15} /> K revizi {reviewCount || ""}
          </button>
        </div>
      )}

      {remaining.length > 0 && (
        <div className={`nl-grid ${prefs.layout === "list" ? "nl-list" : ""}`}>
          {remaining.map((n) => card(n))}
        </div>
      )}

      {!rows.length && !notesLoadError && (
        <div className="nl-empty">
          <NotebookPen size={34} />
          <strong>{query ? "Nic nenalezeno" : "Žádné poznámky"}</strong>
          {canEdit && filter === "active" && !query && <Button onClick={onCreate}>Vytvořit poznámku</Button>}
        </div>
      )}

      {menuNote && (
        <Dialog open title="Možnosti poznámky" onClose={() => setMenu(null)}>
          <div className="nl-dialog-actions">
            <strong>{menuNote.title || "Bez názvu"}</strong>
            <Button variant="secondary" onClick={() => showMenuAction("pin")}>
              <Pin size={16} />{menuNote.pinned ? "Odepnout" : "Připnout"}
            </Button>
            <Button variant="secondary" onClick={() => showMenuAction("archive")}>
              <Archive size={16} />{menuNote.archived ? "Obnovit z archivu" : "Archivovat"}
            </Button>
            <Button variant="secondary" onClick={() => showMenuAction("duplicate")}>Duplikovat</Button>
            <Button variant="secondary" onClick={() => { exportNoteMarkdown(menuNote); setMenu(null); }}>
              <Download size={16} /> Exportovat jako Markdown (.md)
            </Button>
            <Button variant="secondary" onClick={() => showMenuAction("template")}>Uložit jako šablonu</Button>
            <Button variant="danger" onClick={() => showMenuAction("delete")}>Smazat</Button>
          </div>
        </Dialog>
      )}

      {filtersOpen && <FiltersDialog
        open={filtersOpen}
        values={{ filter, project, status, tag, period, sort }}
        projects={projects}
        tagOptions={tagOptions}
        onApply={(next) => {
          setFilter(next.filter);
          setProject(next.project);
          setStatus(next.status);
          setTag(next.tag);
          setPeriod(next.period);
          setSort(next.sort);
        }}
        onClose={() => setFiltersOpen(false)}
      />}

      {overviewOpen && <OverviewDialog
        open={overviewOpen}
        initialTab={overviewTab}
        notes={notes}
        prefs={prefs}
        canEdit={canEdit}
        getChecklist={getChecklist}
        onChecklist={onChecklist}
        onOpenNote={onOpen}
        onClose={() => setOverviewOpen(false)}
      />}
    </main>
  );
}
