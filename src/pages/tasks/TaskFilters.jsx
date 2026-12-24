// Okna Filtry a zobrazení, Zobrazení (telefon), Možnosti úkolu a Hromadná úprava.
import { useState } from "react";
import {
  AlertCircle, ArrowUp, ArrowUpDown, CalendarCheck, CalendarDays, CalendarOff, CheckSquare, CircleDot, Clock, Copy, Flag, Folder, Inbox, Layers, ListChecks,
  Maximize2, Search, Sparkles, Star, Sun, Tag, Timer, Trash2, User, Users, X,
} from "lucide-react";
import { Dialog, Field, IconButton, SegmentedControl, Select, Switch } from "../../design/Controls.jsx";
import { ActionList, ChoiceTiles } from "../../design/Choices.jsx";
import { Button } from "../../components/ui/index.js";
import { ProjectGlyph, priorityOptions, statusOptions } from "../../components/pickers/pickers.jsx";
import { columns, defaults, oldGroups } from "./collection.js";

const muted = "var(--zt-muted)";
const dateOptions = [
  { value: "all", label: "Kdykoliv", icon: <CalendarDays /> }, { value: "today", label: "Dnes", icon: <Sun /> }, { value: "soon", label: "Do tří dnů", icon: <Clock /> },
  { value: "week", label: "Do týdne", icon: <CalendarDays /> }, { value: "overdue", label: "Po termínu", icon: <AlertCircle />, color: "var(--zt-danger)" },
  { value: "no-date", label: "Bez termínu", icon: <CalendarOff />, color: muted },
];
const minuteOptions = [["all", "Libovolný"], ["15", "Do 15 min"], ["30", "Do 30 min"], ["60", "Do 1 hodiny"], ["120", "Do 2 hodin"]].map(([value, label]) => ({ value, label, icon: <Timer /> }));
const sortOptions = [["default", "Co teď"], ["newest", "Naposledy upravené"], ["title", "Název"], ...Object.entries(columns)].map(([value, label]) => ({ value, label, icon: <ArrowUpDown /> }));

function filterOptions({ projects, tags, workspaceMembers }) {
  return {
    status: [
      { value: "active", label: "Aktivní", icon: <Layers />, color: "var(--zt-action)" }, { value: "today", label: "Dnes", icon: <Sun /> }, { value: "all", label: "Vše i s hotovými", icon: <Layers /> },
      ...statusOptions,
    ],
    priority: [{ value: "all", label: "Všechny", icon: <Flag /> }, ...priorityOptions.map((o) => ({ ...o, value: o.value || "none" }))],
    project: [{ value: "all", label: "Všechny", icon: <Folder /> }, { value: "inbox", label: "Bez projektu", icon: <Inbox />, color: muted }, ...projects.map((p) => ({ value: p.id, label: p.name, icon: <ProjectGlyph project={p} size={16} /> }))],
    person: [{ value: "all", label: "Všichni", icon: <Users /> }, { value: "none", label: "Nepřiřazeno", icon: <User />, color: muted }, ...workspaceMembers.map((m) => ({ value: m.userId, label: m.displayName || m.email || "Člen prostoru", icon: <User /> }))],
    tag: [{ value: "all", label: "Všechny", icon: <Tag /> }, ...tags.map((t) => ({ value: t.id, label: t.name, dot: t.color || "var(--zt-action)" }))],
    date: dateOptions,
  };
}
// Slovy, co je právě vyfiltrované. Stav ukazují záložky.
export function filterSummary(app, filter) {
  const options = { ...filterOptions(app), minutes: minuteOptions };
  return [
    app.search && `„${app.search}“`,
    ...["priority", "project", "person", "tag", "date", "minutes"].filter((k) => filter[k] !== defaults[k])
      .map((k) => options[k].find((o) => o.value === filter[k])?.label || ""),
    filter.stale && "Čekám alespoň tři dny",
  ].filter(Boolean);
}
const names = { status: "Stav", priority: "Priorita", project: "Projekt", person: "Řešitel", tag: "Štítek", date: "Termín" };

