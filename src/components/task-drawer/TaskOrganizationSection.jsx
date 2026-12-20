import React, { useState } from "react";
import { CalendarClock } from "lucide-react";
import Icon from "../Icon.jsx";
import AssigneeSelector from "./AssigneeSelector.jsx";
import { taskDetailPilot } from "../tasks/taskPilot.js";
import { STATUSES, PRIORITIES, PROJ_STATUS } from "../../constants.js";
import { formatDate, formatDateKey } from "../../locale.js";
import { triggerConfettiBurst, startOfToday } from "../../utils.js";

export default function TaskOrganizationSection({
  task,
  projects,
  tags,
  canEditContent,
  onUpdate,
  updateTask,
  addTag,
  addProject,
  prepareTagAssignment,
  toast,
  detailSessionRef,
  mountedRef,
  activeTaskIdRef,
}) {
  const [newTagName, setNewTagName] = useState("");
  const [tagsExpanded, setTagsExpanded] = useState(false);
  const [tagPickerOpen, setTagPickerOpen] = useState(false);
  const [showNewProject, setShowNewProject] = useState(false);
  const [npName, setNpName] = useState("");

  const toggleExistingTag = async (id) => {
    if (!canEditContent) return;
    const currentIds = task.tagIds || [];
    if (currentIds.includes(id)) {
      onUpdate({ tagIds: currentIds.filter((t) => t !== id) });
      return;
    }
    const taskId = task.id;
    const session = detailSessionRef.current;
    const planned = await prepareTagAssignment({ ...task, tagIds: [...currentIds, id] }, currentIds);
    if (!planned || !mountedRef.current || activeTaskIdRef.current !== taskId || detailSessionRef.current !== session) return;
    const patch = Object.fromEntries(
      ["priority", "assigneeUserId", "remindAt", "subtasks"]
        .filter((field) => Object.hasOwn(planned, field) && planned[field] !== task[field])
        .map((field) => [field, planned[field]])
    );
    const result = await updateTask(taskId, (current) => {
      const liveIds = current.tagIds || [];
      if (liveIds.includes(id) || liveIds.length !== currentIds.length || !currentIds.every((t) => liveIds.includes(t))) return null;
      if (Object.keys(patch).some((field) => current[field] !== task[field])) return null;
      return { ...patch, tagIds: [...currentIds, id] };
    });
    if (!result?.ok) toast("Změnu štítku se nepodařilo potvrdit.", "error");
  };

  const handleCreateTagInline = (name) => {
    const trimmed = name.trim();
    if (!trimmed || !canEditContent) return;
    const match = tags.find((tg) => tg.name.trim().toLowerCase() === trimmed.toLowerCase());
    if (match) {
      if (!(task.tagIds || []).includes(match.id)) {
        toggleExistingTag(match.id);
      }
    } else {
      const BRAND_COLORS = [
        "#e11d48", "#db2777", "#c084fc", "#6366f1", "#3b82f6",
        "#06b6d4", "#14b8a6", "#10b981", "#f59e0b", "#f97316",
      ];
      const randomColor = BRAND_COLORS[Math.floor(Math.random() * BRAND_COLORS.length)];
      const newTg = addTag({ name: trimmed, color: randomColor });
      if (newTg) {
        onUpdate({ tagIds: [...(task.tagIds || []), newTg.id] });
        toast("Tag vytvořen a přiřazen", "success");
      }
    }
    setNewTagName("");
  };

  const createProjectInline = () => {
    if (!npName.trim() || !canEditContent) return;
    const p = addProject({ name: npName.trim() });
    if (!p?.id) return;
    onUpdate({ projectId: p.id });
    setNpName("");
    setShowNewProject(false);
    toast("Projekt vytvořen a přiřazen", "success");
  };

  return (
    <div className={`detail-grid ${taskDetailPilot ? "td-organize" : ""}`}>
      {!taskDetailPilot && (
        <>
          <div className="detail-k">Status</div>
          <div className="detail-v">
            {Object.entries(STATUSES).map(([k, v]) => (
              <span
                key={k}
                className={`chip ${task.status === k ? "active" : ""}`}
                aria-disabled={!canEditContent || undefined}
                onClick={(e) => {
                  if (!canEditContent) return;
                  if (k === "done" && task.status !== "done") {
                    triggerConfettiBurst(e);
                  }
                  onUpdate({ status: k });
                }}
                style={task.status === k ? { borderColor: v.color, color: v.color, background: v.bg } : undefined}
              >
                <Icon name={v.icon} size={11} color="currentColor" strokeWidth={2} />
                {v.label}
              </span>
            ))}
          </div>

          <div className="detail-k">Priorita</div>
          <div className="detail-v">
            <span
              className={`chip ${!task.priority ? "active" : ""}`}
              aria-disabled={!canEditContent || undefined}
              onClick={() => { if (canEditContent) onUpdate({ priority: null }); }}
            >
              — Žádná
            </span>
            {Object.entries(PRIORITIES).map(([k, v]) => (
              <span
                key={k}
                className={`chip ${task.priority === k ? "active" : ""}`}
                aria-disabled={!canEditContent || undefined}
                onClick={() => { if (canEditContent) onUpdate({ priority: k }); }}
                style={task.priority === k ? { borderColor: v.color, color: v.color, background: v.bg } : undefined}
              >
                <Icon name={v.icon} size={11} color="currentColor" strokeWidth={2.5} />
                {v.label}
              </span>
            ))}
          </div>
        </>
      )}

      <div className="detail-k" id={taskDetailPilot ? "td-due-field" : undefined}>Termín</div>
      <div className="detail-v" style={{ flexDirection: "column", alignItems: "flex-start", gap: 6 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          {taskDetailPilot ? (
            /* Prázdný nativní výběr data iOS neukáže žádný text, proto vlastní český popisek
               a neviditelný nativní input přes něj (otevře systémový kalendář). */
            <label className="td-date" data-empty={!task.dueDate || undefined} data-disabled={!canEditContent || undefined}>
              <CalendarClock size={16} aria-hidden="true" />
              <span aria-hidden="true">
                {task.dueDate ? formatDate(task.dueDate, { weekday: "short", day: "numeric", month: "long", year: "numeric" }) : "Bez termínu"}
              </span>
              <input
                type="date"
                aria-label="Termín"
                disabled={!canEditContent}
                value={task.dueDate || ""}
                onChange={(e) => onUpdate({ dueDate: e.target.value || null })}
                onClick={(e) => { try { e.target.showPicker(); } catch { /* jen přímé klepnutí */ } }}
              />
            </label>
          ) : (
            <div style={{ position: "relative", display: "inline-flex", alignItems: "center" }}>
              <span style={{ position: "absolute", left: 10, pointerEvents: "none", display: "flex", zIndex: 1 }}>
                <Icon name="calendar" size={14} color="var(--text-3)" strokeWidth={1.75} />
              </span>
              <input
                type="date"
                disabled={!canEditContent}
                className="detail-input"
                value={task.dueDate || ""}
                onChange={(e) => onUpdate({ dueDate: e.target.value || null })}
                onClick={(e) => { try { e.target.showPicker(); } catch { /* noop */ } }}
                onFocus={(e) => { try { e.target.showPicker(); } catch { /* noop */ } }}
                style={{ maxWidth: 180, width: "auto", paddingLeft: 32 }}
              />
            </div>
          )}
          {task.dueDate && canEditContent && (
            <button
              className="chip"
              onClick={() => onUpdate({ dueDate: null })}
              title="Zrušit termín"
              style={{ padding: "2px 8px", fontSize: 12, color: "var(--text-3)" }}
            >
              ✕
            </button>
          )}
        </div>
        {canEditContent && (
          <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
            {[
              { label: "Dnes", offset: 0 },
              { label: "Zítra", offset: 1 },
              { label: "+7 dní", offset: 7 },
            ].map(({ label, offset }) => {
              const d = startOfToday();
              d.setDate(d.getDate() + offset);
              const val = formatDateKey(d);
              return (
                <button
                  key={label}
                  className={`chip${task.dueDate === val ? " active" : ""}`}
                  onClick={() => onUpdate({ dueDate: val })}
                  style={{ padding: "2px 9px", fontSize: 12 }}
                >
                  {label}
                </button>
              );
            })}
          </div>
        )}
        <span className="td-created" style={taskDetailPilot ? undefined : { fontFamily: "var(--mono)", fontSize: 11, color: "var(--text-3)" }}>
          založeno {formatDate(task.createdAt, { day: "numeric", month: "long", year: "numeric" })}
        </span>
      </div>

      <div className="detail-k">Projekt</div>
      <div className="detail-v" style={{ flexDirection: "column", alignItems: "stretch" }}>
        <select
          className="detail-input"
          disabled={!canEditContent}
          value={task.projectId || ""}
          onChange={(e) => {
            if (!canEditContent) return;
            if (e.target.value === "__new__") {
              setShowNewProject(true);
              return;
            }
            onUpdate({ projectId: e.target.value || null });
          }}
          style={{ width: "100%" }}
        >
          <option value="">Inbox (bez projektu)</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({PROJ_STATUS[p.status]?.label || p.status})
            </option>
          ))}
          {canEditContent && <option value="__new__">+ Vytvořit nový projekt…</option>}
        </select>

        {canEditContent && showNewProject && (
          <div className="row" style={{ gap: 6, marginTop: 6 }}>
            <input
              className="detail-input"
              value={npName}
              onChange={(e) => setNpName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && createProjectInline()}
              placeholder="Název nového projektu"
              autoFocus
            />
            <button className="btn primary" onClick={createProjectInline}>Vytvořit</button>
            <button className="icon-btn" onClick={() => setShowNewProject(false)}>
              <Icon name="x" size={13} color="var(--text-2)" strokeWidth={2} />
            </button>
          </div>
        )}
      </div>

      <div className="detail-k">{taskDetailPilot ? "Štítky" : "Tagy"}</div>
      <div className="detail-v" style={{ flexDirection: "column", alignItems: "stretch", gap: 10 }}>
        {/* Active Task Tags */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {(task.tagIds || []).length > 0 ? (
            tags.filter((tg) => (task.tagIds || []).includes(tg.id)).slice(0, taskDetailPilot && !tagsExpanded ? 4 : Infinity).map((tg) => {
              const c = tg.color;
              return (
                <span
                  key={tg.id}
                  className="tag"
                  onClick={canEditContent ? () => onUpdate({ tagIds: task.tagIds.filter((id) => id !== tg.id) }) : undefined}
                  style={{
                    cursor: canEditContent ? "pointer" : "default",
                    background: c ? `${c}22` : "var(--accent-soft)",
                    color: c || "var(--accent)",
                    borderColor: c ? `${c}55` : "color-mix(in srgb, var(--accent) 30%, transparent)",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  {c && <span style={{ width: 7, height: 7, borderRadius: "50%", background: c, flexShrink: 0 }} />}
                  {tg.name}
                  {canEditContent && <Icon name="x" size={10} color={c || "var(--accent)"} strokeWidth={2.5} />}
                </span>
              );
            })
          ) : (
            !taskDetailPilot && <span style={{ fontSize: 12, color: "var(--text-4)" }}>Žádné štítky</span>
          )}
        </div>

        {taskDetailPilot && (task.tagIds || []).length > 4 && (
          <button className="td-text-button td-show-more" onClick={() => setTagsExpanded(!tagsExpanded)}>
            {tagsExpanded ? "Sbalit štítky" : `+${task.tagIds.length - 4} dalších štítků`}
          </button>
        )}
        {/* Tag Search / Add Input */}
        {canEditContent && (
          <div style={{ display: "flex", flexDirection: "column", gap: 6, width: "100%" }}>
            <div style={{ position: "relative" }}>
              <span
                style={{
                  position: "absolute", left: 10, top: "50%",
                  transform: "translateY(-50%)", pointerEvents: "none",
                  display: "flex", opacity: 0.5,
                }}
              >
                <Icon name="search" size={13} color="var(--text-3)" strokeWidth={2} />
              </span>
              <input
                className="detail-input"
                style={{ padding: "8px 12px 8px 30px", fontSize: 13, width: "100%", boxSizing: "border-box" }}
                value={newTagName}
                onChange={(e) => setNewTagName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleCreateTagInline(newTagName);
                  }
                }}
                onFocus={() => setTagPickerOpen(true)}
                onBlur={() => setTimeout(() => setTagPickerOpen(false), 160)}
                placeholder={taskDetailPilot ? "Přidat štítek…" : "Hledat nebo vytvořit štítek…"}
              />
            </div>
          </div>
        )}

        {/* Interactive Filtered Tag List */}
        {canEditContent && (!taskDetailPilot || tagPickerOpen || newTagName.trim()) && (
          <div
            className="td-tag-picker"
            style={{ display: "flex", flexDirection: "column", gap: 6 }}
            onPointerDown={(e) => { if (taskDetailPilot && e.target.closest(".tag,button")) e.preventDefault(); }}
            onMouseDown={(e) => { if (taskDetailPilot && e.target.closest(".tag,button")) e.preventDefault(); }}
          >
            {(() => {
              const searchLower = newTagName.trim().toLowerCase();
              const filteredTags = searchLower
                ? tags.filter((tg) => tg.name.toLowerCase().includes(searchLower))
                : tags;

              return (
                <>
                  {filteredTags.length > 0 ? (
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        gap: 6,
                        maxHeight: 120,
                        overflowY: "auto",
                        padding: "6px 8px",
                        border: "1px solid var(--border-soft)",
                        borderRadius: 8,
                        background: "var(--bg-3)",
                      }}
                    >
                      {filteredTags.map((tg) => {
                        const active = (task.tagIds || []).includes(tg.id);
                        return (
                          <span
                            key={tg.id}
                            className="tag"
                            onClick={() => toggleExistingTag(tg.id)}
                            style={{
                              cursor: "pointer",
                              background: active ? (tg.color ? `${tg.color}22` : "var(--accent-soft)") : "transparent",
                              color: active ? (tg.color || "var(--accent)") : "var(--text-2)",
                              borderColor: active ? (tg.color ? `${tg.color}55` : "color-mix(in srgb, var(--accent) 30%, transparent)") : "var(--border-soft)",
                              fontSize: 11.5,
                              padding: "4px 10px",
                              borderRadius: 8,
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 6,
                              transition: "all 0.15s ease",
                            }}
                          >
                            <span
                              style={{
                                width: 8,
                                height: 8,
                                borderRadius: "50%",
                                background: tg.color || "var(--accent)",
                                display: "inline-block",
                              }}
                            />
                            {tg.name}
                            {active ? " ✓" : " +"}
                          </span>
                        );
                      })}
                    </div>
                  ) : (
                    newTagName.trim() && (
                      <div style={{ fontSize: 12, color: "var(--text-4)", fontStyle: "italic", padding: "4px 0" }}>
                        Nenalezen žádný existující štítek
                      </div>
                    )
                  )}

                  {searchLower && !tags.some((tg) => tg.name.toLowerCase() === searchLower) && (
                    <button
                      type="button"
                      className="btn primary"
                      style={{
                        alignSelf: "flex-start",
                        fontSize: 11.5,
                        padding: "6px 12px",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        marginTop: 2,
                      }}
                      onClick={() => handleCreateTagInline(newTagName)}
                    >
                      <Icon name="plus" size={11} color="currentColor" strokeWidth={2.5} />
                      Vytvořit štítek "{newTagName.trim()}"
                    </button>
                  )}
                </>
              );
            })()}
          </div>
        )}
      </div>

      <div className="detail-k">{taskDetailPilot ? "Řešitel" : "Přiřazeno"}</div>
      <div className="detail-v" style={{ flex: 1 }}>
        <AssigneeSelector currentAssigneeId={task.assigneeUserId} disabled={!canEditContent} onChange={(uid) => onUpdate({ assigneeUserId: uid })} />
      </div>
    </div>
  );
}
