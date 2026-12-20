import React, { useEffect, useState } from "react";
import { ChevronDown, MoreHorizontal, Pencil, Pin, Plus, Sparkles, Trash2 } from "lucide-react";
import Icon from "../Icon.jsx";
import { taskDetailPilot } from "../tasks/taskPilot.js";
import { uuid4 } from "../../utils.js";

/* ─────────────────────────────────────────────
   SubtasksSection — unchanged production logic
───────────────────────────────────────────── */
export default function SubtasksSection({ task, updateTask, canEdit = true, menuResetKey, onOpenAi }) {
  const [input, setInput] = useState("");
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editText, setEditText] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const inputRef = React.useRef(null);
  const collapseAdd = Boolean(onOpenAi);

  const subtasks = task.subtasks || [];
  const done = subtasks.filter((s) => s.done).length;

  const addSubtask = () => {
    const text = input.trim();
    if (!text || !canEdit) return;
    const item = { id: uuid4(), text, done: false };
    updateTask(task.id, (current) => ({ subtasks: [...(current.subtasks || []), item] }));
    setInput("");
    inputRef.current?.focus();
  };

  const toggle = (id) => {
    if (!canEdit) return;
    updateTask(task.id, (current) => ({
      subtasks: (current.subtasks || []).map((s) =>
        s.id === id ? { ...s, done: !s.done, ...(!s.done ? { pinnedNext: false } : {}) } : s
      ),
    }));
  };

  const remove = (id) => {
    if (!canEdit) return;
    updateTask(task.id, (current) => ({
      subtasks: (current.subtasks || []).filter((s) => s.id !== id),
    }));
  };

  const startEdit = (s) => {
    if (!canEdit) return;
    setEditingId(s.id);
    setEditText(s.text);
  };

  const saveEdit = (id) => {
    const text = editText.trim();
    if (!canEdit || !text) { setEditingId(null); return; }
    updateTask(task.id, (current) => ({
      subtasks: (current.subtasks || []).map((s) => (s.id === id ? { ...s, text } : s)),
    }));
    setEditingId(null);
  };

  const filtered = taskDetailPilot && showAll
    ? subtasks.filter((s) => (filter === "all" || (filter === "done" ? s.done : !s.done)) && s.text.toLowerCase().includes(query.toLowerCase()))
    : subtasks;
  const ordered = [
    ...subtasks.filter((s) => !s.done && s.pinnedNext),
    ...subtasks.filter((s) => !s.done && !s.pinnedNext),
    ...subtasks.filter((s) => s.done),
  ];
  const visible = taskDetailPilot && !showAll && subtasks.length > 6 ? ordered.slice(0, 3) : filtered;

  return (
    <>
      <div className="detail-h">
        <span>{collapseAdd ? "Podúkoly" : `Podúkoly · ${subtasks.length}`}</span>
        {subtasks.length > 0 && (
          <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontFamily: "var(--mono)", color: "var(--text-3)" }}>
            {collapseAdd ? `${done} / ${subtasks.length}` : (
              <>
                {done}/{subtasks.length}
                <span style={{ width: 60, height: 4, borderRadius: 2, background: "var(--border-soft)", overflow: "hidden", display: "inline-block" }}>
                  <span style={{ display: "block", width: `${(done / subtasks.length) * 100}%`, height: "100%", background: "var(--green)", borderRadius: 2, transition: "width .2s" }} />
                </span>
              </>
            )}
          </span>
        )}
      </div>

      {collapseAdd && subtasks.length > 0 && (
        <div className="td-sub-progress" aria-hidden="true">
          <span style={{ width: `${(done / subtasks.length) * 100}%` }} />
        </div>
      )}

      {canEdit && !collapseAdd && (
        <div className="row" style={{ gap: 6 }}>
          <input
            ref={inputRef}
            className="detail-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") addSubtask(); }}
            placeholder="Přidat podúkol… (Enter)"
          />
          <button className="btn primary" onClick={addSubtask} style={{ flexShrink: 0 }}>
            <Icon name="plus" size={14} color="currentColor" strokeWidth={2.5} />
          </button>
        </div>
      )}
      {taskDetailPilot && showAll && subtasks.length > 6 && (
        <div className="td-sub-filter">
          <input
            className="detail-input"
            aria-label="Hledat podúkol"
            placeholder="Hledat podúkol…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div>
            {[["all", "Vše"], ["open", "Zbývá"], ["done", "Hotovo"]].map(([key, label]) => (
              <button
                type="button"
                className={`chip ${filter === key ? "active" : ""}`}
                key={key}
                onClick={() => setFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {subtasks.length > 0 && (
        <div className={collapseAdd ? "td-sub-list" : undefined} style={collapseAdd ? undefined : { marginTop: 12, display: "flex", flexDirection: "column", gap: 6 }}>
          {visible.map((s) => (
            <SubtaskRow
              key={s.id}
              subtask={s}
              canEdit={canEdit}
              editingId={editingId}
              editText={editText}
              setEditText={setEditText}
              onToggle={toggle}
              onRemove={remove}
              onPinNext={(id) =>
                updateTask(task.id, (current) => ({
                  subtasks: (current.subtasks || []).map((item) => ({
                    ...item,
                    pinnedNext: item.id === id && !item.pinnedNext && !item.done,
                  })),
                }))
              }
              onStartEdit={startEdit}
              onSaveEdit={saveEdit}
              onCancelEdit={() => setEditingId(null)}
              menuResetKey={menuResetKey}
            />
          ))}
        </div>
      )}
      {taskDetailPilot && subtasks.length > 6 && (
        <button type="button" className="td-text-button td-show-more" onClick={() => setShowAll(!showAll)}>
          {showAll ? "Sbalit podúkoly" : `Zobrazit všech ${subtasks.length} podúkolů`}
          <ChevronDown size={16} />
        </button>
      )}
      {canEdit && collapseAdd && (
        adding ? (
          <div className="td-sub-add-form">
            <input
              ref={inputRef}
              autoFocus
              className="detail-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") { e.preventDefault(); addSubtask(); }
                if (e.key === "Escape") { e.stopPropagation(); setAdding(false); setInput(""); }
              }}
              placeholder="Název podúkolu…"
              aria-label="Název podúkolu"
            />
            <button type="button" className="td-primary-pill" disabled={!input.trim()} onClick={addSubtask}>
              Přidat
            </button>
          </div>
        ) : (
          <div className="td-sub-actions">
            <button type="button" className="td-sub-action-btn" onClick={() => setAdding(true)}>
              <Plus size={16} aria-hidden="true" />
              Přidat podúkol
            </button>
            <button type="button" className="td-sub-action-btn" onClick={onOpenAi}>
              <Sparkles size={15} aria-hidden="true" />
              AI návrh
            </button>
          </div>
        )
      )}
    </>
  );
}

function SubtaskRow({
  subtask,
  editingId,
  editText,
  setEditText,
  onToggle,
  onRemove,
  onStartEdit,
  onSaveEdit,
  onCancelEdit,
  canEdit,
  onPinNext,
  menuResetKey,
}) {
  const [hovered, setHovered] = useState(false);
  const [openKey, setOpenKey] = useState(null);
  const menuWrapRef = React.useRef(null);
  const isEditing = editingId === subtask.id;
  const menu = openKey !== null && openKey === menuResetKey;

  const setMenu = (next) => {
    setOpenKey(next ? menuResetKey : null);
  };

  useEffect(() => {
    if (!menu) return;
    const onOutside = (e) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target)) {
        setOpenKey(null);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, [menu]);

  return (
    <label
      className={taskDetailPilot ? "td-sub-row" : undefined}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        display: "flex", gap: 10, padding: "10px 14px",
        background: "var(--bg-2)", borderRadius: "var(--r, 14px)",
        border: "1px solid var(--border-soft)", fontSize: 14,
        alignItems: "center", cursor: "default",
      }}
    >
      <input
        type="checkbox"
        checked={subtask.done}
        disabled={!canEdit}
        onChange={() => onToggle(subtask.id)}
        style={{ accentColor: "var(--accent)", cursor: "pointer" }}
      />

      {isEditing ? (
        <input
          autoFocus
          value={editText}
          onChange={(e) => setEditText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") onSaveEdit(subtask.id);
            if (e.key === "Escape") onCancelEdit();
          }}
          onBlur={() => onSaveEdit(subtask.id)}
          style={{
            flex: 1, fontSize: 13, border: "none", background: "transparent",
            color: "var(--text)", outline: "none", padding: 0,
          }}
        />
      ) : (
        <span
          onDoubleClick={() => onStartEdit(subtask)}
          style={{
            flex: 1, minWidth: 0, fontSize: 13, color: subtask.done ? "var(--text-3)" : "var(--text)",
            textDecoration: subtask.done ? "line-through" : "none",
            cursor: "text", lineHeight: 1.4,
            overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
          }}
        >
          {subtask.pinnedNext && !subtask.done && <Pin size={13} className="td-pin-next" />}
          {subtask.text}
        </span>
      )}

      {!isEditing && canEdit && taskDetailPilot && (
        <div className="td-sub-menu" ref={menuWrapRef}>
          <button
            aria-label={`Možnosti podúkolu ${subtask.text}`}
            type="button"
            className="icon-btn"
            onClick={(e) => { e.preventDefault(); setMenu(!menu); }}
          >
            <MoreHorizontal size={17} />
          </button>
          {menu && (
            <div className="td-inline-menu">
              <button type="button" onClick={(e) => { e.preventDefault(); setMenu(false); onStartEdit(subtask); }}>
                <Pencil size={14} /> Upravit
              </button>
              {!subtask.done && (
                <button type="button" onClick={(e) => { e.preventDefault(); setMenu(false); onPinNext(subtask.id); }}>
                  <Pin size={14} /> {subtask.pinnedNext ? "Odepnout" : "Připnout jako další krok"}
                </button>
              )}
              <button type="button" onClick={(e) => { e.preventDefault(); setMenu(false); onRemove(subtask.id); }}>
                <Trash2 size={14} /> Smazat
              </button>
            </div>
          )}
        </div>
      )}
      {!taskDetailPilot && !isEditing && canEdit && (
        <button
          onClick={(e) => { e.preventDefault(); onRemove(subtask.id); }}
          className="icon-btn"
          style={{ opacity: hovered ? 0.6 : 0, transition: "opacity .1s" }}
        >
          <Icon name="x" size={12} color="var(--text-3)" strokeWidth={2} />
        </button>
      )}
    </label>
  );
}
