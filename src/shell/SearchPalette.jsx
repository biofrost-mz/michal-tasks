import {useWorkspaceSearch,additionalMatches} from "../insights/useWorkspaceSearch.js";
import {naturalSearch} from "../insights/query.js";
import {useContacts} from "../pages/tags/useContacts.js";
import {DirectoryBrowser} from "../pages/tags/Directory.jsx";
import { theme } from "../pages/projects/projectTheme.js";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  Compass,
  CornerDownLeft,
  FilePlus2,
  FileText,
  Globe2,
  Hash,
  History,
  Layers,
  LayoutGrid,
  ListChecks,
  Moon,
  Plus,
  Search,
  Sparkles,
  Sun,
  Tag,
  Terminal,
  Users,
  X,
  Zap,
} from "lucide-react";
import { useApp } from "../context/AppContext.jsx";
import { useToast } from "../components/Toast.jsx";
import { NAV_SECONDARY, NAV_SECTIONS, PAGE_LABELS } from "../navigation/model.js";
import { rememberReturn } from "../navigation/returnStore.js";
import { KINDS, collectItems, countByKind, matchRange, parseQuery, searchItems } from "../navigation/search.js";
import { clearRecent, liveRecent, pushRecent, readMemory, toggleSaved } from "../navigation/searchMemory.js";
import { searchAllSpaces } from "../services/searchService.js";
import { formatDateKey } from "../locale.js";
import { ProjectIcon } from "../pages/projects/ProjectArt.jsx";
import { useShellNavigate } from "./useShellNavigate.js";
import { openNewTask } from "../components/quickadd/openQuickAdd.js";

const SCOPE_ICON = {
  all: LayoutGrid,
  task: ListChecks,
  project: Layers,
  note: FileText,
  person: Users,
  tag: Tag,
  quick: Zap,
  command: Terminal,
};

const KIND_ICON = {
  task: CheckCircle2,
  project: Layers,
  note: FileText,
  person: Users,
  tag: Tag,
  quick: Zap,
  command: Compass,
};

function Highlight({ text, q }) {
  const m = matchRange(text, q);
  if (!m) return text;
  return <>{m[0]}<mark>{m[1]}</mark>{m[2]}</>;
}

