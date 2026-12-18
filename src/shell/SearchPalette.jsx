import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bookmark, BookmarkCheck, CornerDownLeft, FileText, Globe2, Hash, History, Layers, ListChecks,
  Search, Sparkles, Tag, Terminal, User, X, Zap,
} from "lucide-react";
import { useApp } from "../context/AppContext.jsx";
import { useToast } from "../components/Toast.jsx";
import { NAV_SECONDARY, NAV_SECTIONS, PAGE_LABELS } from "../navigation/model.js";
import { rememberReturn } from "../navigation/returnStore.js";
import { GROUP_LABEL, KINDS, collectItems, matchRange, parseQuery, searchItems } from "../navigation/search.js";
import { clearRecent, liveRecent, pushRecent, readMemory, toggleSaved } from "../navigation/searchMemory.js";
import { searchAllSpaces } from "../services/searchService.js";
import { useShellNavigate } from "./useShellNavigate.js";
import { openNewTask } from "./Sidebar.jsx";

const KIND_ICON = { task: ListChecks, project: Layers, note: FileText, person: User, tag: Tag, quick: Zap, command: Terminal };

function Highlight({ text, q }) {
  const m = matchRange(text, q);
  if (!m) return text;
  return <>{m[0]}<mark>{m[1]}</mark>{m[2]}</>;
}

