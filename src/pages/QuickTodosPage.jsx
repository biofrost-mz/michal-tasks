import React, { useState, useRef, useCallback, useEffect, useLayoutEffect } from 'react'
import { ArrowUp, Plus, CalendarDays, ChevronRight, Flag, Tag, AlignLeft, Search, Settings2, MoreHorizontal, Star, Pencil, ArrowUpRight, Trash2, Check, History } from 'lucide-react'
import { DesignRoot } from '../design/DesignRoot.jsx'
import { Dialog, Field, IconButton, Select } from '../design/Controls.jsx'
import TagsPickerSheet from '../components/task-drawer/TagsPickerSheet.jsx'
import { Button } from '../components/ui/index.js'
import { Silk } from './TeamArt.jsx'
import QuickPanel from './quick/QuickPanel.jsx'
import QuickPromoteDialog from './quick/QuickPromoteDialog.jsx'
import { quickPilot, fold, localDay, labelDate, parseCapture, uniqueTags, shortcut, preferenceKey, readPreferences } from './quick/model.js'
import './quick/quick.css'
import { SkeletonLine } from '../components/Skeleton.jsx'
import { useApp } from '../context/AppContext.jsx'
import { useToast } from '../components/Toast.jsx'
import Icon from '../components/Icon.jsx'
import { PrioChip, TagPill } from '../components/atlas/AtlasTaskCard.jsx'
import EmptyState from '../components/EmptyState.jsx'
import { triggerConfettiBurst } from '../utils.js'
import { useConfirm } from '../components/Confirm.jsx'
import { SectionLabel } from "../components/ui/index.js"
import { loadPromotedQuickTodoRecord, promoteQuickTodoToTask } from '../services/quickTodoPromoteService.js'
import { fetchTaskById } from '../services/taskService.js'

const PRIORITY_CONFIG = {
  low:    { label: "Nízká",   color: "#22c55e", bg: "#22c55e18" },
  medium: { label: "Střední", color: "#f59e0b", bg: "#f59e0b18" },
  high:   { label: "Vysoká",  color: "#ef4444", bg: "#ef444418" },
};

const MAX_SWIPE = 132;
const COMPLETE_THRESHOLD = 35;

function openNativeDatePicker(input) {
  try {
    input.showPicker?.();
  } catch {
    // Some browsers expose showPicker but block it outside trusted gestures.
  }
}