function initialsOf(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function formatDuePill(dueDate, done) {
  if (!dueDate || done) return null;
  const now = new Date();
  const todayKey = formatDateKey(now);
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  const yesterdayKey = formatDateKey(y);
  const t = new Date(now);
  t.setDate(t.getDate() + 1);
  const tomorrowKey = formatDateKey(t);

  if (dueDate === todayKey) return { label: "Dnes", cls: "zs-due-today" };
  if (dueDate === yesterdayKey) return { label: "Včera", cls: "zs-due-overdue" };
  if (dueDate === tomorrowKey) return { label: "Zítra", cls: "zs-due-normal" };
  const isOverdue = dueDate < todayKey;
  const parts = String(dueDate).split("-");
  const label = parts.length === 3 ? `${Number(parts[2])}. ${Number(parts[1])}.` : dueDate;
  return { label, cls: isOverdue ? "zs-due-overdue" : "zs-due-normal" };
}

function renderItemLeading(item) {
  if (item.kind === "saved") {
    return (
      <span className="zs-row-ico zs-kind-saved">
        <Bookmark size={15} aria-hidden="true" />
      </span>
    );
  }
  if (item.kind === "tag") {
    return (
      <span className="zs-row-ico zs-kind-tag">
        <span
          className="zs-tag-swatch-dot"
          style={{
            background: item.color || "var(--zt-action, var(--accent))",
            boxShadow: item.color ? `0 0 8px ${item.color}66` : undefined,
          }}
          aria-hidden="true"
        />
      </span>
    );
  }
  if (item.kind === "project") {
    return (
      <span className="zs-row-ico zs-kind-project" style={item.color ? { color: item.color } : undefined}>
        <ProjectIcon
          project={item} fallbackIndex={theme(item)}
          size={15}
          style={item.color ? { color: item.color } : undefined}
        />
      </span>
    );
  }
  if (item.kind === "person") {
    return (
      <span className="zs-row-ico zs-kind-person">
        <span className="zs-person-badge" aria-hidden="true">{initialsOf(item.title)}</span>
      </span>
    );
  }
  if (item.kind === "command") {
    const CmdIcon = item.icon || Compass;
    return (
      <span className="zs-row-ico zs-kind-command" style={item.accent ? { color: item.accent } : undefined}>
        <CmdIcon size={15} aria-hidden="true" />
      </span>
    );
  }
  const Icon = KIND_ICON[item.kind] || Hash;
  const toneColor =
    item.kind === "task" && item.done
      ? undefined
      : item.kind === "note"
        ? "#8B5CF6"
        : item.kind === "quick"
          ? "#C98A10"
          : undefined;
  return (
    <span className={`zs-row-ico zs-kind-${item.kind}`} style={toneColor ? { color: toneColor } : undefined}>
      <Icon size={15} aria-hidden="true" />
    </span>
  );
}

/**
 * Hledání a příkazy (⌘K). Deep Frosted Glass paleta bez spodní lišty.
 * Lokálně hledá v aktivním prostoru; piktogram Všechny prostory se ptá serveru
 * (RLS + filtr na členské prostory). Výsledky jiného účtu/prostoru zahazuje.
 */
export default function SearchPalette({ onClose }) {
  const app = useApp();
  const {
    userId, activeWorkspaceId, workspaces, tasks, projects, notes, tags, quickTodos, workspaceMembers,
    page, selProject, isSystemAdmin, canEditContent, setPage, setSearch, setDashFilter, addNote, openNote,
    dk, setDk, switchWorkspace, setTaskDetail, openProject, isMobile,
  } = app;
  const toast = useToast();
  const navigate = useShellNavigate();
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState("all");
  const [allSpaces, setAllSpaces] = useState(false);
  const [cursor, setCursor] = useState(0);
  const [remote, setRemote] = useState({ status: "idle", items: [], key: null });
  const [memory, setMemory] = useState(() => readMemory(userId, activeWorkspaceId));
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const tokenRef = useRef(0);
  const dialogRef = useRef(null);

  useEffect(() => {
    const opener = document.activeElement;
    const dialog = dialogRef.current;
    inputRef.current?.focus();
    return () => {
      if (opener?.isConnected && (dialog?.contains(document.activeElement) || document.activeElement === document.body)) opener.focus();
    };
  }, []);
  function keepFocus(event) {
    if (event.key !== "Tab") return;
    const controls = [...event.currentTarget.querySelectorAll("input,button,a[href],[tabindex]")].filter(
      node => node.tabIndex >= 0 && !node.disabled && node.getClientRects().length,
    );
    const first = controls[0], last = controls.at(-1);
    if (first && (event.shiftKey ? first : last) === document.activeElement) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  }

  // Jiný účet nebo prostor = nová paměť a zahozené serverové výsledky.
  const contextKey = `${userId}:${activeWorkspaceId}`;
  useEffect(() => {
    tokenRef.current += 1;
    setRemote({ status: "idle", items: [], key: null });
    setMemory(readMemory(userId, activeWorkspaceId));
  }, [contextKey, userId, activeWorkspaceId]);

  const items = useMemo(() => collectItems({
    tasks,
    projects,
    notes,
    tags,
    quickTodos,
    members: (workspaceMembers || []).map((m) => ({ ...m, isSelf: m.userId === userId })),
  }, activeWorkspaceId), [tasks, projects, notes, tags, quickTodos, workspaceMembers, userId, activeWorkspaceId]);

  const close = useCallback(() => onClose(), [onClose]);

  const commands = useMemo(() => {
    const go = [...NAV_SECTIONS, ...NAV_SECONDARY].filter((t) => !t.admin || isSystemAdmin).map((t) => ({
      kind: "command",
      id: `go-${t.id}`,
      title: `Přejít na ${t.label}`,
      icon: Compass,
      accent: "#52665D",
      run: () => navigate(t.id),
    }));
    const actions = [
      canEditContent && {
        id: "new-task",
        title: "Nový úkol",
        meta: "Rychle přidat do aktivního prostoru",
        icon: Plus,
        accent: "var(--zt-action, var(--accent))",
        run: () => openNewTask(setPage, page),
      },
      canEditContent && {
        id: "new-note",
        title: "Nová poznámka",
        meta: "Otevřít čistý editor",
        icon: FilePlus2,
        accent: "#0EA5E9",
        run: () => { const n = addNote({}); if (n?.id) openNote(n.id); },
      },
      canEditContent && {
        id: "ai-triage",
        title: "Roztřídit úkoly pomocí AI",
        meta: "Automatické návrhy priorit a termínů",
        icon: Sparkles,
        accent: "#8B5CF6",
        run: () => window.dispatchEvent(new CustomEvent("openAiTriage")),
      },
      canEditContent && {
        id: "weekly-cleanup",
        title: "Týdenní úklid",
        meta: "Projít čekající a po termínu",
        icon: CheckCircle2,
        accent: "#F59E0B",
        run: () => window.dispatchEvent(new CustomEvent("openWeeklyCleanup")),
      },
      {
        id: "theme",
        title: dk ? "Přepnout na světlý režim" : "Přepnout na tmavý režim",
        meta: dk ? "Alabaster & Sage" : "Obsidian Forest",
        icon: dk ? Sun : Moon,
        accent: "#64748B",
        run: () => setDk(!dk),
      },
    ].filter(Boolean).map((c) => ({ kind: "command", ...c }));
    return [...actions, ...go];
  }, [isSystemAdmin, canEditContent, dk, setDk, navigate, setPage, page, addNote, openNote]);

  const parsed = parseQuery(query, scope);
  const serverScope = allSpaces && workspaces.length > 1 && ["all", "task", "project", "note"].includes(parsed.kind);
  const directory=useContacts(activeWorkspaceId,!!userId&&!app.demo);
  const [contact,showContact]=useState(null);
  const natural=useMemo(()=>!allSpaces&&naturalSearch(query,scope,items,{tasks,notes,projects},directory?.entries||[]),[query,scope,items,tasks,notes,projects,directory,allSpaces]);
  const literal = useMemo(() => searchItems(query, scope, items, { commands }), [query, scope, items, commands]);
  const local=natural||literal;
  const [model,selectModel]=useState(null);
  const attempt=model?.key===contextKey?model.attempt:0;
  // Do not widen commands, cross-space queries or explicit status/date filters.
  const constrained=natural&&/\b(cekam|cekame|cekajici|hotove|dokoncene|splnene|naposledy|resili|posledni|dlouho|stoji)\b|neaktiv|neposun/.test(parsed.q);
  const smart=useWorkspaceSearch(app,allSpaces||constrained?"":query.trim().replace(/^(?:[#@]|najdi |uka[zž] |zobraz )\s*/i,""),parsed.kind,directory?.entries,attempt)
  const more=additionalMatches(smart,items,local);

  const literalCounts = useMemo(() => countByKind(query, items, { commands }), [query, items, commands]);

  // Serverové hledání s tokenem: pozdní odpověď staršího dotazu nebo jiného prostoru se zahodí.
  const counts=natural||literalCounts?{...(natural?.counts||literalCounts)}:null;
  if(counts)for(const item of more){
    counts.all=(counts.all||0)+1;
    counts[item.kind]=(counts[item.kind]||0)+1;
  }
  const remoteKey = serverScope && parsed.q.length >= 2 ? `${contextKey}|${parsed.kind}|${parsed.q}` : null;
  useEffect(() => {
    if (!remoteKey) return undefined;
    const token = ++tokenRef.current;
    const ids = workspaces.map((w) => w.id).filter((id) => id !== activeWorkspaceId);
    const raw = query.replace(/^[>@#]\s*/, "");
    const timer = setTimeout(async () => {
      setRemote((r) => ({ ...r, status: "loading", key: remoteKey }));
      try {
        const found = await searchAllSpaces(raw, ids);
        if (token !== tokenRef.current) return;
        setRemote({ status: "done", items: found, key: remoteKey });
      } catch (e) {
        if (token !== tokenRef.current) return;
        console.warn("searchAllSpaces:", e?.message || e);
        setRemote({ status: "error", items: [], key: remoteKey });
      }
    }, 220);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remoteKey]);

  const spaceName = useCallback((id) => workspaces.find((w) => w.id === id)?.name || "Jiný prostor", [workspaces]);
  const remoteItems = useMemo(
    () => (remote.key === remoteKey && remoteKey ? remote.items.filter((x) => parsed.kind === "all" || x.kind === parsed.kind) : []),
    [remote, remoteKey, parsed.kind],
  );

  const recent = useMemo(() => liveRecent(memory.recent, items), [memory.recent, items]);
  const showHome = !parsed.q && parsed.kind === "all";

  const sections = useMemo(() => {
    if (showHome) {
      const s = [];
      if (memory.saved.length) s.push({ id: "saved", label: "Uložená hledání", items: memory.saved.map((q) => ({ kind: "saved", id: q, title: q })) });
      if (recent.length) s.push({ id: "recent", label: "Nedávno otevřené", action: { label: "Vymazat", run: () => setMemory(clearRecent(userId, activeWorkspaceId)) }, items: recent.map((r) => ({ ...items.find((x) => x.kind === r.kind && x.id === r.id) })) });
      s.push({ id: "commands", label: "Rychlé akce", items: commands.slice(0, 6) });
      return s;
    }
    const s = local.groups.map((g) => ({ id: g.kind, label: g.label, total: g.total, items: g.items }));
    if(more.length)s.push({id:"similar",label:"Další shody podle významu",items:more});
    if (remoteItems.length) s.push({ id: "remote", label: "V ostatních prostorech", items: remoteItems.map((x) => ({ ...x, remote: true })) });
    return s;
  }, [showHome, memory.saved, recent, items, commands, local.groups, more, remoteItems, userId, activeWorkspaceId]);

  const flat = sections.flatMap((s) => s.items);
  const safeCursor = Math.min(cursor, Math.max(0, flat.length - 1));

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${safeCursor}"]`)?.scrollIntoView({ block: "nearest" });
  }, [safeCursor]);

  const remember = (item) => {
    if (item.kind === "command" || item.kind === "saved" || item.remote) return;
    setMemory(pushRecent(userId, activeWorkspaceId, item));
  };

  const open = async (item) => {
    if (!item) return;
    if (item.kind === "saved") { setQuery(item.title); setCursor(0); return; }
    if (item.kind === "command") { close(); item.run(); return; }
    if(item.directory){showContact(item.id);return;}
    remember(item);
    close();
    if (item.remote) {
      await switchWorkspace(item.workspaceId);
      if (item.kind === "task") setTaskDetail(item.id);
      else if (item.kind === "project") openProject(item.id);
      else if (item.kind === "note") openNote(item.id);
      toast(`Otevřeno v prostoru ${spaceName(item.workspaceId)}`, "success");
      return;
    }
    rememberReturn({ userId, workspaceId: activeWorkspaceId, page, id: page === "project-detail" ? selProject : null, label: PAGE_LABELS[page] });
    const keep = { keepReturn: true };
    switch (item.kind) {
      case "task": setTaskDetail(item.id); break;
      case "project": navigate("project-detail", { id: item.id, ...keep }); break;
      case "note": navigate("notes", { id: item.id, ...keep }); break;
      case "quick": navigate("quick-todos", keep); break;
      case "tag": setDashFilter({ tagId: item.id }); setSearch(""); navigate("tasks", keep); break;
      case "person": setDashFilter({ personId: item.id }); setSearch(""); navigate("tasks", keep); break;
      default: break;
    }
  };

  const onKey = (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setCursor((c) => Math.min(c + 1, flat.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setCursor((c) => Math.max(c - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); open(flat[safeCursor]); }
    else if (e.key === "Escape") { e.preventDefault(); close(); }
  };

  const saved = memory.saved.includes(query.trim());
  const activeId = flat.length ? `zs-opt-${safeCursor}` : undefined;
  let index = -1;
  if(contact)return <DirectoryBrowser app={app} initialId={contact} close={close}/>;

  return (
    <div className="zs-palette-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div ref={dialogRef} onKeyDown={keepFocus} className={"zs-palette" + (isMobile ? " mobile" : "")} role="dialog" aria-modal="true" aria-label="Hledat a příkazy">
        <div className="zs-palette-input">
          <Search size={18} aria-hidden="true" className="zs-search-lead" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => { setQuery(e.target.value); setCursor(0); }}
            onKeyDown={onKey}
            placeholder="Hledat nebo se zeptat…"
            aria-label="Hledat"
            role="combobox"
            aria-expanded="true"
            aria-controls="zs-palette-list"
            aria-activedescendant={activeId}
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="search"
          />
          {query && (
            <button
              type="button"
              className="zs-palette-clear"
              aria-label="Vymazat dotaz"
              title="Vymazat dotaz"
              onClick={() => { setQuery(""); setCursor(0); inputRef.current?.focus(); }}
            >
              <X size={13} strokeWidth={2.4} />
            </button>
          )}
          <div className="zs-palette-head-actions">
            {workspaces.length > 1 && (
              <button
                type="button"
                className={"zs-icon-btn zs-spaces-toggle" + (allSpaces ? " is-active" : "")}
                aria-pressed={allSpaces}
                aria-label={allSpaces ? "Hledám ve všech prostorech" : "Hledat ve všech prostorech"}
                title={allSpaces ? "Hledám ve všech prostorech (kliknutím vypneš)" : "Hledat ve všech prostorech"}
                onClick={() => { setAllSpaces((v) => !v); inputRef.current?.focus(); }}
              >
                <Globe2 size={16} aria-hidden="true" />
                <span className="zs-spaces-dot" aria-hidden="true" />
              </button>
            )}
            {query.trim() && (
              <button
                type="button"
                className={"zs-icon-btn" + (saved ? " is-saved" : "")}
                aria-label={saved ? "Odebrat z uložených" : "Uložit hledání"}
                aria-pressed={saved}
                title={saved ? "Odebrat z uložených" : "Uložit hledání"}
                onClick={() => setMemory(toggleSaved(userId, activeWorkspaceId, query))}
              >
                {saved ? <BookmarkCheck size={16} /> : <Bookmark size={16} />}
              </button>
            )}
            <button type="button" className="zs-icon-btn" aria-label="Zavřít hledání" title="Zavřít" onClick={close}>
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="zs-palette-scopes">
          <div className="zs-chips" role="group" aria-label="Rozsah hledání">
            {KINDS.map((k) => {
              const ScopeIcon = SCOPE_ICON[k.id] || Hash;
              const isActive = parsed.kind === k.id;
              const cnt = smart.ready && parsed.kind!=="all" && !isActive ? null : (counts?.[k.id] ?? null);
              const isEmpty = cnt !== null && cnt === 0 && !isActive;
              return (
                <button
                  key={k.id}
                  type="button"
                  aria-pressed={isActive}
                  className={isEmpty ? "is-empty" : undefined}
                  onClick={() => { setScope(k.id); setQuery((q) => q.replace(/^[>@#]\s*/, "")); setCursor(0); inputRef.current?.focus(); }}
                >
                  <ScopeIcon size={13} aria-hidden="true" />
                  <span>{k.label}</span>
                  {cnt !== null && <span className="zs-chip-cnt">{cnt}</span>}
                </button>
              );
            })}
            {smart.ready&&!smart.failed&&<button type="button" title="Volitelné hlubší hledání na zařízení. První stažení asi 147 MB." aria-pressed={!!attempt} onClick={()=>{
              selectModel({key:contextKey,attempt:smart.progress===-1?attempt+1:attempt?0:1})
              inputRef.current?.focus()
            }}><Sparkles size={14}/>{!attempt?"MiniLM · 147 MB":smart.progress===-1?"Zkusit znovu":smart.progress===100?"MiniLM · vypnout":"Zastavit · "+(smart.progress??smart.download??0)+" %"}</button>}
          </div>
        </div>

        <div ref={listRef} id="zs-palette-list" className="zs-palette-list" role="listbox" aria-label="Výsledky">
          {sections.map((s) => (
            <div key={s.id} role="group" aria-label={s.label} className="zs-palette-group">
              <div className="zs-palette-group-head">
                {s.id === "recent" ? <History size={13} aria-hidden="true" /> : null}
                <span>{s.label}</span>
                {s.total > s.items.length ? (
                  <button
                    type="button"
                    className="zs-group-more"
                    onClick={() => { setScope(s.id); setCursor(0); inputRef.current?.focus(); }}
                  >
                    Zobrazit vše ({s.total}) →
                  </button>
                ) : null}
                {s.action ? <button type="button" onClick={s.action.run}>{s.action.label}</button> : null}
              </div>
              {s.items.map((item) => {
                index += 1;
                const i = index;
                const due = item.kind === "task" ? formatDuePill(item.dueDate, item.done) : null;
                const metaText = item.kind === "task"
                  ? item.meta
                  : [item.remote ? null : item.meta].filter(Boolean).join(" · ");
                return (
                  <div
                    key={`${s.id}:${item.kind}:${item.id}`}
                    id={`zs-opt-${i}`}
                    data-index={i}
                    role="option"
                    aria-selected={i === safeCursor}
                    className={"zs-palette-row" + (item.kind === "task" && item.done ? " is-done" : "")}
                    onMouseMove={() => setCursor(i)}
                    onClick={() => open(item)}
                  >
                    {renderItemLeading(item)}
                    <span className="zs-row-text">
                      <b><Highlight text={item.title} q={parsed.q} /></b>
                      {(metaText || item.remote || due) ? (
                        <small className="zs-row-meta">
                          {item.remote ? <span className="zs-space-pill">{spaceName(item.workspaceId)}</span> : null}
                          {metaText ? <span>{metaText}</span> : null}
                          {due ? <span className={"zs-due-pill " + due.cls}>{due.label}</span> : null}
                        </small>
                      ) : null}
                    </span>
                    {i === safeCursor ? <CornerDownLeft size={15} aria-hidden="true" className="zs-enter" /> : null}
                  </div>
                );
              })}
            </div>
          ))}

          {!showHome && flat.length === 0 && remote.status !== "loading" && (
            <div className="zs-palette-empty" role="status">
              <b>Nic nenalezeno</b>
              <span>
                {parsed.kind !== "all" ? `V rozsahu ${KINDS.find((k) => k.id === parsed.kind)?.label} nic. ` : ""}
                {workspaces.length > 1 && !allSpaces ? "Zkus hledat ve všech prostorech." : "Zkus kratší nebo jiné slovo."}
              </span>
              <div className="zs-palette-empty-actions">
                {parsed.kind !== "all" && (
                  <button
                    type="button"
                    className="zs-empty-btn"
                    onClick={() => { setScope("all"); setCursor(0); inputRef.current?.focus(); }}
                  >
                    Hledat ve Všem
                  </button>
                )}
                {workspaces.length > 1 && !allSpaces && (
                  <button
                    type="button"
                    className="zs-empty-btn"
                    onClick={() => { setAllSpaces(true); setCursor(0); inputRef.current?.focus(); }}
                  >
                    <Globe2 size={14} aria-hidden="true" />
                    Zapnout Všechny prostory
                  </button>
                )}
                {canEditContent && parsed.q.length >= 3 && (
                  <button
                    type="button"
                    className="zs-empty-btn is-primary"
                    onClick={() => {
                      const text = query.replace(/^[>@#]\s*/, "").trim();
                      close();
                      setPage("tasks");
                      setTimeout(() => window.dispatchEvent(new CustomEvent("openQuickAddAI", { detail: { text } })), 80);
                    }}
                  >
                    <Sparkles size={14} aria-hidden="true" />
                    + Vytvořit úkol „{query.replace(/^[>@#]\s*/, "").trim().slice(0, 40)}“
                  </button>
                )}
              </div>
            </div>
          )}
          {serverScope && remote.key === remoteKey && remote.status === "loading" && (
            <div className="zs-palette-note" role="status">Hledám v ostatních prostorech…</div>
          )}
          {serverScope && remote.key === remoteKey && remote.status === "error" && (
            <div className="zs-palette-note error" role="alert">Ostatní prostory se teď nepodařilo prohledat. Výsledky z aktuálního prostoru platí.</div>
          )}
        </div>
      </div>
    </div>
  );
}