/**
 * Hledání a příkazy (⌘K). Lokálně hledá v aktivním prostoru; přepínač „Všechny prostory“
 * se ptá serveru (RLS + filtr na členské prostory). Výsledky jiného účtu/prostoru zahazuje.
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

  useEffect(() => { inputRef.current?.focus(); }, []);

  // Jiný účet nebo prostor = nová paměť a zahozené serverové výsledky.
  const contextKey = `${userId}:${activeWorkspaceId}`;
  useEffect(() => {
    tokenRef.current += 1;
    setRemote({ status: "idle", items: [], key: null });
    setMemory(readMemory(userId, activeWorkspaceId));
  }, [contextKey, userId, activeWorkspaceId]);

  const items = useMemo(() => collectItems({
    tasks, projects, notes, tags, quickTodos, members: (workspaceMembers || []).filter((m) => m.userId !== userId),
  }, activeWorkspaceId), [tasks, projects, notes, tags, quickTodos, workspaceMembers, userId, activeWorkspaceId]);

  const close = useCallback(() => onClose(), [onClose]);

  const commands = useMemo(() => {
    const go = [...NAV_SECTIONS, ...NAV_SECONDARY].filter((t) => !t.admin || isSystemAdmin).map((t) => ({
      kind: "command", id: `go-${t.id}`, title: `Přejít na ${t.label}`, meta: t.go ? `g ${t.go}` : "", run: () => navigate(t.id),
    }));
    const actions = [
      canEditContent && { id: "new-task", title: "Nový úkol", meta: "N", run: () => openNewTask(setPage, page) },
      canEditContent && { id: "new-note", title: "Nová poznámka", run: () => { const n = addNote({}); if (n?.id) openNote(n.id); } },
      canEditContent && { id: "ai-triage", title: "AI roztřídit Rychlý seznam", run: () => window.dispatchEvent(new CustomEvent("openAiTriage")) },
      canEditContent && { id: "weekly-cleanup", title: "Týdenní úklid", run: () => window.dispatchEvent(new CustomEvent("openWeeklyCleanup")) },
      { id: "theme", title: dk ? "Přepnout na světlý režim" : "Přepnout na tmavý režim", run: () => setDk(!dk) },
      { id: "shortcuts", title: "Klávesové zkratky", meta: "?", run: () => window.dispatchEvent(new CustomEvent("openShortcuts")) },
    ].filter(Boolean).map((c) => ({ kind: "command", ...c }));
    return [...actions, ...go];
  }, [isSystemAdmin, canEditContent, dk, setDk, navigate, setPage, page, addNote, openNote]);

  const parsed = parseQuery(query, scope);
  const serverScope = allSpaces && workspaces.length > 1 && ["all", "task", "project", "note"].includes(parsed.kind);
  const local = useMemo(() => searchItems(query, scope, items, { commands }), [query, scope, items, commands]);

  // Serverové hledání s tokenem: pozdní odpověď staršího dotazu nebo jiného prostoru se zahodí.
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
    if (remoteItems.length) s.push({ id: "remote", label: "V ostatních prostorech", items: remoteItems.map((x) => ({ ...x, remote: true })) });
    return s;
  }, [showHome, memory.saved, recent, items, commands, local.groups, remoteItems, userId, activeWorkspaceId]);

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
    remember(item);
    close();
    if (item.remote) {
      // Výsledek z jiného prostoru: nejdřív přepnout (transakčně), pak otevřít.
      await switchWorkspace(item.workspaceId);
      if (item.kind === "task") setTaskDetail(item.id);
      else if (item.kind === "project") openProject(item.id);
      else if (item.kind === "note") openNote(item.id);
      toast(`Otevřeno v prostoru ${spaceName(item.workspaceId)}.`, "success");
      return;
    }
    // Návrat na místo, odkud uživatel hledal (stejný účet a prostor).
    rememberReturn({ userId, workspaceId: activeWorkspaceId, page, id: page === "project-detail" ? selProject : null, label: PAGE_LABELS[page] });
    const keep = { keepReturn: true };
    switch (item.kind) {
      case "task": setTaskDetail(item.id); break;
      case "project": navigate("project-detail", { id: item.id, ...keep }); break;
      case "note": navigate("notes", { id: item.id, ...keep }); break;
      case "quick": navigate("quick-todos", keep); break;
      case "tag": setDashFilter({ tagId: item.id }); setSearch(""); navigate("tasks", keep); break;
      case "person": setDashFilter(null); setSearch(item.title); navigate("tasks", keep); break;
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

  return (
    <div className="zs-palette-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div ref={dialogRef} className={"zs-palette" + (isMobile ? " mobile" : "")} role="dialog" aria-modal="true" aria-label="Hledat a příkazy">
        <div className="zs-palette-input">
          <Search size={18} aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => { setQuery(e.target.value); setCursor(0); }}
            onKeyDown={onKey}
            placeholder="Hledat úkoly, projekty, poznámky… (> příkazy, @ lidé, # projekty)"
            aria-label="Hledat"
            role="combobox"
            aria-expanded="true"
            aria-controls="zs-palette-list"
            aria-activedescendant={activeId}
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="search"
          />
          {query.trim() && (
            <button type="button" className="zs-icon-btn" aria-label={saved ? "Odebrat z uložených" : "Uložit hledání"} aria-pressed={saved}
              title={saved ? "Odebrat z uložených" : "Uložit hledání"}
              onClick={() => setMemory(toggleSaved(userId, activeWorkspaceId, query))}>
              {saved ? <BookmarkCheck size={18} /> : <Bookmark size={18} />}
            </button>
          )}
          <button type="button" className="zs-icon-btn" aria-label="Zavřít hledání" onClick={close}><X size={18} /></button>
        </div>

        <div className="zs-palette-scopes">
          <div className="zs-chips" role="group" aria-label="Rozsah hledání">
            {KINDS.map((k) => (
              <button key={k.id} type="button" aria-pressed={parsed.kind === k.id}
                onClick={() => { setScope(k.id); setQuery((q) => q.replace(/^[>@#]\s*/, "")); setCursor(0); inputRef.current?.focus(); }}>
                {k.label}{k.prefix ? <kbd>{k.prefix}</kbd> : null}
              </button>
            ))}
          </div>
          {workspaces.length > 1 && (
            <label className="zs-switch">
              <input type="checkbox" checked={allSpaces} onChange={(e) => { setAllSpaces(e.target.checked); inputRef.current?.focus(); }} />
              <Globe2 size={15} aria-hidden="true" /> Všechny prostory
            </label>
          )}
        </div>

        <div ref={listRef} id="zs-palette-list" className="zs-palette-list" role="listbox" aria-label="Výsledky">
          {sections.map((s) => (
            <div key={s.id} role="group" aria-label={s.label} className="zs-palette-group">
              <div className="zs-palette-group-head">
                {s.id === "recent" ? <History size={13} aria-hidden="true" /> : null}
                <span>{s.label}</span>
                {s.total > s.items.length ? <small>{s.items.length} z {s.total}</small> : null}
                {s.action ? <button type="button" onClick={s.action.run}>{s.action.label}</button> : null}
              </div>
              {s.items.map((item) => {
                index += 1;
                const i = index;
                const Icon = item.kind === "saved" ? Bookmark : KIND_ICON[item.kind] || Hash;
                return (
                  <div key={`${s.id}:${item.kind}:${item.id}`} id={`zs-opt-${i}`} data-index={i} role="option" aria-selected={i === safeCursor}
                    className="zs-palette-row" onMouseMove={() => setCursor(i)} onClick={() => open(item)}>
                    <Icon size={17} aria-hidden="true" className={"zs-kind " + item.kind} />
                    <span className="zs-row-text">
                      <b><Highlight text={item.title} q={parsed.q} /></b>
                      {(item.meta || item.remote) ? (
                        <small>{[item.remote ? spaceName(item.workspaceId) : null, item.meta].filter(Boolean).join(" · ")}</small>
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
                {workspaces.length > 1 && !allSpaces ? "Zkus zapnout Všechny prostory." : "Zkus kratší nebo jiné slovo."}
              </span>
              {canEditContent && parsed.q.length >= 3 && (
                <button type="button" className="zs-btn" onClick={() => {
                  const text = query.replace(/^[>@#]\s*/, "").trim();
                  close();
                  setPage("tasks");
                  setTimeout(() => window.dispatchEvent(new CustomEvent("openQuickAddAI", { detail: { text } })), 80);
                }}><Sparkles size={16} /> Vytvořit úkol „{query.replace(/^[>@#]\s*/, "").trim().slice(0, 40)}“</button>
              )}
            </div>
          )}
          {serverScope && remote.key === remoteKey && remote.status === "loading" && (
            <div className="zs-palette-note" role="status">Hledám v ostatních prostorech…</div>
          )}
          {serverScope && remote.key === remoteKey && remote.status === "error" && (
            <div className="zs-palette-note error" role="alert">Ostatní prostory se teď nepodařilo prohledat. Výsledky z aktuálního prostoru platí.</div>
          )}
        </div>

        <div className="zs-palette-foot" aria-hidden="true">
          <span><kbd>↑</kbd><kbd>↓</kbd> výběr</span>
          <span><kbd>Enter</kbd> otevřít</span>
          <span><kbd>Esc</kbd> zavřít</span>
          <span className="zs-foot-space">{GROUP_LABEL[parsed.kind] ? `Rozsah: ${GROUP_LABEL[parsed.kind]}` : ""}</span>
        </div>
      </div>
    </div>
  );
}
