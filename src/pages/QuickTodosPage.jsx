import {savedChoice} from "../insights/ChoiceFields.jsx";
import {useSpaceSettings} from "../context/workspacePreferences.js";
import { useTagMarks } from "./tags/useTagMarks.js";
import { Glyph } from "./tags/Elements.jsx";
import { DateField } from "../design/Calendar.jsx";
import { usePrefsReload } from "../sync/usePreferenceSync.js";
import React, { useState, useRef, useCallback, useEffect, useLayoutEffect } from 'react'
import { AlarmClock, CalendarRange, Inbox, Menu, Sun, Plus, CalendarDays, Clock, Flag, Tag, AlignLeft, Search, Settings2, MoreHorizontal, Star, Pencil, ArrowUpRight, Trash2, Check, History } from 'lucide-react'
import { DesignRoot } from '../design/DesignRoot.jsx'
import { Dialog, Field, IconButton, Select } from '../design/Controls.jsx'
import { ActionList, ChoiceList, ChoiceTiles, PickerRow } from '../design/Choices.jsx'
import { DueChoice, priorityOptions } from '../components/pickers/pickers.jsx'
import { dueText } from '../components/pickers/dates.js'
import TagsPickerSheet from '../components/task-drawer/TagsPickerSheet.jsx'
import { Button } from '../components/ui/index.js'
import { Silk } from './TeamArt.jsx'
import QuickPanel from './quick/QuickPanel.jsx'
import QuickPromoteDialog from './quick/QuickPromoteDialog.jsx'
import { usePlanner } from './plan/usePlanner.js'
import { available, fmt } from './plan/model.js'
import { fold, localDay, labelDate, parseCapture, groupByDue, captureSummary, uniqueTags, shortcut, preferenceKey, readPreferences } from './quick/model.js';
import './quick/quick.css'
import { useApp } from '../context/AppContext.jsx'
import { useToast } from '../components/Toast.jsx'
import Icon from '../components/Icon.jsx'
import EmptyState from '../components/EmptyState.jsx'
import { triggerConfettiBurst } from '../utils.js'
import { useConfirm } from '../components/Confirm.jsx'
import { loadPromotedQuickTodoRecord, promoteQuickTodoToTask } from '../services/quickTodoPromoteService.js'
import { fetchTaskById } from '../services/taskService.js'

const PRIORITY_CONFIG = {
  low:    { label: "Nízká",   color: "#22c55e", bg: "#22c55e18" },
  medium: { label: "Střední", color: "#f59e0b", bg: "#f59e0b18" },
  high:   { label: "Vysoká",  color: "#ef4444", bg: "#ef444418" },
};

const MAX_SWIPE = 132;
// Dokončení až po zřetelném tažení: plocha se vybarví přesně tehdy, kdy puštění něco udělá.
const COMPLETE_THRESHOLD = 72;
const GROUP_ICONS = { late: AlarmClock, today: Sun, later: CalendarRange, none: Inbox };

