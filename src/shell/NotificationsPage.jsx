import React, { useEffect, useMemo, useState } from "react";
import {
  AlarmClock, Archive, Bell, BellOff, CalendarClock, Check, CheckCheck,
  Inbox, Layers, Mail, MailOpen, Play, Search, Settings, SquareCheck,
  UserPlus, Zap,
} from "lucide-react";
import { useApp } from "../context/AppContext.jsx";
import {
  daySection, needsAction, relativeLabel, snoozeUntil,
} from "../navigation/notifications.js";
import { useOpenNotification } from "./NotificationItem.jsx";
import { requestSettingsTab } from "../navigation/settingsTab.js";
import { useNotifications } from "./useNotifications.js";
import { useShellNavigate } from "./useShellNavigate.js";
import NotificationDetail from "./NotificationDetail.jsx";
import { ProjectGlyph } from "../components/pickers/pickers.jsx";
import { SpaceTile } from "./parts.jsx";
import { Art } from "../pages/projects/ProjectArt.jsx";
import "./notifications-preview.css";

const TABS = [
  { id: "todo", label: "Ke zpracování", short: "Čeká", icon: Inbox },
  { id: "unread", label: "Nepřečtené", short: "Nové", icon: Mail },
  { id: "all", label: "Vše", icon: Layers },
  { id: "snoozed", label: "Odložené", icon: AlarmClock },
  { id: "done", label: "Vyřízené", icon: Archive },
];

const CATEGORIES = [
  { id: "due", label: "Termíny a připomínky", icon: CalendarClock, color: "#34d399" },
  { id: "assigned", label: "Přiřazené mně", icon: UserPlus, color: "#60a5fa" },
  { id: "quick", label: "Rychlý seznam", icon: Zap, color: "#a78bfa" },
];

const ICON = { remind: AlarmClock, due: CalendarClock, assigned: UserPlus, quick: Zap };
const TONE = { remind: "gold", due: "red", assigned: "green", quick: "purple" };
const SECTION_ORDER = ["HNED", "DNES", "VČERA", "TENTO TÝDEN", "STARŠÍ"];