/* ─────────────────────────────────────────────
   QuickTodoCard — Atlas .tcard design with swipe support
───────────────────────────────────────────── */
function QuickTodoCard({ todo, onArchive, onDelete, onPromote, isPromoting = false, isPartialPromote = false, isMobile, canEdit, hintOffset = 0, rightSwipe = "off", onFavorite, favorite = false, tagOptions = [], onCreateTag }) {
  const { updateQuickTodo, restoreQuickTodo } = useApp();
  const toast = useToast();
  const confirm = useConfirm();
  const [menu, setMenu] = useState(false);
  const [editTagsOpen, setEditTagsOpen] = useState(false);
  const [expandedRow, setExpandedRow] = useState(false);
  const hasMore = quickPilot && (todo.tags?.length > 2 || todo.tags?.some(tag => tag.length > 18) || todo.description?.length > 64 || todo.text?.length > 65);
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
      toast(<div style={{display:"flex",alignItems:"center",gap:12}}><span>Položka byla dokončena</span><button type="button" className="btn" onClick={e=>{e.stopPropagation();restoreQuickTodo(todo.id);}}>Zpět</button></div>,"success");
    }, 180);
  }, [canEdit, onArchive, todo.id, toast, restoreQuickTodo]);

  const onPointerDown = (e) => {
    if (exiting || !canEdit) return;
    if (e.button !== undefined && e.button !== 0) return;
    if (e.target.closest?.("button, input, textarea, select, a")) return;
    if (quickPilot && e.pointerType !== "mouse" && (e.clientX <= 30 || e.clientX >= window.innerWidth - 30)) return;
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
      if (absX < (quickPilot ? 8 : 3) && absY < (quickPilot ? 8 : 3)) return;
      if (absY > (quickPilot ? absX : absX * 4.0) || (diff >= 0 && (!quickPilot || rightSwipe === "off"))) {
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
    const currentX = quickPilot && rightSwipe !== "off" ? diff : Math.min(0, diff);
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
    } else if (quickPilot && swipeAxisRef.current === "x" && finalX >= 65 && rightSwipe !== "off") {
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
  const pastThreshold = (offsetX + hintOffset) < -COMPLETE_THRESHOLD;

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

    if (quickPilot) {
      const currentTags = uniqueTags(editTags.split(","));
      const toggleEditTag = (name) => {
        const exists = currentTags.some((t) => fold(t) === fold(name));
        setEditTags(
          (exists ? currentTags.filter((t) => fold(t) !== fold(name)) : [...currentTags, name]).join(", "),
        );
      };
      const dueChoices = [
        ["Dnes", localDay()],
        ["Zítra", localDay(1)],
        ["Pozítří", localDay(2)],
        ["Bez termínu", ""],
      ];
      const prioChoices = [
        ["high", PRIORITY_CONFIG.high?.label || "Vysoká", PRIORITY_CONFIG.high?.color || "#ef4444"],
        ["medium", PRIORITY_CONFIG.medium?.label || "Střední", PRIORITY_CONFIG.medium?.color || "#f59e0b"],
        ["low", PRIORITY_CONFIG.low?.label || "Nízká", PRIORITY_CONFIG.low?.color || "#22c55e"],
        ["", "Bez priority", "var(--zt-muted)"],
      ];

      return (
        <Dialog
          open
          title="Upravit položku"
          className="qq-edit-dialog"
          onClose={cancelEdit}
          footer={(
            <div className="qq-dialog-split-foot">
              <button type="button" className="qq-ghost-btn" onClick={cancelEdit}>Zrušit</button>
              <button type="button" className="qq-primary-pill" disabled={!editText.trim()} onClick={saveEdit}>Uložit</button>
            </div>
          )}
        >
          <div className="qq-panel qq-edit-sheet">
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
            <div className="qq-field-block">
              <label className="qq-field-label" htmlFor={`qq-edit-due-${todo.id}`}>Termín</label>
              <input
                id={`qq-edit-due-${todo.id}`}
                type="date"
                className="detail-input"
                value={editDue}
                onChange={(e) => setEditDue(e.target.value)}
              />
              <div className="qq-date-pills">
                {dueChoices.map(([label, date]) => (
                  <button
                    key={label}
                    type="button"
                    className={`qq-date-pill ${editDue === date ? "is-active" : ""}`}
                    onClick={() => setEditDue(date)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="qq-field-block">
              <span className="qq-field-label">Priorita</span>
              <div className="qq-prio-grid">
                {prioChoices.map(([key, label, color]) => (
                  <button
                    key={key || "none"}
                    type="button"
                    className={`qq-prio-btn ${(editPrio || "") === key ? "is-active" : ""}`}
                    aria-pressed={(editPrio || "") === key}
                    onClick={() => setEditPrio(key)}
                  >
                    <Flag size={15} style={{ color, flexShrink: 0 }} aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="qq-field-block">
              <span className="qq-field-label">Štítky</span>
              <button
                type="button"
                className="qq-picker-row"
                onClick={() => setEditTagsOpen(true)}
              >
                <Tag size={16} style={{ color: "var(--zt-action)", flexShrink: 0 }} aria-hidden="true" />
                <span className="qq-picker-row-val">
                  {currentTags.length === 0 ? "Vybrat štítky…" : currentTags.join(", ")}
                </span>
                <ChevronRight size={16} style={{ color: "var(--zt-muted)", flexShrink: 0 }} aria-hidden="true" />
              </button>
            </div>
          </div>
          {editTagsOpen && (
            <Dialog
              open
              title="Štítky"
              subtitle={editText?.trim() || todo?.text}
              className="zt-tags-dialog"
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

    return (
      <div
        className="tcard todo editing"
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "stretch",
          gap: "18px",
          padding: isMobile ? "16px" : "20px 24px",
          background: "var(--surface)",
          border: "1px solid var(--accent)",
          boxShadow: "0 12px 32px rgba(0, 0, 0, 0.25)",
          animation: "pop .2s ease-out",
          cursor: "default"
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          {/* Title Field */}
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <SectionLabel>
              Název
            </SectionLabel>
            <input
              autoFocus
              className="detail-input"
              value={editText}
              onChange={(e) => setEditText(e.target.value)}
              placeholder="Co je potřeba udělat…"
              style={{ padding: "10px 14px", fontSize: "14px" }}
            />
          </div>

          {/* Description Field */}
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <SectionLabel>
              Popis
            </SectionLabel>
            <textarea
              className="detail-input"
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
              placeholder="Doplňující informace nebo poznámka…"
              rows={2}
              style={{ padding: "10px 14px", fontSize: "13.5px", resize: "vertical" }}
            />
          </div>

          {/* Meta Fields (Responsive Grid) */}
          <div style={isMobile ? { display: "flex", flexDirection: "column", gap: "14px" } : { display: "grid", gridTemplateColumns: "1.2fr 1fr", gap: "20px" }}>
            {/* Priority Column */}
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <SectionLabel>
                Priorita
              </SectionLabel>
              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                {Object.entries(PRIORITY_CONFIG).map(([key, cfg]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setEditPrio(editPrio === key ? "" : key)}
                    className={`chip ${editPrio === key ? "active" : ""}`}
                    style={{
                      padding: "8px 14px",
                      fontSize: "12px",
                      fontWeight: 600,
                      borderRadius: "8px",
                      borderColor: editPrio === key ? cfg.color : "var(--border-soft)",
                      color: editPrio === key ? cfg.color : "var(--text-2)",
                      background: editPrio === key ? cfg.bg : "transparent",
                    }}
                  >
                    {cfg.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Due Date Column */}
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <SectionLabel>
                Termín splnění
              </SectionLabel>
              <input
                type="date"
                className="detail-input"
                value={editDue}
                onChange={(e) => setEditDue(e.target.value)}
                style={{ padding: "8px 12px", fontSize: "13px" }}
                onClick={(e) => openNativeDatePicker(e.target)}
              />
            </div>
          </div>

          {/* Tags Field */}
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <SectionLabel>
              Tagy
            </SectionLabel>
            <input
              className="detail-input"
              value={editTags}
              onChange={(e) => setEditTags(e.target.value)}
              placeholder="nakup, osobni, prace (oddělené čárkou)"
              style={{ padding: "10px 14px", fontSize: "13px" }}
            />
          </div>
        </div>

        {/* Action Buttons Row */}
        <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end", marginTop: "8px", borderTop: "1px solid var(--border-soft)", paddingTop: "14px" }}>
          <button
            className="btn"
            style={{ padding: "8px 16px", fontSize: "13px", fontWeight: 600, borderRadius: "8px", minWidth: "80px" }}
            onClick={() => {
              setEditText(todo.text || "");
              setEditDesc(todo.description || "");
              setEditPrio(todo.priority || "");
              setEditDue(todo.dueDate || "");
              setEditTags(todo.tags ? todo.tags.join(", ") : "");
              setIsEditing(false);
            }}
          >
            Zrušit
          </button>
          <button
            className="btn primary"
            style={{ padding: "8px 20px", fontSize: "13px", fontWeight: 600, borderRadius: "8px", background: "var(--accent)", color: "var(--bg)", minWidth: "90px" }}
            onClick={async () => {
              if (!canEdit) return;
              const text = editText.trim();
              if (!text) return;
              const tags = editTags
                .split(",")
                .map((s) => s.trim().replace(/^#/, ""))
                .filter(Boolean);

              const result = await updateQuickTodo(todo.id, {
                text,
                description: editDesc.trim() || null,
                priority: editPrio || null,
                dueDate: editDue || null,
                tags: tags.length ? tags : null,
              });
              if(result?.ok) setIsEditing(false);
            }}
          >
            Uložit
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`quick-todo-swipe-shell${quickPilot && offsetX > 0 ? " qq-right" : ""}${swiping ? " is-swiping" : ""}${pastThreshold ? " is-complete-ready" : ""}${exiting ? " is-exiting" : ""}`}
      style={{
        "--drag-x": exiting ? "-115%" : `${offsetX + hintOffset}px`,
        "--swipe-progress": bgOpacity,
        "--swipe-scale": pastThreshold ? 1.04 : 0.7 + swipeFraction * 0.22,
      }}
    >
      <div className="quick-todo-swipe-bg" aria-hidden="true">
        <div className="quick-todo-swipe-action">
          <div className="quick-todo-swipe-icon">
            <Icon name="check" size={14} color="#ecfdf5" strokeWidth={3} />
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
        <button type="button" className="tcard-state qq-state" aria-label="Označit jako hotové" disabled={!canEdit}
          onClick={(e) => {
            e.stopPropagation();
            triggerConfettiBurst(e);
            triggerArchive();
          }}
          title={canEdit ? "Označit jako hotové" : "Jen ke čtení"}
        />
        <div className="tcard-body" data-collapsed={hasMore && !expandedRow}>
          <div className="tcard-title">{todo.text}</div>
          {(todo.priority || todo.dueDate || todo.tags?.length || todo.description) && (
            <div className="tcard-meta">
              {!quickPilot && <PrioChip priority={todo.priority} />}
              {todo.dueDate && <span className={`due ${quickPilot && todo.dueDate < localDay() ? "qq-late" : quickPilot && todo.dueDate === localDay() ? "qq-today" : ""}`}>{quickPilot && <CalendarDays size={13}/>} {quickPilot ? labelDate(todo.dueDate) : todo.dueDate}</span>}
              {(hasMore && !expandedRow ? todo.tags?.slice(0,2) : todo.tags)?.map((tag, i) => quickPilot ? <span className="qq-tag" key={i} style={{"--qq-tag-color":tagOptions.find(option=>fold(option.name)===fold(tag))?.color || "var(--zt-action)"}}>{tag}</span> : <TagPill key={i} name={tag} />)}
              {todo.description && (
                <span className="qq-description" style={{ color: "var(--text-3)", fontSize: 13 }}>{quickPilot ? <><AlignLeft size={13}/><span>{todo.description}</span></> : todo.description}</span>
              )}
            </div>
          )}
          {hasMore && <button type="button" className="qq-expand" aria-expanded={expandedRow}
            onClick={event=>{event.stopPropagation();setExpandedRow(!expandedRow);}}>
            {expandedRow ? "Sbalit" : todo.tags?.length>2 ? "Více · +" + (todo.tags.length-2) : "Zobrazit celé"}
          </button>}
        </div>
        <div className="tcard-acts" onClick={(e) => e.stopPropagation()}>
          {quickPilot && todo.priority && <Flag className="qq-priority" size={17} fill="currentColor" style={{color: PRIORITY_CONFIG[todo.priority]?.color}} aria-label={PRIORITY_CONFIG[todo.priority]?.label}/> }
          {quickPilot && canEdit && <IconButton label={`Možnosti · ${todo.text}`} icon={MoreHorizontal} onClick={()=>setMenu(true)}/>}
          {(!quickPilot || isPartialPromote) && onPromote && canEdit && (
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
              {isPromoting ? "Převádím…" : isPartialPromote ? "Dokončit archivaci" : "→ Úkol"}
            </button>
          )}
          {!quickPilot && <div className="stepper">
            <button className="cur todo" title="Aktivní">Todo</button>
            <button onClick={() => triggerArchive()} disabled={!canEdit} title={canEdit ? "Hotovo" : "Jen ke čtení"}>Done</button>
          </div>}
          {!quickPilot && !isMobile && canEdit && (
            <button
              className="icon-btn"
              onClick={() => onDelete(todo.id)}
              title="Smazat"
              style={{ opacity: 0.4 }}
            >
              <Icon name="x" size={13} color="currentColor" strokeWidth={2} />
            </button>
          )}
        </div>
      </div>
      {quickPilot && menu && canEdit && <Dialog open title="Možnosti položky" className="qq-item-menu" onClose={()=>setMenu(false)}><div className="qq-panel"><div className="qq-menu-context"><span className="qq-state-preview"/><div><strong>{todo.text}</strong>{todo.dueDate && <small>{labelDate(todo.dueDate)}</small>}</div></div><button className="qq-menu-row" onClick={()=>{setMenu(false);setIsEditing(true);}}><Pencil size={17}/> Upravit položku</button><button className="qq-menu-row" onClick={()=>{onFavorite?.(todo);setMenu(false);}}><Star size={17}/>{favorite ? "Odebrat z oblíbených" : "Přidat do oblíbených"}</button><button className="qq-menu-row" disabled={isPromoting} onClick={()=>{setMenu(false);onPromote?.(todo);}}><ArrowUpRight size={17}/>{isPartialPromote ? "Dokončit archivaci" : "Převést na úkol"}</button><button className="qq-menu-row" onClick={()=>{setMenu(false);triggerArchive();}}><Check size={17}/> Dokončit</button><button className="qq-menu-row qq-danger" onClick={async()=>{setMenu(false);if(await confirm(`Smazat položku „${todo.text}“?`))onDelete(todo.id);}}><Trash2 size={17}/> Smazat</button></div></Dialog>}
    </div>
  );
}

/* ─────────────────────────────────────────────
   ArchivedRow — done items in .tcard done style
───────────────────────────────────────────── */
function ArchivedRow({ todo, onRestore, onDelete, canEdit }) {
  const [hovered, setHovered] = useState(false);
  if (quickPilot) return (
    <div className="qq-archived-row">
      <span className="qq-archive-state" aria-label="Hotovo"><Check size={14}/></span>
      <div className="tcard-body"><div className="tcard-title">{todo.text}</div></div>
      {canEdit && <div className="qq-archive-actions">
        <button type="button" className="qq-ghost-btn" onClick={() => onRestore(todo.id)}>Obnovit</button>
        <button type="button" className="icon-btn" aria-label={`Smazat · ${todo.text}`} onClick={() => onDelete(todo.id)}><Trash2 size={16}/></button>
      </div>}
    </div>
  );
  return (
    <div
      className="tcard done"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{ opacity: 0.6 }}
    >
      <div className="tcard-state" style={{ cursor: "default" }} />
      <div className="tcard-body">
        <div className="tcard-title" style={{ textDecoration: "line-through", color: "var(--text-3)" }}>
          {todo.text}
        </div>
      </div>
      <div className="tcard-acts" onClick={(e) => e.stopPropagation()}>
        <button
          className="btn"
          onClick={() => onRestore(todo.id)}
          disabled={!canEdit}
          style={{ padding: "4px 10px", fontSize: 11, opacity: quickPilot || hovered ? 1 : 0, transition: "opacity .15s" }}
        >
          Obnovit
        </button>
        {canEdit && (
          <button
            className="icon-btn"
            onClick={() => onDelete(todo.id)}
            style={{ opacity: quickPilot || hovered ? 0.6 : 0, transition: "opacity .15s" }}
          >
            <Icon name="x" size={13} color="#ef4444" strokeWidth={2} />
          </button>
        )}
      </div>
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
  return quickPilot ? <DesignRoot settings={uiSettings} className="qq-design">{content}</DesignRoot> : content;
}

function QuickTodosWorkspace() {
  const { isMobile, quickTodos, projects = [], workspaceMembers = [], addQuickTodo, archiveQuickTodo, restoreQuickTodo, deleteQuickTodo, clearArchivedQuickTodos, addTask, tags, addTag, setTaskDetail, canEditContent, loaded, userId, activeWorkspaceId } = useApp();
  const confirm = useConfirm();
  const toast = useToast();
  const [input, setInput] = useState("");
  const [panel, setPanel] = useState("");
  const [promoteDraft, setPromoteDraft] = useState(null);
  const [tab, setTab] = useState("active");
  const [smart, setSmart] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [prefs, setPrefs] = useState(()=>readPreferences(preferenceKey(userId,activeWorkspaceId)));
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
  const [archiveOpen, setArchiveOpen] = useState(false);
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
  const allQuickTags = React.useMemo(() => {
    const byKey = new Map();
    for (const tg of tags || []) {
      if (tg?.name && !byKey.has(fold(tg.name))) {
        byKey.set(fold(tg.name), { id: tg.name, name: tg.name, color: tg.color || "var(--zt-action)" });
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
  }, [tags, quickTodos]);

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
    if (quickPilot && tab === "today") list = list.filter(q=>q.dueDate && q.dueDate <= localDay());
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

  useEffect(() => { if (!isMobile && !quickPilot) inputRef.current?.focus(); }, [isMobile]);

  useEffect(() => {
    if (!isMobile || !canEditContent || globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    if (sessionStorage.getItem(SWIPE_HINT_KEY)) return;
    if (active.length === 0) return;
    const t1 = setTimeout(() => setShowSwipeHint(true), 800);
    return () => clearTimeout(t1);
  }, [isMobile, active.length, canEditContent]);

  useEffect(() => {
    if (!showSwipeHint) return;
    const t1 = setTimeout(() => setHintOffset(quickPilot ? 0 : -80), 100);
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
  const handleAdd = () => submitItems(quickPilot ? parsed : [{...extras,text:input.trim()}].filter(i=>i.text),true);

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
        findTaskById: userId ? fetchTaskById : null,
        inFlightSet: promoteInFlightRef.current,
        isStillActive: () => scopeTokenRef.current === reqScopeToken,
      });

      if (scopeTokenRef.current !== reqScopeToken) return;

      setPartialVersion((v) => v + 1);
      if (res.ok) {
        toast(
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span>
              {res.resumedFromPartial
                ? "Archivace položky dokončena"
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
          "Úkol byl vytvořen, ale položku se nepodařilo archivovat. Klikni na „Dokončit archivaci“ bez vzniku duplicity.",
          "error",
        );
      } else {
        toast("Úkol se nepodařilo vytvořit. Zkus to znovu.", "error");
      }
      if (res.ok || res.partial) setPromoteDraft(null);
      return res;
    } finally {
      setPromotingIds((prev) => {
        if (!prev.has(todo.id)) return prev;
        const next = new Set(prev);
        next.delete(todo.id);
        return next;
      });
    }
  }, [addTask, archiveQuickTodo, activeWorkspaceId, canEditContent, setTaskDetail, tags, toast, userId]);

  const hasExtras = priority || dueDate || tagsRaw || description;
  const panelBorder = "var(--border-soft)";
  return (
    <div className={`content ${quickPilot ? "qq-root" : ""}`}>
      <div className="ph">
        <div>
          {!quickPilot && <div className="ph-eyebrow">Nakup · udělej · vyřiď</div>}
          <h1 className="ph-title">Rychlý seznam</h1>
          {!quickPilot && <div className="ph-sub"><span>{filterPrio ? `${active.length} z ${rawActive.length}` : rawActive.length} položek</span><span className="dot" /><span>nejjednodušší capture</span></div>}
        </div>
        {quickPilot && <div className="qq-progress"><span style={{"--percent": `${quickTodos.length ? archived.length / quickTodos.length * 100 : 0}%`}}/><div><strong>{archived.length} z {quickTodos.length}</strong><small>v archivu</small></div></div>}
      </div>

      {/* QuickAdd — Atlas design */}
      {quickPilot ? <div className="qq-hero"><Silk/><div className="qq-capture"><IconButton label="Rychlé přidání" icon={Plus} disabled={!canEditContent || saving} onClick={()=>setPanel("new")}/><textarea rows={input.includes("\n") ? 3 : 1} aria-label="Co potřebuješ udělat?" ref={inputRef} value={input} disabled={!canEditContent || saving} onChange={e=>setInput(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();handleAdd();}}} placeholder={canEditContent ? "Co potřebuješ udělat?" : "Jen ke čtení"}/><IconButton label="Přidat položky" icon={ArrowUp} disabled={!input.trim()||saving||!canEditContent} onClick={handleAdd}/></div>{canEditContent && <div className="qq-hero-tools">{[[CalendarDays,"Termín"],[Flag,"Priorita"],[Tag,"Štítky"],[AlignLeft,"Popis"]].map(([_Glyph,label])=><button key={label} type="button" disabled={saving} onClick={()=>setDetailField(label)}><_Glyph size={15}/><span>{label === "Termín" && dueDate ? labelDate(dueDate) : label === "Priorita" && priority ? PRIORITY_CONFIG[priority]?.label : label === "Štítky" && tagsRaw ? `Štítky · ${uniqueTags(tagsRaw.split(",")).length}` : label}</span></button>)}</div>}</div> : <div className="quickadd">
        <span className="quickadd-plus">+</span>
        <input
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") handleAdd(); }}
          placeholder={canEditContent ? "Co potřebuješ udělat nebo koupit…" : "V tomto workspace máš rychlý seznam jen ke čtení"}
          disabled={!canEditContent}
        />
        <span className="quickadd-kbd">Enter</span>
      </div>}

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
            <input
              type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)}
              className="detail-input" style={{ maxWidth: 180 }}
              onClick={(e) => openNativeDatePicker(e.target)}
              onFocus={(e) => openNativeDatePicker(e.target)}
            />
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

      {!quickPilot && !expanded && canEditContent && (
        <div style={{ display: "flex", gap: 8, marginBottom: 18 }}>
          <button
            className={`chip ${hasExtras ? "active" : ""}`}
            onClick={() => setExpanded(true)}
          >
            {hasExtras ? "Podrobnosti ▾" : "+ Podrobnosti"}
          </button>
        </div>
      )}

      {quickPilot && detailField && canEditContent && (
        <Dialog
          open
          title={detailField}
          className={detailField === "Štítky" ? "zt-tags-dialog" : ""}
          subtitle={detailField === "Štítky" ? (input?.trim() || undefined) : undefined}
          onClose={() => setDetailField("")}
          footer={detailField === "Štítky" ? undefined : (
            <div className="qq-dialog-split-foot">
              <span />
              <button type="button" className="qq-primary-pill" onClick={() => setDetailField("")}>Hotovo</button>
            </div>
          )}
        >
          <div className="qq-panel">
            {detailField === "Termín" && (
              <>
                <div className="qq-date-pills">
                  {[["Dnes", localDay()], ["Zítra", localDay(1)], ["Pozítří", localDay(2)], ["Bez termínu", ""]].map(([label, date]) => (
                    <button
                      key={label}
                      type="button"
                      className={`qq-date-pill ${dueDate === date ? "is-active" : ""}`}
                      onClick={() => setDueDate(date)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <Field label="Vlastní termín">
                  <input type="date" className="detail-input" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
                </Field>
              </>
            )}
            {detailField === "Priorita" && (
              <div className="qq-prio-grid">
                {[
                  ["high", PRIORITY_CONFIG.high?.label || "Vysoká", PRIORITY_CONFIG.high?.color || "#ef4444"],
                  ["medium", PRIORITY_CONFIG.medium?.label || "Střední", PRIORITY_CONFIG.medium?.color || "#f59e0b"],
                  ["low", PRIORITY_CONFIG.low?.label || "Nízká", PRIORITY_CONFIG.low?.color || "#22c55e"],
                  ["", "Bez priority", "var(--zt-muted)"],
                ].map(([key, label, color]) => (
                  <button
                    key={key || "none"}
                    type="button"
                    className={`qq-prio-btn ${(priority || "") === key ? "is-active" : ""}`}
                    aria-pressed={(priority || "") === key}
                    onClick={() => setPriority(key || null)}
                  >
                    <Flag size={15} style={{ color, flexShrink: 0 }} aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            )}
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
          </div>
        </Dialog>
      )}
      {quickPilot && input.trim() && (smartParsed.length>1 || smartParsed[0]?.text!==input.trim()) && <div className="qq-preview"><span>{parsed.length} {parsed.length===1 ? "položka" : "položek"} · {parsed.map(i=>i.text).join(" / ")}</span><button type="button" onClick={()=>setSmart(!smart)}>{smart ? "Použít původní text" : "Chytré zadání"}</button></div>}
      {saveError && <p className="qq-danger" role="alert">{saveError}</p>}
      {quickPilot && <div className="qq-toolbar"><div className="qq-tabs" role="group" aria-label="Zobrazení rychlého seznamu">{[["active","Aktivní",rawActive.length],["today","Dnes",rawActive.filter(q=>q.dueDate&&q.dueDate<=localDay()).length],["archive","Archiv",archived.length]].map(([key,label,count])=><button key={key} aria-pressed={tab===key} onClick={()=>setTab(key)}>{label} <small>{count}</small></button>)}</div><IconButton label="Hledat" icon={Search} aria-pressed={searchOpen} onClick={()=>{setSearchOpen(!searchOpen);if(searchOpen)setSearch("");}}/><IconButton label="Filtry a řazení" icon={Settings2} aria-pressed={filterOpen} onClick={()=>setFilterOpen(!filterOpen)}/></div>}
      {quickPilot && searchOpen && <input className="detail-input qq-search" aria-label="Hledat v seznamu" placeholder="Hledat…" value={search} onChange={e=>setSearch(e.target.value)}/>}
      {quickPilot && filterOpen && (
        <Dialog
          open
          title="Filtry a řazení"
          onClose={() => setFilterOpen(false)}
          footer={(
            <div className="qq-dialog-split-foot">
              <button
                type="button"
                className="qq-ghost-btn"
                onClick={() => { setSortBy("created"); setFilterPrio(null); setFilterTag("all"); }}
              >
                Vymazat filtry
              </button>
              <button type="button" className="qq-primary-pill" onClick={() => setFilterOpen(false)}>
                Zobrazit · {active.length}
              </button>
            </div>
          )}
        >
          <div className="qq-panel">
            <Field label="Řazení">
              <Select
                aria-label="Řadit"
                value={sortBy}
                onChange={setSortBy}
                options={[
                  { value: "created", label: "Nejnovější" },
                  { value: "priority", label: "Priorita" },
                  { value: "due", label: "Termín" },
                ]}
              />
            </Field>
            <div className="qq-field-block">
              <span className="qq-field-label">Priorita</span>
              <div className="qq-prio-grid">
                {[
                  ["high", PRIORITY_CONFIG.high?.label || "Vysoká", PRIORITY_CONFIG.high?.color || "#ef4444"],
                  ["medium", PRIORITY_CONFIG.medium?.label || "Střední", PRIORITY_CONFIG.medium?.color || "#f59e0b"],
                  ["low", PRIORITY_CONFIG.low?.label || "Nízká", PRIORITY_CONFIG.low?.color || "#22c55e"],
                  ["none", "Bez priority", "var(--zt-muted)"],
                ].map(([key, label, color]) => (
                  <button
                    key={key}
                    type="button"
                    className={`qq-prio-btn ${filterPrio === key ? "is-active" : ""}`}
                    aria-pressed={filterPrio === key}
                    onClick={() => setFilterPrio((prev) => (prev === key ? null : key))}
                  >
                    <Flag size={15} style={{ color, flexShrink: 0 }} aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="qq-field-block">
              <span className="qq-field-label">Štítek</span>
              <button
                type="button"
                className="qq-picker-row"
                onClick={() => setFilterTagsOpen(true)}
              >
                <Tag size={16} style={{ color: "var(--zt-action)", flexShrink: 0 }} aria-hidden="true" />
                <span className="qq-picker-row-val">
                  {filterTag === "all" ? "Všechny štítky" : filterTag}
                </span>
                <ChevronRight size={16} style={{ color: "var(--zt-muted)", flexShrink: 0 }} aria-hidden="true" />
              </button>
            </div>
          </div>
          {filterTagsOpen && (
            <Dialog open title="Štítky" className="zt-tags-dialog" onClose={() => setFilterTagsOpen(false)}>
              <TagsPickerSheet
                tags={allQuickTags}
                selectedIds={filterTag === "all" ? [] : [filterTag]}
                canEditContent={true}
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
      {!quickPilot && rawActive.length > 1 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 14 }}>
        <div style={{ position: "relative" }}>
          <Icon name="search" size={14} color="var(--text-3)" strokeWidth={2} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Hledat…"
            style={{ width: "100%", paddingLeft: 32, paddingRight: search ? 28 : 10, paddingTop: 7, paddingBottom: 7, borderRadius: 8, border: "1px solid var(--border)", background: "var(--input)", color: "var(--text)", fontSize: 13, outline: "none", boxSizing: "border-box" }}
          />
          {search && (
            <button onClick={() => setSearch("")} style={{ position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", color: "var(--text-3)", cursor: "pointer", padding: 0, fontSize: 14, lineHeight: 1 }}>✕</button>
          )}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span style={{ fontSize: 12, color: "var(--text-3)", fontWeight: 600, textTransform: "uppercase", letterSpacing: ".06em", marginRight: 2 }}>Řadit:</span>
          {[
            { k: "created", label: "Nové" },
            { k: "priority", label: "Priorita" },
            { k: "due", label: "Datum" },
          ].map(({ k, label }) => (
            <button key={k} className={`chip ${sortBy === k ? "active" : ""}`} onClick={() => setSortBy(k)}>{label}</button>
          ))}
          {rawActive.some((q) => q.priority) && (
            <>
              <span style={{ width: 1, height: 16, background: "var(--border-soft)", margin: "0 4px" }} />
              {Object.entries(PRIORITY_CONFIG).map(([key, cfg]) => (
                <button
                  key={key}
                  className={`chip ${filterPrio === key ? "active" : ""}`}
                  onClick={() => setFilterPrio(filterPrio === key ? null : key)}
                  style={filterPrio === key ? { borderColor: cfg.color, color: cfg.color } : undefined}
                >
                  {cfg.label}
                </button>
              ))}
            </>
          )}
        </div>
        </div>
      )}

      {/* Active todos — Atlas .tcard cards */}
      {(!quickPilot || tab !== "archive") && loaded && rawActive.length === 0 && archived.length === 0 && (
        <EmptyState
          type="todos"
          title="Žádné položky"
          description="Napiš co potřebuješ a stiskni Enter nebo klikni na + Přidat."
          action={() => inputRef.current?.focus()}
          actionLabel="Vytvořit první úkol"
        />
      )}

      {(!quickPilot || tab !== "archive") && loaded && rawActive.length === 0 && archived.length > 0 && (
        <EmptyState type="done" title="Vše splněno!" description="Skvělá práce!" />
      )}

      {(!quickPilot || tab !== "archive") && rawActive.length > 0 && active.length === 0 && (
        <div style={{ textAlign: "center", padding: "24px 20px", color: "var(--text-3)", fontSize: 13 }}>
          Žádné položky neodpovídají filtru.
          <button onClick={() => { setFilterPrio(null); setSearch(""); }} style={{ marginLeft: 8, background: "none", border: "none", color: "var(--accent)", cursor: "pointer", fontSize: 13 }}>Zrušit filtry</button>
        </div>
      )}

      {(!quickPilot || tab !== "archive") && isMobile && showSwipeHint && active.length > 0 && (
        <div style={{
          display: "flex", alignItems: "center", gap: 8,
          padding: "8px 12px", borderRadius: 8, marginBottom: 8,
          background: quickPilot ? "var(--accent-soft)" : "rgba(34,197,94,0.12)", border: quickPilot ? "1px solid var(--border)" : "1px solid rgba(34,197,94,0.3)",
          fontSize: 12, color: quickPilot ? "var(--accent)" : "#22c55e", fontWeight: 600,
          animation: quickPilot ? "none" : "fadeIn .3s ease-out",
        }}>
          <Icon name="arrow-left" size={13} color={quickPilot?"currentColor":"#22c55e"} strokeWidth={2.5} />
          Přejeď doleva pro splnění
        </div>
      )}

      {(!quickPilot || tab !== "archive") && (!loaded ? (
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
        <div className="tcards">
          {active.map((todo, idx) => (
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
                onPromote={canEditContent ? item => quickPilot && !partialIds.has(item.id) ? setPromoteDraft(item) : handlePromoteToTask(item) : null}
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
          ))}
        </div>
      ))}

      {/* Archived section */}
      {(!quickPilot || tab === "archive") && archived.length > 0 && (
        <div style={{ marginTop: 28 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
            <button
              onClick={() => quickPilot ? setTab("active") : setArchiveOpen((v) => !v)}
              style={{
                display: "flex", alignItems: "center", gap: 7,
                background: "none", border: "none", color: "var(--text-3)",
                fontSize: 13, fontWeight: 700, letterSpacing: ".06em",
                textTransform: "uppercase", cursor: "pointer", padding: "2px 0",
              }}
            >
              <Icon name={archiveOpen ? "chevron-down" : "chevron-right"} size={13} color="var(--text-3)" strokeWidth={2} />
              Archiv
              <span style={{ background: "var(--bg-2)", border: "1px solid var(--border-soft)", borderRadius: 6, padding: "1px 7px", fontSize: 12, fontWeight: 500 }}>
                {archived.length}
              </span>
            </button>
            {(quickPilot || archiveOpen) && canEditContent && (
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

          {(quickPilot || archiveOpen) && (
            <div className="tcards">
              {archived.filter(q=>!quickPilot || fold([q.text,q.description,...(q.tags||[])].join(" ")).includes(fold(search))).map((todo) => (
                <ArchivedRow key={todo.id} todo={todo} onRestore={restoreQuickTodo} onDelete={deleteQuickTodo} canEdit={canEditContent} />
              ))}
            </div>
          )}
        </div>
      )}
      {quickPilot && tab === "archive" && !archived.length && <EmptyState type="todos" title="Archiv je prázdný" description="Dokončené položky najdeš tady."/>}
      {quickPilot && canEditContent && <button className="qq-shortcuts-btn" onClick={()=>setPanel("favorites")}><History size={16}/> Zkratky, historie a vlastní sady</button>}
      {quickPilot && promoteDraft && canEditContent && <QuickPromoteDialog key={promoteDraft.id} todo={promoteDraft} projects={projects.filter(p=>!p.archived && (!p.status || p.status==="active"))} members={workspaceMembers} busy={promotingIds.has(promoteDraft.id)} onClose={()=>setPromoteDraft(null)} onPromote={handlePromoteToTask}/>}
      {quickPilot && panel && canEditContent && (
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