/* ─────────────────────────────────────────────
   QuickTodoCard — Atlas .tcard design with swipe support
───────────────────────────────────────────── */
function QuickTodoCard({ todo, onArchive, onDelete, onPromote, isPromoting = false, isPartialPromote = false, canEdit, hintOffset = 0, rightSwipe = "off", onFavorite, favorite = false, tagOptions = [], onCreateTag }) {
  const { updateQuickTodo, restoreQuickTodo } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const [menu, setMenu] = useState(false);
  const [editTagsOpen, setEditTagsOpen] = useState(false);
  const [editDueOpen, setEditDueOpen] = useState(false);
  const [expandedRow, setExpandedRow] = useState(false);
  const hasMore = todo.tags?.length > 2 || todo.tags?.some(tag => tag.length > 18) || todo.description?.length > 64 || todo.text?.length > 65;
  const [offsetX, setOffsetX] = useState(0);
  const [swiping, setSwiping] = useState(false);
  const [exiting, setExiting] = useState(false);
  const startXRef = useRef(null);
  const startYRef = useRef(null);
  const swipeAxisRef = useRef(null); // null | "x" | "y" | "ignored"
  const hasSwipedRef = useRef(false);
  const offsetXRef = useRef(0);
  const pointerIdRef = useRef(null);
  const archiveTimerRef = useRef(null);
  const completingRef = useRef(false);

  const [isEditing, setIsEditing] = useState(false);
  const [editText, setEditText] = useState(todo.text || "");
  const [editDesc, setEditDesc] = useState(todo.description || "");
  const [editPrio, setEditPrio] = useState(todo.priority || "");
  const [editDue, setEditDue] = useState(todo.dueDate || "");
  const [editTags, setEditTags] = useState(todo.tags ? todo.tags.join(", ") : "");

  useEffect(() => () => {
    if (archiveTimerRef.current) clearTimeout(archiveTimerRef.current);
  }, []);

  const triggerArchive = useCallback(() => {
    if (!canEdit) return;
    if (completingRef.current) return;
    completingRef.current = true;
    navigator.vibrate?.([20, 30, 60]);
    setExiting(true);
    setOffsetX(-MAX_SWIPE);
    offsetXRef.current = -MAX_SWIPE;

    archiveTimerRef.current = setTimeout(async () => {
      archiveTimerRef.current = null;
      const result = await onArchive(todo.id, { silent: true });
      if (!result?.ok) {
        completingRef.current = false; setExiting(false); setOffsetX(0); offsetXRef.current=0;
        return;
      }
      toast({ title: "Dokončeno", action: { label: "Vrátit", run: () => restoreQuickTodo(todo.id, { silent: true }) } }, "success");
    }, 180);
  }, [canEdit, onArchive, todo.id, toast, restoreQuickTodo]);

  const onPointerDown = (e) => {
    if (exiting || !canEdit) return;
    if (e.button !== undefined && e.button !== 0) return;
    // Tažení smí začít i na kolečku dokončení, ostatní ovládání ho nespouští.
    if (e.target.closest?.("button:not(.qq-state), input, textarea, select, a")) return;
    if (e.pointerType !== "mouse" && (e.clientX <= 30 || e.clientX >= window.innerWidth - 30)) return;
    startXRef.current = e.clientX;
    startYRef.current = e.clientY;
    pointerIdRef.current = e.pointerId;
    offsetXRef.current = 0;
    swipeAxisRef.current = null;
    setSwiping(false);
    hasSwipedRef.current = false;
  };

  const onPointerMove = (e) => {
    if (pointerIdRef.current !== e.pointerId) return;
    if (startXRef.current == null) return;

    const diff = e.clientX - startXRef.current;
    const diffY = e.clientY - startYRef.current;
    const absX = Math.abs(diff);
    const absY = Math.abs(diffY);

    if (swipeAxisRef.current == null) {
      if (absX < (8) && absY < (8)) return;
      if (absY > (absX) || (diff >= 0 && (rightSwipe === "off"))) {
        swipeAxisRef.current = "ignored";
        setSwiping(false);
        return;
      }
      swipeAxisRef.current = "x";
      setSwiping(true);
      hasSwipedRef.current = true;
      try {
        e.currentTarget.setPointerCapture?.(e.pointerId);
      } catch {
        // Pointer capture is best-effort on some mobile browsers.
      }
    }

    if (swipeAxisRef.current !== "x") return;
    e.preventDefault();

    // ignore right swipe, use left swipe
    const currentX = rightSwipe !== "off" ? diff : Math.min(0, diff);
    const clamped = Math.max(-MAX_SWIPE, Math.min(MAX_SWIPE, currentX));

    offsetXRef.current = clamped;
    setOffsetX(clamped);
    if (Math.abs(clamped) > 10) {
      hasSwipedRef.current = true;
    }
  };

  const onPointerEnd = (e) => {
    if (pointerIdRef.current == null || pointerIdRef.current !== e.pointerId) return;
    setSwiping(false);
    const finalX = offsetXRef.current;

    if (swipeAxisRef.current === "x" && finalX <= -COMPLETE_THRESHOLD) {
      triggerArchive();
    } else if (swipeAxisRef.current === "x" && finalX >= COMPLETE_THRESHOLD && rightSwipe !== "off") {
      setOffsetX(0); offsetXRef.current = 0;
      if (rightSwipe === "menu") setMenu(true);
      else updateQuickTodo(todo.id, { dueDate: localDay(1) });
    } else {
      setOffsetX(0);
      offsetXRef.current = 0;
    }

    startXRef.current = null;
    startYRef.current = null;
    swipeAxisRef.current = null;
    pointerIdRef.current = null;
    try {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
    } catch {
      // Pointer capture may already be released.
    }
  };

  const onPointerCancel = (e) => {
    if (pointerIdRef.current !== e.pointerId) return;
    setSwiping(false);
    setOffsetX(0);
    offsetXRef.current = 0;
    startXRef.current = null;
    startYRef.current = null;
    swipeAxisRef.current = null;
    pointerIdRef.current = null;
    try {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
    } catch {
      // Pointer capture may already be released.
    }
  };

  const swipeFraction = Math.min(Math.abs(offsetX + hintOffset) / COMPLETE_THRESHOLD, 1);
  const bgOpacity = swipeFraction;
  const pastThreshold = Math.abs(offsetX + hintOffset) >= COMPLETE_THRESHOLD;

  // Map quickTodo to a visual status — active items are "todo"
  const statusClass = "todo";

  if (isEditing && canEdit) {
    const cancelEdit = () => {
      setEditText(todo.text || "");
      setEditDesc(todo.description || "");
      setEditPrio(todo.priority || "");
      setEditDue(todo.dueDate || "");
      setEditTags(todo.tags ? todo.tags.join(", ") : "");
      setIsEditing(false);
    };
    const saveEdit = async () => {
      if (!canEdit) return;
      const text = editText.trim();
      if (!text) return;
      const parsedTags = editTags
        .split(",")
        .map((s) => s.trim().replace(/^#/, ""))
        .filter(Boolean);

      const result = await updateQuickTodo(todo.id, {
        text,
        description: editDesc.trim() || null,
        priority: editPrio || null,
        dueDate: editDue || null,
        tags: parsedTags.length ? parsedTags : null,
      });
      if (result?.ok) setIsEditing(false);
    };

    {
      const currentTags = uniqueTags(editTags.split(","));
      const toggleEditTag = (name) => {
        const exists = currentTags.some((t) => fold(t) === fold(name));
        setEditTags(
          (exists ? currentTags.filter((t) => fold(t) !== fold(name)) : [...currentTags, name]).join(", "),
        );
      };
      return (
        <Dialog
          open
          title="Upravit položku"
          onClose={cancelEdit}
          footer={<>
            <Button variant="secondary" onClick={cancelEdit}>Zrušit</Button>
            <Button disabled={!editText.trim()} onClick={saveEdit}>Uložit</Button>
          </>}
        >
          <div className="qq-panel">
            <Field label="Název">
              <input
                className="detail-input"
                value={editText}
                onChange={(e) => setEditText(e.target.value)}
                placeholder="Co je potřeba udělat…"
              />
            </Field>
            <Field label="Popis">
              <textarea
                className="detail-input"
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                placeholder="Doplň podrobnosti…"
                rows={3}
              />
            </Field>
            <Field label="Termín">
              <PickerRow icon={CalendarDays} empty={!editDue} onClick={() => setEditDueOpen(true)}>{dueText(editDue) || "Bez termínu"}</PickerRow>
            </Field>
            <div className="zt-field">
              <span className="zt-group-label">Priorita</span>
              <ChoiceTiles label="Priorita" options={priorityOptions} value={editPrio || ""} onChange={setEditPrio} />
            </div>
            <Field label="Štítky">
              <PickerRow icon={Tag} empty={!currentTags.length} onClick={() => setEditTagsOpen(true)}>{currentTags.join(", ") || "Bez štítků"}</PickerRow>
            </Field>
          </div>
          <Dialog open={editDueOpen} title="Termín" onClose={() => setEditDueOpen(false)}>
            <DueChoice value={editDue} onChange={(due) => { setEditDue(due); setEditDueOpen(false); }} />
          </Dialog>
          {editTagsOpen && (
            <Dialog
              open
              title="Štítky"
              subtitle={editText?.trim() || todo?.text}
              onClose={() => setEditTagsOpen(false)}
            >
              <TagsPickerSheet
                tags={tagOptions}
                selectedIds={tagOptions
                  .filter((tg) => currentTags.some((n) => fold(n) === fold(tg.name)))
                  .map((tg) => tg.id)}
                canEditContent={canEdit}
                onToggleTag={(tagName) => toggleEditTag(tagName)}
                onCreateTag={(name, color) => {
                  const trimmed = name.trim();
                  if (!trimmed || !canEdit) return;
                  onCreateTag?.(trimmed, color);
                  if (!currentTags.some((n) => fold(n) === fold(trimmed))) {
                    setEditTags([...currentTags, trimmed].join(", "));
                  }
                }}
                onDone={() => setEditTagsOpen(false)}
              />
            </Dialog>
          )}
        </Dialog>
      );
    }

  }

  return (
    <div
      className={`quick-todo-swipe-shell${offsetX > 0 ? " qq-right" : ""}${swiping ? " is-swiping" : ""}${pastThreshold ? " is-complete-ready" : ""}${exiting ? " is-exiting" : ""}`}
      style={{
        "--drag-x": exiting ? "-115%" : `${offsetX + hintOffset}px`,
        "--drag-open": exiting ? "100%" : `${Math.max(0, Math.abs(offsetX + hintOffset) - 8)}px`,
        "--swipe-progress": bgOpacity,
        "--swipe-scale": pastThreshold ? 1.04 : 0.7 + swipeFraction * 0.22,
      }}
    >
      <div className="quick-todo-swipe-bg" aria-hidden="true">
        <div className="quick-todo-swipe-action">
          <div className="quick-todo-swipe-icon">
            {offsetX > 0 ? (rightSwipe === "menu" ? <Menu size={20}/> : <CalendarDays size={20}/>) : <Check size={20} strokeWidth={2.6}/>}
          </div>
          <span>{offsetX > 0 ? (rightSwipe === "menu" ? "Nabídka" : "Zítra") : "Hotovo"}</span>
        </div>
      </div>

      <div
        className={`tcard ${statusClass} quick-todo-swipe-card`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerCancel}
        onLostPointerCapture={e => { if (e.target === e.currentTarget) onPointerCancel(e); }}
        onClick={() => {
          if (hasSwipedRef.current) return;
          if (Math.abs(offsetX) > 5) return;
          if (!canEdit) return;
          setIsEditing(true);
        }}
      >
        <button type="button" className="tcard-state qq-state" data-prio={todo.priority || undefined} aria-label="Označit jako hotové" disabled={!canEdit}
          onClick={(e) => {
            e.stopPropagation();
            if (hasSwipedRef.current) return;
            triggerConfettiBurst(e);
            triggerArchive();
          }}
          title={canEdit ? "Označit jako hotové" : "Jen ke čtení"}
        />
        <div className="tcard-body" data-collapsed={hasMore && !expandedRow}>
          <div className="tcard-title">{todo.text}</div>
          {(todo.priority || todo.dueDate || todo.tags?.length || todo.description) && (
            <div className="tcard-meta">

              {todo.dueDate && <span className={`due ${todo.dueDate < localDay() ? "qq-late" : todo.dueDate === localDay() ? "qq-today" : ""}`}><CalendarDays size={13}/> {labelDate(todo.dueDate)}</span>}
              {(hasMore && !expandedRow ? todo.tags?.slice(0,2) : todo.tags)?.map((tag, i) => {
                const option = tagOptions.find(item => fold(item.name) === fold(tag));
                return <span className="qq-tag" key={i} style={{"--qq-tag-color":option?.color || "var(--zt-action)"}}>
                  {option?.icon && <Glyph name={option.icon} size={14} />}{tag}
                </span>;
              })}
              {todo.description && (
                <span className="qq-description" style={{ color: "var(--text-3)", fontSize: 13 }}><><AlignLeft size={13}/><span>{todo.description}</span></></span>
              )}
            </div>
          )}
          {hasMore && <button type="button" className="qq-expand" aria-expanded={expandedRow}
            onClick={event=>{event.stopPropagation();setExpandedRow(!expandedRow);}}>
            {expandedRow ? "Sbalit" : todo.tags?.length>2 ? "Více · +" + (todo.tags.length-2) : "Zobrazit celé"}
          </button>}
        </div>
        <div className="tcard-acts" onClick={(e) => e.stopPropagation()}>
          {todo.priority && <Flag className="qq-priority" size={17} fill="currentColor" style={{color: PRIORITY_CONFIG[todo.priority]?.color}} aria-label={PRIORITY_CONFIG[todo.priority]?.label}/> }
          {canEdit && <IconButton label={`Možnosti · ${todo.text}`} icon={MoreHorizontal} onClick={()=>setMenu(true)}/>}
          {(isPartialPromote) && onPromote && canEdit && (
            <button
              type="button"
              className="btn"
              disabled={isPromoting}
              onClick={() => onPromote(todo)}
              title={isPartialPromote ? "Úkol je vytvořen — kliknutím dokončíš archivaci položky" : "Převést na plný úkol"}
              style={{
                padding: "4px 9px",
                fontSize: 11,
                fontWeight: 600,
                ...(isPartialPromote ? { borderColor: "rgba(245, 158, 11, 0.45)", color: "#f59e0b" } : {}),
              }}
            >
              {isPromoting ? "Převádím…" : isPartialPromote ? "Dokončit převod" : "→ Úkol"}
            </button>
          )}

        </div>
      </div>
      {menu && canEdit && <Dialog open title="Možnosti položky" subtitle={todo.text} onClose={()=>setMenu(false)}>
        <ActionList actions={[
          { label: "Upravit položku", icon: Pencil, onClick: () => { setMenu(false); setIsEditing(true); } },
          { label: favorite ? "Odebrat z oblíbených" : "Přidat do oblíbených", icon: Star, onClick: () => { onFavorite?.(todo); setMenu(false); } },
          { label: isPartialPromote ? "Dokončit převod" : "Převést na úkol", icon: ArrowUpRight, disabled: isPromoting, onClick: () => { setMenu(false); onPromote?.(todo); } },
          { label: "Dokončit", icon: Check, onClick: () => { setMenu(false); triggerArchive(); } },
          { label: "Smazat", icon: Trash2, danger: true, onClick: async () => { setMenu(false); if (await confirm(`Smazat položku „${todo.text}“?`)) onDelete(todo.id); } },
        ]} />
      </Dialog>}
    </div>
  );
}

/* ─────────────────────────────────────────────
   ArchivedRow — done items in .tcard done style
───────────────────────────────────────────── */
function ArchivedRow({ todo, onRestore, onDelete, canEdit }) {

  return (
    <div className="qq-archived-row">
      <span className="qq-archive-state" aria-label="Hotovo"><Check size={14}/></span>
      <div className="tcard-body"><div className="tcard-title">{todo.text}</div></div>
      {canEdit && <div className="qq-archive-actions">
        <button type="button" className="qq-ghost-btn" onClick={() => onRestore(todo.id)}>Obnovit</button>
        <button type="button" className="icon-btn" aria-label={`Smazat · ${todo.text}`} onClick={() => onDelete(todo.id)}><Trash2 size={16}/></button>
      </div>}
    </div>
  );

}

/* ─────────────────────────────────────────────
   QuickTodosPage
───────────────────────────────────────────── */
const SWIPE_HINT_KEY = "qt:swipe-hint-shown";

const PRIORITY_ORDER = { high: 0, medium: 1, low: 2, "": 3, null: 3 };

export default function QuickTodosPage() {
  const {userId, activeWorkspaceId, uiSettings} = useApp();
  const content = <QuickTodosWorkspace key={preferenceKey(userId,activeWorkspaceId)}/>;
  return <DesignRoot settings={uiSettings} className="qq-design">{content}</DesignRoot>;
}

function QuickTodosWorkspace() {
  const app = useApp();
  const { isMobile, quickTodos, projects = [], workspaceMembers = [], addQuickTodo, archiveQuickTodo, restoreQuickTodo, deleteQuickTodo, clearArchivedQuickTodos, addTask, tags, addTag, setTaskDetail, canEditContent, loaded, userId, activeWorkspaceId } = app;
  const { plan, schedule, ready: planReady } = usePlanner(app);
  const confirm = useConfirm();
  const toast = useToast();
  const [input, setInput] = useState("");
  const [panel, setPanel] = useState("");
  const {value:choiceSettings}=useSpaceSettings(userId,activeWorkspaceId);
  const [promoteDraft, setPromoteDraft] = useState(null);
  const [tab, setTab] = useState("active");
  const [smart, setSmart] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [prefs, setPrefs] = useState(()=>readPreferences(preferenceKey(userId,activeWorkspaceId)));
  usePrefsReload(preferenceKey(userId,activeWorkspaceId),()=>setPrefs(readPreferences(preferenceKey(userId,activeWorkspaceId))));
  const [searchOpen, setSearchOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [filterTagsOpen, setFilterTagsOpen] = useState(false);
  const submitLock = useRef(false);
  const savePrefs = (next) => {
    try { localStorage.setItem(preferenceKey(userId,activeWorkspaceId),JSON.stringify(next));setPrefs(next);return true; }
    catch {toast("Předvolby se nepodařilo uložit.","error");return false;}
  };
  const favoriteItem = (item) => savePrefs({...prefs,favorites:prefs.favorites.some(f=>fold(f.text)===fold(item.text))?prefs.favorites.filter(f=>fold(f.text)!==fold(item.text)):[...prefs.favorites,shortcut(item)]});
  const [expanded, setExpanded] = useState(false);
  const [detailField, setDetailField] = useState("");
  const [priority, setPriority] = useState(null);
  const [dueDate, setDueDate] = useState("");
  const [tagsRaw, setTagsRaw] = useState("");
  const [description, setDescription] = useState("");
  const [showSwipeHint, setShowSwipeHint] = useState(false);
  const [hintOffset, setHintOffset] = useState(0);
  const [sortBy, setSortBy] = useState("created");
  const [filterPrio, setFilterPrio] = useState(null);
  const [filterTag, setFilterTag] = useState("all");
  const [search, setSearch] = useState("");
  const [promotingIds, setPromotingIds] = useState(() => new Set());
  const [partialVersion, setPartialVersion] = useState(0);
  const inputRef = useRef(null);
  const promoteInFlightRef = useRef(new Set());
  const scopeTokenRef = useRef(0);

  useLayoutEffect(() => {
    const inFlight = promoteInFlightRef.current;
    return () => { scopeTokenRef.current += 1; inFlight.clear(); };
  }, []);

  const partialIds = React.useMemo(() => {
    void partialVersion;
    const partials = new Set();
    for (const q of quickTodos) {
      if (!q.done && loadPromotedQuickTodoRecord(userId, activeWorkspaceId, q.id)) {
        partials.add(q.id);
      }
    }
    return partials;
  }, [quickTodos, userId, activeWorkspaceId, partialVersion]);

  const prevTodosLenRef = useRef(quickTodos.length);
  const [newestTodoId, setNewestTodoId] = useState(null);

  useEffect(() => {
    if (quickTodos.length > prevTodosLenRef.current) {
      const newId = quickTodos[quickTodos.length - 1]?.id ?? null;
      setTimeout(() => setNewestTodoId(newId), 0);
      const timer = setTimeout(() => setNewestTodoId(null), 400);
      prevTodosLenRef.current = quickTodos.length;
      return () => clearTimeout(timer);
    }
    prevTodosLenRef.current = quickTodos.length;
  }, [quickTodos]);

  const rawActive = quickTodos.filter((q) => !q.done);
  const archived = quickTodos.filter((q) => q.done);

  const createWorkspaceTagIfMissing = (name, chosenColor) => {
    const trimmed = name.trim();
    if (!trimmed || !canEditContent) return;
    const exists = tags.some((tg) => fold(tg.name) === fold(trimmed));
    if (!exists && addTag) {
      const palette = ["#e11d48", "#db2777", "#c084fc", "#6366f1", "#3b82f6", "#06b6d4", "#14b8a6", "#10b981", "#f59e0b", "#f97316"];
      addTag({ name: trimmed, color: chosenColor || palette[Math.floor(Math.random() * palette.length)] });
    }
  };
  const marks = useTagMarks();
  const allQuickTags = React.useMemo(() => {
    const byKey = new Map();
    for (const tg of tags || []) {
      if (tg?.name && !byKey.has(fold(tg.name))) {
        byKey.set(fold(tg.name), { id: tg.name, name: tg.name, icon: marks[tg.id]?.icon, color: tg.color || "var(--zt-action)" });
      }
    }
    for (const q of quickTodos) {
      for (const name of q.tags || []) {
        if (name && !byKey.has(fold(name))) {
          byKey.set(fold(name), { id: name, name, color: "var(--zt-action)" });
        }
      }
    }
    return [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name, "cs"));
  }, [marks, tags, quickTodos]);

  const active = React.useMemo(() => {
    let list = filterPrio === "none"
      ? rawActive.filter((q) => !q.priority)
      : filterPrio
        ? rawActive.filter((q) => q.priority === filterPrio)
        : rawActive;
    if (filterTag && filterTag !== "all") {
      const target = fold(filterTag);
      list = list.filter((q) => (q.tags || []).some((t) => fold(t) === target));
    }
    if (tab === "today") list = list.filter(q=>q.dueDate && q.dueDate <= localDay());
    if (search.trim()) {
      const s = fold(search.trim());
      list = list.filter(q => fold([q.text,q.description,...(q.tags||[])].join(" ")).includes(s));
    }
    if (sortBy === "priority") {
      list = [...list].sort((a, b) => (PRIORITY_ORDER[a.priority] ?? 3) - (PRIORITY_ORDER[b.priority] ?? 3));
    } else if (sortBy === "due") {
      list = [...list].sort((a, b) => {
        if (!a.dueDate && !b.dueDate) return 0;
        if (!a.dueDate) return 1;
        if (!b.dueDate) return -1;
        return a.dueDate.localeCompare(b.dueDate);
      });
    }
    return list;
  }, [rawActive, sortBy, filterPrio, filterTag, search, tab]);

  // Při řazení podle priority má přednost zvolené pořadí, jinak se seznam dělí podle termínu.
  const dueGroups = sortBy !== "priority" ? groupByDue(active) : [];
  const groups = dueGroups.length > 1 || (dueGroups.length === 1 && dueGroups[0].key !== "none") ? dueGroups : [{ key: "all", label: "", items: active }];

  useEffect(() => {  }, [isMobile]);

  useEffect(() => {
    if (!isMobile || !canEditContent || globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    if (sessionStorage.getItem(SWIPE_HINT_KEY)) return;
    if (active.length === 0) return;
    const t1 = setTimeout(() => setShowSwipeHint(true), 800);
    return () => clearTimeout(t1);
  }, [isMobile, active.length, canEditContent]);

  useEffect(() => {
    if (!showSwipeHint) return;
    const t1 = setTimeout(() => setHintOffset(0), 100);
    const t2 = setTimeout(() => setHintOffset(0), 900);
    const t3 = setTimeout(() => { setShowSwipeHint(false); sessionStorage.setItem(SWIPE_HINT_KEY, "1"); }, 1600);
    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); };
  }, [showSwipeHint]);

  const resetForm = () => {
    setInput(""); setPriority(null); setDueDate(""); setTagsRaw(""); setDescription(""); setExpanded(false);
    inputRef.current?.focus();
  };

  const extras = { priority: priority || null, dueDate: dueDate || null, tags: uniqueTags(tagsRaw.split(",")), description: description.trim() || null };
  const smartParsed = parseCapture(input,extras,true);
  const parsed = smart ? smartParsed : parseCapture(input,extras,false);
  const submitItems = async (items, fromInput = false) => {
    if (!items.length || !canEditContent || submitLock.current) return false;
    submitLock.current = true; setSaving(true); setSaveError("");
    const scope = scopeTokenRef.current;
    const failures = [];
    const names = new Set(rawActive.map(q=>fold(q.text)));
    try {
      for (const item of items) {
        if (scopeTokenRef.current !== scope) return false;
        if (!fromInput && names.has(fold(item.text))) continue;
        const created = addQuickTodo(item.text, item);
        const result = created && (created.committed ? await created.committed : {ok:true});
        if (scopeTokenRef.current !== scope) return false;
        if (!result?.ok) failures.push(item);
        else names.add(fold(item.text));
      }
      if (failures.length) {
        if (fromInput) setInput(failures.map(item=>item.rawText || item.text).join("\n"));
        setSaveError(`Nepodařilo se uložit ${failures.length} položek. Zkus to znovu.`);
        return false;
      }
      if (fromInput) resetForm();
      setTab("active");
      return true;
    } finally { submitLock.current=false; if (scopeTokenRef.current === scope) setSaving(false); }
  };
  const summary = captureSummary(parsed, extras);
  const dueToday = rawActive.filter(q => q.dueDate && q.dueDate <= localDay()).length;
  const handleAdd = () => submitItems(parsed,true);

  const handlePromoteToTask = useCallback(async (todo, taskOptions = null) => {
    if (!canEditContent || !todo?.id) return;
    if (promoteInFlightRef.current.has(todo.id)) return;

    const reqScopeToken = scopeTokenRef.current;
    setPromotingIds((prev) => new Set(prev).add(todo.id));
    try {
      const res = await promoteQuickTodoToTask({
        todo,
        taskOptions,
        tags,
        userId,
        activeWorkspaceId,
        canEditContent,
        addTask,
        archiveQuickTodo,
        scheduleTask: (id, date) => (planReady && plan.dates[id]?.date === date) || schedule([{ id, date }]),
        findTaskById: userId ? fetchTaskById : null,
        inFlightSet: promoteInFlightRef.current,
        isStillActive: () => scopeTokenRef.current === reqScopeToken,
      });

      if (scopeTokenRef.current !== reqScopeToken) return;

      if(taskOptions && res.taskId && (res.ok||res.partial)){
        try{await savedChoice({userId,activeWorkspaceId},res.taskId,todo.text,taskOptions.contact,choiceSettings.suggestions!==false);}
        catch{toast("Kontakt se nepodařilo propojit. Zkontroluj detail úkolu.","warning");}
        if(scopeTokenRef.current!==reqScopeToken)return;
      }
      setPartialVersion((v) => v + 1);
      if (res.ok) {
        toast(
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span>
              {res.planDate
                ? `Úkol je v Plánu na ${fmt(res.planDate)}${res.tagsSynced === false ? " (bez štítků)" : ""}`
                : res.resumedFromPartial
                ? "Převod položky dokončen"
                : res.tagsSynced === false
                  ? "Převedeno na úkol (štítky se nepodařilo připojit)"
                  : "Převedeno na úkol"}
            </span>
            {res.taskId && (
              <button
                type="button"
                onClick={() => setTaskDetail(res.taskId)}
                style={{
                  background: "rgba(255,255,255,0.16)",
                  border: "1px solid rgba(255,255,255,0.28)",
                  color: "#fff",
                  borderRadius: 6,
                  padding: "2px 8px",
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                Otevřít
              </button>
            )}
          </div>,
          "success",
        );
      } else if (res.partial) {
        toast(
          res.stage === "schedule_task"
            ? "Úkol je uložený. Den práce se nepodařilo potvrdit. Zkus dokončit převod znovu."
            : "Úkol je uložený, archivaci položky se nepodařilo potvrdit. Zkus dokončit převod znovu.",
          "error",
        );
      } else {
        toast("Úkol se nepodařilo vytvořit", "error");
      }
      if (res.ok || (res.partial && loadPromotedQuickTodoRecord(userId, activeWorkspaceId, todo.id))) {
        setPromoteDraft(null);
      }
      return res;
    } finally {
      setPromotingIds((prev) => {
        if (!prev.has(todo.id)) return prev;
        const next = new Set(prev);
        next.delete(todo.id);
        return next;
      });
    }
  }, [choiceSettings, addTask, archiveQuickTodo, activeWorkspaceId, canEditContent, plan.dates, planReady, schedule, setTaskDetail, tags, toast, userId]);

  function freeMinutes(date) {
    if (!planReady) return null;
    const activeProjectIds = new Set(projects.filter(project => project.status === "active").map(project => project.id));
    const used = app.tasks.reduce((minutes, task) => {
      if (task.workspaceId && task.workspaceId !== activeWorkspaceId) return minutes;
      if (task.status === "deleted" || plan.dates[task.id]?.date !== date) return minutes;
      if (task.projectId && !activeProjectIds.has(task.projectId)) return minutes;
      return minutes + (Number(task.estimateMinutes) || 0);
    }, 0);
    return available(date, plan.capacity, plan.exceptions, plan.weekdays) - used;
  }

  const panelBorder = "var(--border-soft)";
  return (
    <div className={`content ${"qq-root"}`}>

      {/* QuickAdd — Atlas design */}
      <>
        <header className="qq-hero">
          <Silk/>
          <div>
            <h1 className="qq-title">Rychlý seznam</h1>
            <p>{rawActive.length} {rawActive.length === 1 ? "aktivní" : "aktivních"} · {dueToday} na dnes</p>
          </div>
          <div className="qq-progress"><span style={{"--percent": `${quickTodos.length ? archived.length / quickTodos.length * 100 : 0}%`}}/><div><strong>{archived.length} z {quickTodos.length}</strong><small>v archivu</small></div></div>
        </header>
        <div className="qq-capture">
          <div className="qq-capture-row">
            <textarea rows={input.includes("\n") ? 3 : 1} aria-label="Co potřebuješ udělat?" ref={inputRef} value={input} disabled={!canEditContent || saving} onChange={e=>setInput(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();handleAdd();}}} placeholder={canEditContent ? "Co potřebuješ udělat?" : "Jen ke čtení"}/>
            {canEditContent && <button type="button" className="qq-add" aria-label="Přidat položky" disabled={saving} onClick={() => input.trim() ? handleAdd() : inputRef.current?.focus()}><Plus size={20}/><span>Přidat</span></button>}
          </div>
          {canEditContent && <div className="qq-capture-tools">
            {[
              [CalendarDays, "Termín", summary.dueDate && labelDate(summary.dueDate)],
              [Flag, "Priorita", summary.priority && PRIORITY_CONFIG[summary.priority]?.label],
              [Tag, "Štítky", summary.tags.length > 0 && (summary.tags.length === 1 ? summary.tags[0] : `Štítky · ${summary.tags.length}`)],
              [AlignLeft, "Popis", description.trim() && "Popis"],
            ].map(([_Glyph, label, value]) => (
              <button key={label} type="button" disabled={saving} className={value ? "is-set" : undefined} aria-label={value && value !== label ? `${label}: ${value}` : label} onClick={() => setDetailField(label)}><_Glyph size={15}/><span>{value || label}</span></button>
            ))}
          </div>}
        </div>
      </>

      {/* Expanded extras — production feature, hidden behind toggle */}
      {expanded && canEditContent && (
        <div style={{
          background: "var(--surface)",
          border: `1px solid ${panelBorder}`,
          borderRadius: "var(--r, 14px)",
          padding: "14px 18px",
          marginBottom: 16,
          display: "flex", flexDirection: "column", gap: 10,
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Icon name="flag" size={13} color="var(--text-3)" strokeWidth={2} />
            <span style={{ fontSize: 13, color: "var(--text-3)", width: 56 }}>Priorita</span>
            <div style={{ display: "flex", gap: 6 }}>
              {Object.entries(PRIORITY_CONFIG).map(([key, cfg]) => (
                <button
                  key={key}
                  onClick={() => setPriority(priority === key ? null : key)}
                  className={`chip ${priority === key ? "active" : ""}`}
                  style={priority === key ? { borderColor: cfg.color, color: cfg.color } : undefined}
                >
                  {cfg.label}
                </button>
              ))}
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Icon name="calendar" size={13} color="var(--text-3)" strokeWidth={2} />
            <span style={{ fontSize: 13, color: "var(--text-3)", width: 56 }}>Datum</span>
            <DateField compact label="Datum" clearLabel="Bez termínu" value={dueDate} onChange={setDueDate} />
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Icon name="tag" size={13} color="var(--text-3)" strokeWidth={2} />
            <span style={{ fontSize: 13, color: "var(--text-3)", width: 56 }}>Tagy</span>
            <input
              value={tagsRaw} onChange={(e) => setTagsRaw(e.target.value)}
              placeholder="nakup, práce, osobní…"
              className="detail-input" style={{ flex: 1 }}
            />
          </div>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
            <Icon name="align-left" size={13} color="var(--text-3)" strokeWidth={2} style={{ marginTop: 6 }} />
            <span style={{ fontSize: 13, color: "var(--text-3)", width: 56, paddingTop: 6 }}>Popisek</span>
            <textarea
              value={description} onChange={(e) => setDescription(e.target.value)}
              placeholder="Krátká poznámka…" rows={2}
              className="detail-input" style={{ flex: 1, resize: "vertical" }}
            />
          </div>
          <div className="row" style={{ justifyContent: "flex-end", gap: 6 }}>
            <button className="btn" onClick={() => setExpanded(false)}>Zrušit</button>
            <button className="btn primary" onClick={handleAdd} disabled={!input.trim() || !canEditContent}>
              <Icon name="plus" size={13} color="currentColor" strokeWidth={2.5} /> Přidat
            </button>
          </div>
        </div>
      )}

      {detailField && canEditContent && (
        <Dialog
          open
          title={detailField}
          subtitle={detailField === "Štítky" ? (input?.trim() || undefined) : undefined}
          onClose={() => setDetailField("")}
          footer={detailField === "Popis" ? <Button onClick={() => setDetailField("")}>Hotovo</Button> : undefined}
        >
            {detailField === "Termín" && <DueChoice value={dueDate} onChange={(due) => { setDueDate(due); setDetailField(""); }} />}
            {detailField === "Priorita" && <ChoiceList label="Priorita" options={priorityOptions} value={priority || ""} onChange={(v) => { setPriority(v || null); setDetailField(""); }} />}
            {detailField === "Štítky" && (
              <TagsPickerSheet
                tags={allQuickTags}
                selectedIds={allQuickTags
                  .filter((tg) => uniqueTags(tagsRaw.split(",")).some((n) => fold(n) === fold(tg.name)))
                  .map((tg) => tg.id)}
                canEditContent={canEditContent}
                onToggleTag={(tagName) => {
                  const current = uniqueTags(tagsRaw.split(","));
                  const exists = current.some((n) => fold(n) === fold(tagName));
                  setTagsRaw((exists ? current.filter((n) => fold(n) !== fold(tagName)) : [...current, tagName]).join(", "));
                }}
                onCreateTag={(name, chosenColor) => {
                  const trimmed = name.trim();
                  if (!trimmed || !canEditContent) return;
                  const exists = tags.some((tg) => fold(tg.name) === fold(trimmed));
                  if (!exists && addTag) {
                    const palette = ["#e11d48", "#db2777", "#c084fc", "#6366f1", "#3b82f6", "#06b6d4", "#14b8a6", "#10b981", "#f59e0b", "#f97316"];
                    addTag({ name: trimmed, color: chosenColor || palette[Math.floor(Math.random() * palette.length)] });
                  }
                  const current = uniqueTags(tagsRaw.split(","));
                  if (!current.some((n) => fold(n) === fold(trimmed))) {
                    setTagsRaw([...current, trimmed].join(", "));
                  }
                }}
                onDone={() => setDetailField("")}
              />
            )}
            {detailField === "Popis" && (
              <Field label="Popis položky">
                <textarea className="detail-input" rows={4} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Doplň podrobnosti…" />
              </Field>
            )}
        </Dialog>
      )}
      {input.trim() && (smartParsed.length>1 || smartParsed[0]?.text!==input.trim()) && <div className="qq-preview"><span>{parsed.length} {parsed.length===1 ? "položka" : "položek"} · {parsed.map(i=>i.text).join(" / ")}</span><button type="button" onClick={()=>setSmart(!smart)}>{smart ? "Použít původní text" : "Chytré zadání"}</button></div>}
      {saveError && <p className="qq-danger" role="alert">{saveError}</p>}
      <div className="qq-toolbar"><div className="qq-tabs" role="group" aria-label="Zobrazení rychlého seznamu">{[["active","Aktivní",rawActive.length],["today","Dnes",dueToday],["archive","Archiv",archived.length]].map(([key,label,count])=><button key={key} aria-pressed={tab===key} onClick={()=>setTab(key)}>{label} <small>{count}</small></button>)}</div><IconButton label="Hledat" icon={Search} aria-pressed={searchOpen} onClick={()=>{setSearchOpen(!searchOpen);if(searchOpen)setSearch("");}}/><IconButton label="Filtry a řazení" icon={Settings2} aria-pressed={filterOpen} onClick={()=>setFilterOpen(!filterOpen)}/></div>
      {searchOpen && <input className="detail-input qq-search" aria-label="Hledat v seznamu" placeholder="Hledat…" value={search} onChange={e=>setSearch(e.target.value)}/>}
      {filterOpen && (
        <Dialog
          open
          title="Filtry a řazení"
          onClose={() => setFilterOpen(false)}
          footer={<>
            <Button variant="secondary" onClick={() => { setSortBy("created"); setFilterPrio(null); setFilterTag("all"); }}>Vymazat filtry</Button>
            <Button onClick={() => setFilterOpen(false)}>Zobrazit · {active.length}</Button>
          </>}
        >
          <Field label="Řazení">
            <Select
              aria-label="Řadit"
              value={sortBy}
              onChange={setSortBy}
              options={[
                { value: "created", label: "Nejnovější", icon: <Clock /> },
                { value: "priority", label: "Priorita", icon: <Flag /> },
                { value: "due", label: "Termín", icon: <CalendarDays /> },
              ]}
            />
          </Field>
          <div className="zt-field">
            <span className="zt-group-label">Priorita</span>
            <ChoiceTiles label="Priorita" value={filterPrio} onChange={(v) => setFilterPrio((prev) => (prev === v ? null : v))}
              options={priorityOptions.map((o) => ({ ...o, value: o.value || "none" }))} />
          </div>
          <Field label="Štítek">
            <PickerRow icon={Tag} empty={filterTag === "all"} onClick={() => setFilterTagsOpen(true)}>{filterTag === "all" ? "Všechny štítky" : filterTag}</PickerRow>
          </Field>
          {filterTagsOpen && (
            <Dialog open title="Štítek" onClose={() => setFilterTagsOpen(false)}>
              <TagsPickerSheet
                tags={allQuickTags}
                selectedIds={filterTag === "all" ? [] : [filterTag]}
                single
                canEditContent
                onToggleTag={(tagName) => {
                  setFilterTag((prev) => (prev === tagName ? "all" : tagName));
                  setFilterTagsOpen(false);
                }}
                onDone={() => setFilterTagsOpen(false)}
              />
            </Dialog>
          )}
        </Dialog>
      )}
      {/* Sort + filter controls — only shown when there's something to sort/filter */}

      {/* Active todos — Atlas .tcard cards */}
      {(tab !== "archive") && loaded && rawActive.length === 0 && archived.length === 0 && (
        <EmptyState
          type="todos"
          title="Žádné položky"
          description="Napiš co potřebuješ a stiskni Enter nebo klikni na + Přidat."
          action={() => inputRef.current?.focus()}
          actionLabel="Vytvořit první úkol"
        />
      )}

      {(tab !== "archive") && loaded && rawActive.length === 0 && archived.length > 0 && (
        <EmptyState type="done" title="Vše splněno!" description="Skvělá práce!" />
      )}

      {(tab !== "archive") && rawActive.length > 0 && active.length === 0 && (
        <div style={{ textAlign: "center", padding: "24px 20px", color: "var(--text-3)", fontSize: 13 }}>
          Žádné položky neodpovídají filtru.
          <button onClick={() => { setFilterPrio(null); setSearch(""); }} style={{ marginLeft: 8, background: "none", border: "none", color: "var(--accent)", cursor: "pointer", fontSize: 13 }}>Zrušit filtry</button>
        </div>
      )}

      {(tab !== "archive") && isMobile && showSwipeHint && active.length > 0 && (
        <div style={{
          display: "flex", alignItems: "center", gap: 8,
          padding: "8px 12px", borderRadius: "var(--zr-2)", marginBottom: 14,
          background: "var(--accent-soft)", border: "1px solid var(--border)",
          fontSize: 12, color: "var(--accent)", fontWeight: 600,
          animation: "none",
        }}>
          <Icon name="arrow-left" size={13} color={"currentColor"} strokeWidth={2.5} />
          Přejeď doleva pro splnění
        </div>
      )}

      {(tab !== "archive") && (!loaded ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {[...Array(5)].map((_, i) => {
            const skVars = { "--sk-base": "var(--bg-2)", "--sk-hl": "var(--surface)" };
            return (
              <div key={i} style={{ padding: "11px 14px", borderRadius: 10, border: "1px solid var(--border)", background: "var(--surface)", display: "flex", alignItems: "center", gap: 12, ...skVars }}>
                <div className="skeleton" style={{ width: 18, height: 18, borderRadius: "50%" }} />
                <div className="skeleton" style={{ height: 13, width: `${55 + (i * 7) % 30}%`, borderRadius: 6 }} />
              </div>
            );
          })}
        </div>
      ) : (
        groups.map((group, groupIndex) => <section key={group.key} className="qq-group" aria-label={group.label || undefined}>
          {group.label && <h2 className={`qq-group-title is-${group.key}`}>{React.createElement(GROUP_ICONS[group.key], { size: 15 })} {group.label} <small>{group.items.length}</small></h2>}
          <div className="tcards">
            {group.items.map((todo, i) => { const idx = groupIndex ? i + 1 : i; return (
              <div
                key={todo.id}
                className={`list-item-enter${todo.id === newestTodoId ? " task-slide-in" : ""}`}
                style={{
                  "--item-index": Math.min(idx, 7),
                  ...(todo.id === newestTodoId ? { animationDelay: "0ms" } : {}),
                }}
              >
                <QuickTodoCard
                  todo={todo}
                  onArchive={archiveQuickTodo}
                  onDelete={deleteQuickTodo}
                  onPromote={canEditContent ? item => !partialIds.has(item.id) ? setPromoteDraft(item) : handlePromoteToTask(item) : null}
                  isPromoting={promotingIds.has(todo.id)}
                  isPartialPromote={partialIds.has(todo.id)}
                  isMobile={isMobile}
                  canEdit={canEditContent}
                  hintOffset={idx === 0 && showSwipeHint ? hintOffset : 0}
                  rightSwipe={prefs.rightSwipe}
                  onFavorite={favoriteItem}
                  favorite={prefs.favorites.some(f=>fold(f.text)===fold(todo.text))}
                  tagOptions={allQuickTags}
                  onCreateTag={createWorkspaceTagIfMissing}
                />
              </div>
            ); })}
          </div>
        </section>)
      ))}

      {/* Archived section */}
      {(tab === "archive") && archived.length > 0 && (
        <div style={{ marginTop: 28 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
            <button
              onClick={() => setTab("active")}
              style={{
                display: "flex", alignItems: "center", gap: 7,
                background: "none", border: "none", color: "var(--text-3)",
                fontSize: 13, fontWeight: 700, letterSpacing: ".06em",
                textTransform: "uppercase", cursor: "pointer", padding: "2px 0",
              }}
            >
              <Icon name="chevron-right" size={13} color="var(--text-3)" strokeWidth={2} />
              Archiv
              <span style={{ background: "var(--bg-2)", border: "1px solid var(--border-soft)", borderRadius: 6, padding: "1px 7px", fontSize: 12, fontWeight: 500 }}>
                {archived.length}
              </span>
            </button>
            {canEditContent && (
              <button
                onClick={async () => {
                  const ok = await confirm(`Smazat všech ${archived.length} archivovaných položek?`);
                  if (ok) clearArchivedQuickTodos();
                }}
                style={{ marginLeft: "auto", background: "none", border: "none", color: "var(--text-3)", fontSize: 13, cursor: "pointer", padding: "2px 0" }}
              >
                Smazat vše
              </button>
            )}
          </div>

          <div className="tcards qq-archive-list">
              {archived.filter(q=>fold([q.text,q.description,...(q.tags||[])].join(" ")).includes(fold(search))).map((todo) => (
                <ArchivedRow key={todo.id} todo={todo} onRestore={restoreQuickTodo} onDelete={deleteQuickTodo} canEdit={canEditContent} />
              ))}
            </div>
        </div>
      )}
      {tab === "archive" && !archived.length && <EmptyState type="todos" title="Archiv je prázdný" description="Dokončené položky najdeš tady."/>}
      {canEditContent && <button className="qq-shortcuts-btn" onClick={()=>setPanel("favorites")}><History size={16}/> Zkratky, historie a vlastní sady</button>}
      {promoteDraft && canEditContent && <QuickPromoteDialog app={app} key={promoteDraft.id} todo={promoteDraft} tags={tags} userId={userId} projects={projects.filter(p=>!p.archived && (!p.status || p.status==="active"))} members={workspaceMembers} freeMinutes={freeMinutes} busy={promotingIds.has(promoteDraft.id)} onClose={()=>setPromoteDraft(null)} onPromote={handlePromoteToTask}/>}
      {panel && canEditContent && (
        <QuickPanel
          value={panel}
          onChange={handleAdd}
          onClose={() => setPanel("")}
          input={input}
          setInput={setInput}
          onSubmit={submitItems}
          archived={archived}
          active={rawActive}
          prefs={prefs}
          savePrefs={savePrefs}
          canEdit={canEditContent}
          saving={saving}
          error={saveError}
          tags={allQuickTags}
          dueDate={dueDate}
          setDueDate={setDueDate}
          priority={priority}
          setPriority={setPriority}
          description={description}
          setDescription={setDescription}
          parsed={parsed}
          smart={smart}
          setSmart={setSmart}
          tagsRaw={tagsRaw}
          setTagsRaw={setTagsRaw}
          onCreateTag={createWorkspaceTagIfMissing}
        />
      )}
    </div>
  );
}