const fold = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** Stránka Upozornění (#notifications): 1:1 port z zentero-navigace preview na reálných datech. */
export default function NotificationsPage() {
  const navigate = useShellNavigate();
  const { workspaces, activeWorkspaceId, switchWorkspace, projects, isMobile } = useApp();
  const { items, all, unread, muted, toggleMute, update, act, now } = useNotifications();
  const openTarget = useOpenNotification(navigate);

  const [tab, setTab] = useState("todo");
  const [cat, setCat] = useState("all");
  const [query, setQuery] = useState("");
  const [bulkMode, setBulkMode] = useState(false);
  const [selected, setSelected] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [walkQueue, setWalkQueue] = useState(null);
  const [walkIndex, setWalkIndex] = useState(0);

  const ws = workspaces?.find((w) => w.id === activeWorkspaceId);
  const wsName = ws?.name || "Osobní prostor";
  const projectById = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);

  const todoList = useMemo(() => items.filter(needsAction), [items]);
  const unreadList = useMemo(() => items.filter((n) => !n.read), [items]);
  const snoozedList = useMemo(() => all.filter((n) => n.snoozedUntil > now && !n.resolved), [all, now]);
  const doneList = useMemo(() => all.filter((n) => n.resolved), [all]);

  const baseList = useMemo(() => {
    if (tab === "todo") return todoList;
    if (tab === "unread") return unreadList;
    if (tab === "snoozed") return snoozedList;
    if (tab === "done") return doneList;
    return items;
  }, [tab, todoList, unreadList, snoozedList, doneList, items]);

  const shown = useMemo(() => {
    let list = cat === "all" ? baseList : baseList.filter((n) => n.group === cat);
    const q = fold(query.trim());
    if (q) {
      list = list.filter((n) => fold([n.title, n.reason, n.meta].join(" ")).includes(q));
    }
    return list;
  }, [baseList, cat, query]);

  const grouped = useMemo(() => {
    const map = new Map();
    for (const n of shown) {
      const sec = daySection(n, now);
      if (!map.has(sec)) map.set(sec, []);
      map.get(sec).push(n);
    }
    return SECTION_ORDER.filter((sec) => map.has(sec)).map((sec) => [sec, map.get(sec)]);
  }, [shown, now]);

  const activeItem = useMemo(() => all.find((n) => n.id === activeId) || null, [all, activeId]);
  const relatedItems = useMemo(() => {
    if (!activeItem?.taskId) return [];
    return all.filter((n) => n.taskId === activeItem.taskId && n.id !== activeItem.id);
  }, [all, activeItem]);

  const breakdown = useMemo(() => {
    const counts = CATEGORIES.map((c) => ({
      id: c.id,
      label: c.label.split(" ")[0],
      color: c.color,
      count: items.filter((n) => n.group === c.id).length,
    }));
    const max = Math.max(1, ...counts.map((c) => c.count));
    return counts.map((c) => ({ ...c, pct: Math.round((c.count / max) * 100) }));
  }, [items]);

  const openDetail = (n) => {
    if (!n.read) update([n.id], { read: true });
    setWalkQueue(null);
    setActiveId(n.id);
  };

  const startWalk = () => {
    const q = (todoList.length ? todoList : items).map((n) => n.id);
    if (!q.length) return;
    setWalkQueue(q);
    setWalkIndex(0);
    setActiveId(q[0]);
  };

  const walkNext = () => {
    if (!walkQueue) return;
    const nextIdx = walkIndex + 1;
    if (nextIdx >= walkQueue.length) {
      setWalkQueue(null);
      setActiveId(null);
    } else {
      setWalkIndex(nextIdx);
      setActiveId(walkQueue[nextIdx]);
    }
  };

  const toggleSelect = (id) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  // Klávesové zkratky (Esc, J/K, E, U)
  useEffect(() => {
    const onKey = (e) => {
      const tag = e.target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "Escape") {
        setActiveId(null);
        setWalkQueue(null);
      } else if (e.key.toLowerCase() === "j" && shown.length) {
        const idx = shown.findIndex((n) => n.id === activeId);
        const next = shown[(idx + 1) % shown.length];
        if (next) setActiveId(next.id);
      } else if (e.key.toLowerCase() === "k" && shown.length) {
        const idx = shown.findIndex((n) => n.id === activeId);
        const prev = shown[(idx - 1 + shown.length) % shown.length];
        if (prev) setActiveId(prev.id);
      } else if (e.key.toLowerCase() === "e" && activeItem) {
        act([activeItem.id], { resolved: true, read: true }, "Vyřízeno");
        if (walkQueue) walkNext();
        else setActiveId(null);
      } else if (e.key.toLowerCase() === "u" && activeItem) {
        update([activeItem.id], { read: !activeItem.read });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <section className="zn-page zn-vars" aria-labelledby="zn-notif-title">
      {/* Hlavní plocha v barvě ze Vzhledu */}
      <header className="zn-hero">
        <Art i={0} themed />
        <div className="zn-hero-title">
          <span className="zn-hero-bell" aria-hidden="true">
            {muted ? <BellOff size={21} /> : <Bell size={21} />}
          </span>
          <h1 id="zn-notif-title">Upozornění</h1>
        </div>

        <div className="zn-hero-btns">
          <button
            type="button"
            className={`zn-hero-btn ${muted ? "is-on" : ""}`}
            onClick={toggleMute}
            aria-pressed={muted}
            title={muted ? "Ztlumeno do rána" : "Ztlumit do rána"}
          >
            {muted ? <Bell size={15} /> : <BellOff size={15} />}
            <span>{muted ? "Ztlumeno do rána" : "Ztlumit do rána"}</span>
          </button>
          <button
            type="button"
            className="zn-hero-btn is-icon"
            title="Nastavení upozornění"
            aria-label="Nastavení upozornění"
            onClick={() => { navigate("workspace-settings"); requestSettingsTab("notifications"); }}
          >
            <Settings size={17} />
          </button>
        </div>

        <div className="zn-hero-stats">
          <button type="button" className="zn-hero-stat" onClick={() => setTab("todo")}>
            <b>{todoList.length}</b>
            <span>Ke zpracování</span>
          </button>
          <button type="button" className="zn-hero-stat" onClick={() => setTab("unread")}>
            <b>{unread}</b>
            <span>Nepřečtené</span>
          </button>
        </div>

        <button
          type="button"
          className="zn-walk-btn"
          disabled={todoList.length === 0 && items.length === 0}
          onClick={startWalk}
        >
          <Play size={15} aria-hidden="true" />
          Projít postupně
        </button>
      </header>

      {/* Main 2-column grid */}
      <div className="zn-grid">
        <div className="zn-main-col">
          {/* Segmented tabs */}
          <div className="zn-tabs" role="group" aria-label="Filtr upozornění">
            {TABS.map(({ id, label, short, icon: TabIcon }) => (
              <button
                key={id}
                type="button"
                className="zn-tab"
                aria-pressed={tab === id}
                aria-label={label}
                onClick={() => { setTab(id); setSelected([]); }}
              >
                <TabIcon size={isMobile ? 19 : 15} aria-hidden="true" />
                {isMobile ? short || label : label}
              </button>
            ))}
          </div>

          {/* Search + Bulk + Read all */}
          <div className="zn-toolbar">
            <label className="zn-search">
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={isMobile ? "Hledat…" : "Hledat v upozorněních"}
                aria-label="Hledat v upozorněních"
              />
            </label>
            <button
              type="button"
              className={`zn-tool-btn ${bulkMode ? "is-active" : ""}`}
              onClick={() => { setBulkMode((v) => !v); setSelected([]); }}
            >
              <SquareCheck size={18} aria-hidden="true" />
              <span>Vybrat</span>
            </button>
            <button
              type="button"
              className="zn-tool-btn"
              disabled={!unread}
              onClick={() => update(items.filter((n) => !n.read).map((n) => n.id), { read: true })}
            >
              <CheckCheck size={18} aria-hidden="true" />
              <span>Vše přečteno</span>
            </button>
          </div>

          {bulkMode && selected.length > 0 && (
            <div className="zn-bulk-bar">
              <b>Vybráno: {selected.length}</b>
              <button
                type="button"
                className="zn-tool-btn is-active"
                onClick={() => { update(selected, { read: true }); setSelected([]); }}
              >
                <MailOpen size={15} /> Přečtené
              </button>
              <button
                type="button"
                className="zn-tool-btn is-active"
                onClick={() => { act(selected, { snoozedUntil: snoozeUntil("tomorrow"), read: false }, "Odloženo na zítra"); setSelected([]); }}
              >
                <AlarmClock size={15} /> Na zítra
              </button>
              <button
                type="button"
                className="zn-tool-btn is-active"
                onClick={() => { act(selected, { resolved: true, read: true }, "Vyřízeno"); setSelected([]); }}
              >
                <Check size={15} /> Vyřídit
              </button>
            </div>
          )}

          {/* Grouped notifications list */}
          {grouped.length > 0 ? (
            grouped.map(([section, list]) => (
              <div key={section} className="zn-group">
                <h2 className="zn-group-title">{section}</h2>
                <ul className="zn-rows">
                  {list.map((n) => {
                    const Icon = ICON[n.kind] || CalendarClock;
                    const tone = n.severity === "high" ? "red" : (TONE[n.kind] || "gold");
                    const isChecked = selected.includes(n.id);
                    return (
                      <li
                        key={n.id}
                        className={`zn-row ${!n.read ? "is-unread" : ""} ${isChecked ? "is-selected" : ""}`}
                      >
                        <button
                          type="button"
                          className="zn-row-main"
                          onClick={() => (bulkMode ? toggleSelect(n.id) : openDetail(n))}
                        >
                          {bulkMode ? (
                            <span className={`zn-check-box ${isChecked ? "is-checked" : ""}`} aria-hidden="true">
                              {isChecked && <Check size={18} strokeWidth={2.6} />}
                            </span>
                          ) : (
                            <span className={`zn-icon tone-${tone}`} style={{ width: 40, height: 40 }} aria-hidden="true">
                              <Icon size={19} />
                            </span>
                          )}
                          <span className="zn-row-body">
                            <span className="zn-row-top">
                              <span className={`zn-pill tone-${tone}`}>{n.reason}</span>
                            </span>
                            <span className="zn-row-subject">{n.title}</span>
                            <span className="zn-row-meta">
                              {n.projectId && projectById.has(n.projectId) ? <ProjectGlyph project={projectById.get(n.projectId)} size={16} /> : null}
                              {n.meta ? <><span className="zn-row-project">{n.meta}</span><span aria-hidden="true">·</span></> : null}
                              <span>{relativeLabel(n.at, now)}</span>
                            </span>
                          </span>
                        </button>

                        {!n.read && <span className="zn-unread-dot" aria-hidden="true" />}

                        {!bulkMode && (
                          <div className="zn-quick-actions" aria-label="Rychlé akce">
                            <button
                              type="button"
                              className="zn-quick-btn"
                              title={n.read ? "Označit jako nepřečtené" : "Označit jako přečtené"}
                              aria-label={n.read ? "Označit jako nepřečtené" : "Označit jako přečtené"}
                              onClick={() => update([n.id], { read: !n.read })}
                            >
                              {n.read ? <Mail size={16} /> : <MailOpen size={16} />}
                            </button>
                            <button
                              type="button"
                              className="zn-quick-btn"
                              title="Odložit na zítra 8:00"
                              aria-label="Odložit na zítra"
                              onClick={() => act([n.id], { snoozedUntil: snoozeUntil("tomorrow"), read: false }, "Odloženo na zítra")}
                            >
                              <AlarmClock size={16} />
                            </button>
                            <button
                              type="button"
                              className="zn-quick-btn"
                              title="Vyřízeno"
                              aria-label="Vyřízeno"
                              onClick={() => act([n.id], { resolved: true, read: true }, "Vyřízeno")}
                            >
                              <Check size={16} />
                            </button>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))
          ) : (
            <div className="zn-empty" role="status">
              <BellOff size={28} aria-hidden="true" />
              <b>{tab === "todo" ? "Vše zpracováno" : "V tomto filtru nic není"}</b>
              <span>Odložená upozornění se vrátí ve zvolený čas. Vyřízená zmizí, dokud se nezmění termín.</span>
            </div>
          )}
        </div>

        {/* Right sidebar cards */}
        <aside className="zn-side" aria-label="Filtry a přehled">
          <div className="zn-card">
            <h3 className="zn-card-title">Kategorie</h3>
            {CATEGORIES.map(({ id, label, icon: CatIcon }) => {
              const cnt = items.filter((n) => n.group === id).length;
              return (
                <button
                  key={id}
                  type="button"
                  className="zn-side-btn"
                  aria-pressed={cat === id}
                  onClick={() => setCat((cur) => (cur === id ? "all" : id))}
                >
                  <CatIcon size={16} aria-hidden="true" />
                  <span className="zn-side-label">{label}</span>
                  <i className={`zn-side-count ${cnt > 0 ? "is-hot" : ""}`}>{cnt}</i>
                </button>
              );
            })}
          </div>

          {workspaces?.length > 1 && (
            <div className="zn-card is-wide-only">
              <h3 className="zn-card-title">Prostory</h3>
              {workspaces.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  className="zn-side-btn"
                  aria-pressed={w.id === activeWorkspaceId}
                  onClick={() => { if (w.id !== activeWorkspaceId) switchWorkspace?.(w.id); }}
                >
                  <SpaceTile space={w} size={22} />
                  <span className="zn-side-label">{w.name}</span>
                </button>
              ))}
            </div>
          )}

          <div className="zn-card is-wide-only">
            <h3 className="zn-card-title">Odkud jich chodí nejvíc</h3>
            {breakdown.map((b) => (
              <div key={b.id} className="zn-noise-row">
                <span className="zn-noise-name">{b.label}</span>
                <span className="zn-noise-bar">
                  <i style={{ width: `${b.pct}%`, background: b.color }} />
                </span>
                <b>{b.count}</b>
              </div>
            ))}
          </div>
        </aside>
      </div>

      {/* Slide-over detail drawer */}
      {activeItem && (
        <NotificationDetail
          key={activeItem.id}
          n={activeItem}
          related={relatedItems}
          wsName={wsName}
          now={now}
          walk={walkQueue ? { active: true, index: walkIndex, total: walkQueue.length, next: walkNext } : null}
          onClose={() => { setActiveId(null); setWalkQueue(null); }}
          onUpdate={update}
          onAct={act}
          onOpenTarget={(item) => { setActiveId(null); setWalkQueue(null); openTarget(item); }}
        />
      )}
    </section>
  );
}