function SavedViews({ prefs, save, app, current, onOpen }) {
  const [name, setName] = useState("");
  const saved = prefs.saved || [];
  let old = [];
  try { old = JSON.parse(localStorage.getItem("zentero:saved-views:v1")) || []; } catch { /* nic k převzetí */ }
  const compatible = (Array.isArray(old) ? old : []).filter((v) => v?.label
    && (!v.projectFilter || ["all", "inbox"].includes(v.projectFilter) || app.projects.some((p) => p.id === v.projectFilter))
    && (!v.tagFilter || v.tagFilter === "all" || app.tags.some((t) => t.id === v.tagFilter)));
  const importOld = () => {
    const views = compatible.map((v) => ({ title: v.label, view: "list", filter: {
      ...defaults, status: v.statusFilter === "wait" ? "waiting" : v.statusFilter || "active", priority: v.priorityFilter || "all", project: v.projectFilter || "all",
      tag: v.tagFilter || "all", date: v.dateFilter || "all", sort: v.sortBy || "default",
    } }));
    save({ imported: true, saved: [...saved, ...views.filter((v) => !saved.some((x) => x.title === v.title))] });
  };
  return (
    <>
      <div className="tc-fm-group-label">Uložit aktuální pohled</div>
      <form className="tc-fm-save-row" onSubmit={(e) => { e.preventDefault(); const title = name.trim(); if (title) save({ saved: [{ title, ...current }, ...saved.filter((v) => v.title !== title)].slice(0, 12) }); setName(""); }}>
        <input className="tc-fm-input" placeholder="Název pohledu…" aria-label="Název pohledu" value={name} onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="tc-fm-save-btn" disabled={!name.trim()}>Uložit</button>
      </form>
      {compatible.length > 0 && !prefs.imported && <button type="button" className="tc-fm-ai" onClick={importOld}>Převzít původní pohledy · {compatible.length}</button>}
      <div className="tc-fm-group-label">Tvoje pohledy</div>
      {saved.length ? (
        <div className="tc-fm-list">
          {saved.map((v) => (
            <div key={v.title} className="tc-fm-list-row">
              <button type="button" className="tc-fm-saved-open" onClick={() => onOpen(v)}>{v.title}</button>
              <IconButton icon={X} label="Odstranit pohled" onClick={() => save({ saved: saved.filter((x) => x !== v) })} />
            </div>
          ))}
        </div>
      ) : <p className="tc-fm-empty">Zatím nemáš uložené žádné pohledy.</p>}
    </>
  );
}

export function FiltersWindow({ app, prefs, save, filter, setFilter, view, by, order, count, onReset, onClose }) {
  const [tab, setTab] = useState("filters");
  const options = filterOptions(app);
  return (
    <Dialog open title="Filtry a zobrazení" onClose={onClose} footer={<>
      <Button variant="secondary" onClick={onReset}>Vymazat filtry</Button>
      <Button onClick={onClose}>Zobrazit · {count}</Button>
    </>}>
      <div className="tc-fm">
        <SegmentedControl label="Sekce filtrů" value={tab} onChange={setTab}
          options={[{ value: "filters", label: "Filtry" }, { value: "view", label: "Zobrazení" }, { value: "saved", label: "Pohledy" }]} />
        <div className="tc-fm-body">
          {tab === "filters" && <>
            <label className="zt-search">
              <Search aria-hidden="true" />
              <input type="search" placeholder="Hledat v úkolech…" aria-label="Hledat v úkolech" value={app.search} onChange={(e) => app.setSearch(e.target.value)} />
            </label>
            <div className="tc-fields">
              {Object.keys(names).map((key) => (
                <Field key={key} label={names[key]}><Select value={filter[key]} options={options[key]} onChange={(v) => setFilter({ ...filter, [key]: v })} /></Field>
              ))}
            </div>
            <Field label="Dostupný čas"><Select value={filter.minutes} options={minuteOptions} onChange={(minutes) => setFilter({ ...filter, minutes })} /></Field>
            <Switch checked={!!filter.stale} onChange={(stale) => setFilter({ ...filter, stale })}>Čekám alespoň tři dny od poslední změny</Switch>
            {app.canEditContent && <button type="button" className="tc-fm-ai" onClick={() => { onClose(); window.dispatchEvent(new CustomEvent("openAiTriage")); }}><Sparkles size={14} aria-hidden="true" /><span>Roztřídit s AI</span></button>}
          </>}
          {tab === "view" && <>
            <Field label="Řazení"><Select value={filter.sort.replace(/^-/, "")} options={sortOptions} onChange={(sort) => setFilter({ ...filter, sort })} /></Field>
            <div className="tc-fm-group-label">Pořadí sloupců tabulky</div>
            <div className="tc-fm-list">
              {order.map((key, i) => (
                <div className="tc-fm-list-row" key={key}>
                  <span>{columns[key]}</span>
                  <IconButton icon={ArrowUp} label={"Posunout výš · " + columns[key]} disabled={!i}
                    onClick={() => { const next = [...order]; next.splice(i, 1); next.splice(i - 1, 0, key); save({ order: next }); }} />
                </div>
              ))}
            </div>
          </>}
          {tab === "saved" && <SavedViews {...{ prefs, save, app }} current={{ filter, view, by }} onOpen={(v) => {
            const { group, ...rest } = v.filter || {};
            const known = v.by || oldGroups[group];
            setFilter({ ...defaults, ...rest });
            save({ view: v.view, ...(known ? { by: { ...prefs.by, [v.view]: known } } : {}) });
            onClose();
          }} />}
        </div>
      </div>
    </Dialog>
  );
}

export const groupOptions = [
  { value: "when", label: "Kdy", icon: <CalendarDays /> }, { value: "state", label: "Stav", icon: <CircleDot /> },
  { value: "project", label: "Projekt", icon: <Layers /> }, { value: "priority", label: "Priorita", icon: <Flag /> },
];
export function ViewWindow({ phone, views, view, by, onView, onBy, onSelect, onClose }) {
  return (
    <Dialog open title={phone ? "Zobrazení" : "Seskupit podle"} onClose={onClose}>
      {phone && <ChoiceTiles label="Zobrazení" value={view} options={views} onChange={onView} />}
      {view !== "table" && <>
        {phone && <div className="tc-fm-group-label mu-gap">Seskupit podle</div>}
        <ChoiceTiles label="Seskupit podle" value={by} options={groupOptions} onChange={onBy} />
      </>}
      {phone && onSelect && <ActionList actions={[{ label: "Vybrat více úkolů", icon: CheckSquare, onClick: onSelect }]} />}
    </Dialog>
  );
}

const fields = [["plan", "Naplánovat", CalendarCheck], ["status", "Stav", CircleDot], ["priority", "Priorita", Flag], ["date", "Termín", CalendarDays], ["estimate", "Odhad", Timer], ["project", "Projekt", Folder], ["person", "Řešitel", User]];
export function OptionsWindow({ task, count, onAsk, onFull, onTop, onCopy, onClose, children }) {
  return (
    <Dialog open title={task ? "Možnosti úkolu" : "Hromadná úprava"} subtitle={task ? task.title : "Vybráno " + count} onClose={onClose}>
      <ActionList actions={[
        task && { label: "Otevřít celý detail", icon: Maximize2, onClick: onFull },
        task && { label: task.starred ? "Odebrat z Top" : "Přidat do Top", icon: Star, onClick: onTop },
        task && { label: "Duplikovat", icon: Copy, onClick: onCopy },
        ...fields.map(([key, label, icon]) => ({ label, icon, more: true, onClick: () => onAsk(key) })),
        task && { label: "Štítky", icon: Tag, more: true, onClick: () => onAsk("tags") },
        task && { label: "Podúkoly", icon: ListChecks, more: true, onClick: () => onAsk("steps") },
        { label: "Přesunout do koše", icon: Trash2, danger: true, onClick: () => onAsk("remove") },
      ]} />
      {children}
    </Dialog>
  );
}
