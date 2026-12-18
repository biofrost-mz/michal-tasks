import { useTagAssignment } from "../hooks/useTagAssignment.js";
import React, { useState, useEffect, useRef, useCallback } from 'react'
import { allowed, useSpaceSettings, workspacePilot } from '../context/workspacePreferences.js'
import { useApp } from '../context/AppContext.jsx'
import { useToast } from './Toast.jsx'
import { useConfirm } from './Confirm.jsx'
import Icon from './Icon.jsx'
import AttachmentsMiniList from './AttachmentsMiniList.jsx'
import NotesMiniList from './NotesMiniList.jsx'
import AITaskAssist from './AITaskAssist.jsx'
import { STATUSES, PRIORITIES, PROJ_STATUS } from '../constants.js'
import { formatDate, formatDateTime, formatDateKey } from '../locale.js'
import { getNextRecurrenceDueDate, RECURRENCE_LABELS } from '../services/recurrenceService.js'
import { projectColor, triggerConfettiBurst, startOfToday, uuid4 } from '../utils.js'
import { supabase } from '../supabase.js'
import { parseAiJsonResult } from '../utils/aiErrors.js'
import {
  copyFollowupMessage,
  recordConfirmedFollowupSent,
  requestFollowupDraft,
} from '../services/followupService.js'
import { PrioChip } from './atlas/AtlasTaskCard.jsx'
import { renderMarkdown } from '../utils/markdownToJsx.jsx'

function toLocalDateTimeValue(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

/* ─────────────────────────────────────────────
   AssigneeSelector — unchanged production component
───────────────────────────────────────────── */
function AssigneeSelector({ currentAssigneeId, onChange }) {
  const { workspaceMembers } = useApp();
  const [open, setOpen] = useState(false);

  const currentMember = workspaceMembers.find((m) => m.userId === currentAssigneeId);
  const getLabel = (m) => m?.displayName || m?.email || `${m?.userId?.slice(0, 8)}…`;
  const getInitials = (m) => {
    if (m?.displayName) {
      const parts = m.displayName.trim().split(/\s+/);
      if (parts.length >= 2) {
        return (parts[0][0] + parts[1][0]).toUpperCase();
      }
      return m.displayName.slice(0, 2).toUpperCase();
    }
    return (m?.email || m?.userId || "?").slice(0, 2).toUpperCase();
  };

  return (
    <div style={{ position: "relative" }}>
      <button
        onClick={() => setOpen((v) => !v)}
        className="btn"
        style={{ display: "flex", alignItems: "center", gap: 7, width: "100%" }}
      >
        {currentAssigneeId ? (
          <>
            <div style={{ width: 20, height: 20, borderRadius: "50%", background: "var(--accent)", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--bg)", fontSize: 12, fontWeight: 700, flexShrink: 0 }}>
              {getInitials(currentMember)}
            </div>
            <span style={{ flex: 1, textAlign: "left", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{getLabel(currentMember)}</span>
          </>
        ) : (
          <>
            <Icon name="plus" size={12} color="var(--text-3)" strokeWidth={2} />
            <span style={{ color: "var(--text-2)" }}>Nepřiřazeno</span>
          </>
        )}
      </button>
      {open && (
        <>
          <div onClick={() => setOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 199 }} />
          <div className="pop" style={{ position: "absolute", top: "calc(100% + 4px)", left: 0, right: 0, zIndex: 200 }}>
            <button onClick={() => { onChange(null); setOpen(false); }} className="btn" style={{ display: "flex", alignItems: "center", gap: 7, width: "100%", background: !currentAssigneeId ? "var(--accent-soft)" : undefined, color: !currentAssigneeId ? "var(--accent)" : undefined }}>
              <Icon name="x" size={12} color="var(--text-3)" strokeWidth={2} />
              Nepřiřazeno
            </button>
            {workspaceMembers.map((m) => (
              <button
                key={m.userId}
                onClick={() => { onChange(m.userId); setOpen(false); }}
                className="btn"
                style={{ display: "flex", alignItems: "center", gap: 7, width: "100%", background: m.userId === currentAssigneeId ? "var(--accent-soft)" : undefined, color: m.userId === currentAssigneeId ? "var(--accent)" : undefined }}
              >
                <div style={{ width: 20, height: 20, borderRadius: "50%", background: m.userId === currentAssigneeId ? "var(--accent)" : "var(--border-soft)", display: "flex", alignItems: "center", justifyContent: "center", color: m.userId === currentAssigneeId ? "var(--bg)" : "var(--text-2)", fontSize: 12, fontWeight: 700, flexShrink: 0 }}>
                  {getInitials(m)}
                </div>
                <div style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
                  <div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{getLabel(m)}</div>
                </div>
                <span style={{ fontSize: 12, color: "var(--text-3)", flexShrink: 0 }}>{m.role}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/* ─────────────────────────────────────────────
   SubtasksSection — unchanged production logic
───────────────────────────────────────────── */
function SubtasksSection({ task, updateTask }) {
  const [input, setInput] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [editText, setEditText] = useState("");
  const inputRef = React.useRef(null);

  const subtasks = task.subtasks || [];
  const done = subtasks.filter((s) => s.done).length;

  const addSubtask = () => {
    const text = input.trim();
    if (!text) return;
    const next = [...subtasks, { id: crypto.randomUUID(), text, done: false }];
    updateTask(task.id, { subtasks: next });
    setInput("");
    inputRef.current?.focus();
  };

  const toggle = (id) => {
    const next = subtasks.map((s) => s.id === id ? { ...s, done: !s.done } : s);
    updateTask(task.id, { subtasks: next });
  };

  const remove = (id) => {
    const next = subtasks.filter((s) => s.id !== id);
    updateTask(task.id, { subtasks: next });
  };

  const startEdit = (s) => {
    setEditingId(s.id);
    setEditText(s.text);
  };

  const saveEdit = (id) => {
    const text = editText.trim();
    if (!text) { remove(id); setEditingId(null); return; }
    const next = subtasks.map((s) => s.id === id ? { ...s, text } : s);
    updateTask(task.id, { subtasks: next });
    setEditingId(null);
  };

  return (
    <>
      <div className="detail-h">
        <span>Podúkoly · {subtasks.length}</span>
        {subtasks.length > 0 && (
          <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontFamily: "var(--mono)", color: "var(--text-3)" }}>
            {done}/{subtasks.length}
            <span style={{ width: 60, height: 4, borderRadius: 2, background: "var(--border-soft)", overflow: "hidden", display: "inline-block" }}>
              <span style={{ display: "block", width: `${(done / subtasks.length) * 100}%`, height: "100%", background: "var(--green)", borderRadius: 2, transition: "width .2s" }} />
            </span>
          </span>
        )}
      </div>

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

      {subtasks.length > 0 && (
        <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 6 }}>
          {subtasks.map((s) => (
            <SubtaskRow
              key={s.id}
              subtask={s}
              editingId={editingId}
              editText={editText}
              setEditText={setEditText}
              onToggle={toggle}
              onRemove={remove}
              onStartEdit={startEdit}
              onSaveEdit={saveEdit}
              onCancelEdit={() => setEditingId(null)}
            />
          ))}
        </div>
      )}
    </>
  );
}

function SubtaskRow({ subtask, editingId, editText, setEditText, onToggle, onRemove, onStartEdit, onSaveEdit, onCancelEdit }) {
  const [hovered, setHovered] = useState(false);
  const isEditing = editingId === subtask.id;

  return (
    <label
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
          {subtask.text}
        </span>
      )}

      {!isEditing && (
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

/* ─────────────────────────────────────────────
   TaskDrawer — Atlas .overlay + .detail design
───────────────────────────────────────────── */
export default function TaskDrawer() {
  const { tasks, projects, tags, addTag, updateTask, deleteTask, addTask, addProject, taskDetail, setTaskDetail, isMobile, canEditContent, userId, activeWorkspaceId, workspaceMembers } = useApp();
  const {value:space} = useSpaceSettings(userId,activeWorkspaceId);
  const toast = useToast();
  const confirm = useConfirm();
  const prepareTagAssignment = useTagAssignment(userId,activeWorkspaceId,tags,workspaceMembers);

  // ── All hooks must be declared before any early return ──
  const [newTagName, setNewTagName] = useState("");
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [descPreview, setDescPreview] = useState(false);
  const [showNewProject, setShowNewProject] = useState(false);
  const [npName, setNpName] = useState("");
  const [newPhase, setNewPhase] = useState("");
  const [remindAtDraft, setRemindAtDraft] = useState("");
  const [waitingForDraft, setWaitingForDraft] = useState("");
  const [newCollab, setNewCollab] = useState("");
  const [emailOpen, setEmailOpen] = useState(false);
  const [emailText, setEmailText] = useState("");
  const [emailLoading, setEmailLoading] = useState(false);
  const [emailResult, setEmailResult] = useState(null);
  const [followupLoading, setFollowupLoading] = useState(false);
  const [followupTone, setFollowupTone] = useState("friendly");
  const [followupDraft, setFollowupDraft] = useState(null);
  const [recordingFollowup, setRecordingFollowup] = useState(false);

  // Refs pro bezpečné asynchronní operace a prevenci race condition při přepnutí úkolu
  const activeTaskIdRef = useRef(null);
  const mountedRef = useRef(true);
  const detailSessionRef = useRef(0);
  const followupReqIdRef = useRef(0);
  const recordingFollowupLockRef = useRef({ current: false });

  // Mobile swipe-to-dismiss state
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef(null);
  const DISMISS_THRESHOLD = 150;

  // A11y: reference na dialog + stabilní odkaz na zavírací funkci
  const dialogRef = useRef(null);
  const closeRef = useRef(null);

  const task = tasks.find((x) => x.id === taskDetail) ?? null;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      detailSessionRef.current += 1;
    };
  }, []);

  useEffect(() => {
    activeTaskIdRef.current = task?.id ?? null;
    detailSessionRef.current += 1;
    followupReqIdRef.current += 1;
    recordingFollowupLockRef.current = { current: false };
    setFollowupLoading(false);
    setFollowupDraft(null);
    setRecordingFollowup(false);
  }, [task?.id]);

  useEffect(() => {
    if (workspacePilot) setFollowupTone(space.ai.tone);
  }, [task?.id, space.ai.tone]);

  useEffect(() => {
    if (!task) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTitle(task.title);
    setDesc(task.description || "");
    setShowNewProject(false);
    setNpName("");
    setRemindAtDraft(toLocalDateTimeValue(task?.remindAt));
    setWaitingForDraft(task?.waitingFor || "");
  }, [task]);

  const onDragStart = useCallback((e) => {
    if (!isMobile) return;
    dragStartRef.current = e.touches[0].clientY;
    setDragging(true);
  }, [isMobile]);

  const onDragMove = useCallback((e) => {
    if (dragStartRef.current === null) return;
    const dy = e.touches[0].clientY - dragStartRef.current;
    if (dy > 0) setDragY(dy);
  }, []);

  const onDragEnd = useCallback(() => {
    setDragging(false);
    if (dragY > DISMISS_THRESHOLD) {
      setTaskDetail(null);
    }
    setDragY(0);
    dragStartRef.current = null;
  }, [dragY, setTaskDetail]);

  const closeDrawer = () => {
    if (!title.trim() && task) deleteTask(task.id);
    setTaskDetail(null);
  };
  // Drž v refu vždy nejnovější closeDrawer (kvůli ESC handleru níže).
  useEffect(() => { closeRef.current = closeDrawer; });

  // A11y: ESC zavře, fokus se přesune do dialogu a uvnitř ho udrží (focus-trap),
  // po zavření se vrátí na prvek, ze kterého se drawer otevřel.
  useEffect(() => {
    if (!taskDetail) return;
    const dialog = dialogRef.current;
    const prevFocused = document.activeElement;
    const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
    const visible = () => [...(dialog?.querySelectorAll(FOCUSABLE) || [])].filter((el) => el.offsetParent !== null);

    const tid = setTimeout(() => { (visible()[0] || dialog)?.focus?.(); }, 30);
    const onKey = (e) => {
      if (e.key === "Escape") { e.stopPropagation(); closeRef.current?.(); return; }
      if (e.key === "Tab" && dialog) {
        const els = visible();
        if (!els.length) return;
        const first = els[0], last = els[els.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      clearTimeout(tid);
      document.removeEventListener("keydown", onKey, true);
      if (prevFocused && typeof prevFocused.focus === "function") prevFocused.focus();
    };
  }, [taskDetail]);

  if (!task) return null;

  const s = (u) => {
    updateTask(task.id, u);
  };

  const addPhase = () => {
    const text = newPhase.trim();
    if (!text) return;
    const next = [
      ...(task.phases || []),
      { id: crypto.randomUUID?.() || String(Date.now()), text, date: Date.now() },
    ];
    s({ phases: next });
    setNewPhase("");
  };

  const addCollaborator = () => {
    const name = newCollab.trim();
    if (!name) return;
    const existing = Array.isArray(task.collaborators) ? task.collaborators : [];
    if (!existing.some((c) => c.trim().toLowerCase() === name.toLowerCase())) {
      s({ collaborators: [...existing, name] });
    }
    setNewCollab("");
  };

  const removeCollaborator = (name) => {
    const existing = Array.isArray(task.collaborators) ? task.collaborators : [];
    s({ collaborators: existing.filter((c) => c !== name) });
  };

  const handleGenerateFollowup = async () => {
    if (followupLoading || !task || !allowed(space,"follow",task.projectId)) return;
    const targetTaskId = task.id;
    const reqId = ++followupReqIdRef.current;
    const sessionToken = detailSessionRef.current;
    setFollowupLoading(true);
    try {
      const result = await requestFollowupDraft({
        invokeFn: (...args) => supabase.functions.invoke(...args),
        task,
        waitingFor: waitingForDraft,
        tone: followupTone,
        isStillActive: () =>
          mountedRef.current
          && activeTaskIdRef.current === targetTaskId
          && detailSessionRef.current === sessionToken
          && followupReqIdRef.current === reqId,
        toast,
      });
      if (
        result.ok
        && mountedRef.current
        && activeTaskIdRef.current === targetTaskId
        && detailSessionRef.current === sessionToken
        && followupReqIdRef.current === reqId
      ) {
        setFollowupDraft(result.draft);
      }
    } finally {
      if (mountedRef.current && detailSessionRef.current === sessionToken && followupReqIdRef.current === reqId) {
        setFollowupLoading(false);
      }
    }
  };

  const handleCopyFollowup = () => {
    copyFollowupMessage({ draft: followupDraft, toast });
  };

  const handleRecordFollowupSent = async () => {
    const sessionLock = recordingFollowupLockRef.current;
    if (!task || !canEditContent || sessionLock.current) return;
    const targetTaskId = task.id;
    const sessionToken = detailSessionRef.current;
    setRecordingFollowup(true);
    try {
      await recordConfirmedFollowupSent({
        taskId: targetTaskId,
        waitingFor: waitingForDraft.trim() || task.waitingFor || "",
        canEditContent,
        confirm,
        updateTask,
        isStillActive: () =>
          mountedRef.current
          && activeTaskIdRef.current === targetTaskId
          && detailSessionRef.current === sessionToken,
        toast,
        lockRef: sessionLock,
        idGenerator: uuid4,
      });
    } finally {
      if (mountedRef.current && detailSessionRef.current === sessionToken) {
        setRecordingFollowup(false);
      }
    }
  };

  const handleAnalyzeEmail = async () => {
    const raw = emailText.trim();
    if (!raw || emailLoading || !allowed(space,"mail",task.projectId)) return;
    setEmailLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("ai-task-assist", {
        body: {
          action: "parse_email",
          emailText: raw,
          todayDate: formatDateKey(startOfToday()),
          task: {
            title: task.title,
            description: task.description,
            status: task.status,
            dueDate: task.dueDate,
          },
        },
      });
      if (error || data?.error) {
        toast(data?.error || error?.message || "Nepodařilo se zpracovat e-mail pomocí AI.", "error");
        return;
      }
      const parsed = parseAiJsonResult(data?.result);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        toast("AI vrátilo neplatný formát výstupu.", "error");
        return;
      }
      setEmailResult(parsed);
    } catch (err) {
      toast(err?.message || "Chyba při analýze e-mailu", "error");
    } finally {
      setEmailLoading(false);
    }
  };

  const handleApplyEmailResult = () => {
    if (!emailResult) return;
    const patch = {};

    const summary = typeof emailResult.summary === "string" ? emailResult.summary.trim() : "";
    const recommendation = typeof emailResult.recommendation === "string" ? emailResult.recommendation.trim() : "";
    if (summary || recommendation) {
      const phaseText = `📧 ${summary}${recommendation ? ` — Doporučení: ${recommendation}` : ""}`.trim();
      patch.phases = [
        ...(task.phases || []),
        { id: uuid4(), date: new Date().toISOString(), text: phaseText },
      ];
    }

    if (Array.isArray(emailResult.subtasks) && emailResult.subtasks.length > 0) {
      const currentSubs = Array.isArray(task.subtasks) ? task.subtasks : [];
      const existingTexts = new Set(currentSubs.map((sub) => String(sub?.text || "").trim().toLowerCase()));
      const newSubs = [];
      for (const rawSub of emailResult.subtasks) {
        const subText = String(rawSub || "").trim();
        if (subText && !existingTexts.has(subText.toLowerCase())) {
          existingTexts.add(subText.toLowerCase());
          newSubs.push({ id: uuid4(), text: subText, done: false });
        }
      }
      if (newSubs.length > 0) {
        patch.subtasks = [...currentSubs, ...newSubs];
      }
    }

    const validStatuses = new Set(["todo", "doing", "waiting", "done"]);
    if (typeof emailResult.recommendedStatus === "string" && validStatuses.has(emailResult.recommendedStatus)) {
      patch.status = emailResult.recommendedStatus;
    }

    if (typeof emailResult.waitingFor === "string" && emailResult.waitingFor.trim()) {
      patch.waitingFor = emailResult.waitingFor.trim();
      setWaitingForDraft(patch.waitingFor);
    }

    if (Array.isArray(emailResult.people) && emailResult.people.length > 0) {
      const existingCollabs = Array.isArray(task.collaborators) ? task.collaborators : [];
      const seen = new Set(existingCollabs.map((c) => c.trim().toLowerCase()));
      const merged = [...existingCollabs];
      for (const p of emailResult.people) {
        const name = String(p || "").trim();
        if (name && !seen.has(name.toLowerCase())) {
          seen.add(name.toLowerCase());
          merged.push(name);
        }
      }
      if (merged.length > existingCollabs.length) {
        patch.collaborators = merged;
      }
    }

    if (!task.dueDate && typeof emailResult.dueDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(emailResult.dueDate.trim())) {
      patch.dueDate = emailResult.dueDate.trim();
    }

    if (Object.keys(patch).length > 0) {
      s(patch);
    }
    toast("Výsledky z e-mailu použity do úkolu", "success");
    setEmailResult(null);
    setEmailText("");
    setEmailOpen(false);
  };

  const toggleExistingTag = async (id) => {
    const currentIds=task.tagIds||[];
    if(currentIds.includes(id)){s({tagIds:currentIds.filter(t=>t!==id)});return;}
    const taskId=task.id;
    const session=detailSessionRef.current;
    const planned=await prepareTagAssignment({...task,tagIds:[...currentIds,id]},currentIds);
    if(!planned||!mountedRef.current||activeTaskIdRef.current!==taskId||detailSessionRef.current!==session)return;
    const patch=Object.fromEntries(["priority","assigneeUserId","remindAt","subtasks"].filter(field=>Object.hasOwn(planned,field)&&planned[field]!==task[field]).map(field=>[field,planned[field]]));
    const result=await updateTask(taskId,current=>{
      const liveIds=current.tagIds||[];
      if(liveIds.includes(id)||liveIds.length!==currentIds.length||!currentIds.every(t=>liveIds.includes(t)))return null;
      if(Object.keys(patch).some(field=>current[field]!==task[field]))return null;
      return {...patch,tagIds:[...currentIds,id]};
    });
    if(!result?.ok)toast("Změnu štítku se nepodařilo potvrdit.","error");
  };

  const handleCreateTagInline = (name) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const match = tags.find((tg) => tg.name.trim().toLowerCase() === trimmed.toLowerCase());
    if (match) {
      if (!(task.tagIds || []).includes(match.id)) {
        toggleExistingTag(match.id);
      }
    } else {
      const BRAND_COLORS = [
        "#e11d48", "#db2777", "#c084fc", "#6366f1", "#3b82f6",
        "#06b6d4", "#14b8a6", "#10b981", "#f59e0b", "#f97316"
      ];
      const randomColor = BRAND_COLORS[Math.floor(Math.random() * BRAND_COLORS.length)];
      const newTg = addTag({ name: trimmed, color: randomColor });
      if (newTg) {
        s({ tagIds: [...(task.tagIds || []), newTg.id] });
        toast("Tag vytvořen a přiřazen", "success");
      }
    }
    setNewTagName("");
  };

  const createProjectInline = () => {
    if (!npName.trim()) return;
    const p = addProject({ name: npName.trim() });
    s({ projectId: p.id });
    setNpName("");
    setShowNewProject(false);
    toast("Projekt vytvořen a přiřazen", "success");
  };

  const taskNumber = String(task.id).slice(0, 8);
  const projectObj = projects.find((p) => p.id === task.projectId);

  return (
    <div
      className="overlay"
      onClick={closeDrawer}
      style={isMobile ? {
        zIndex: 9999,
        padding: 0,
        position: "fixed",
        inset: 0,
        background: "var(--bg-2)",
        display: "block",
        backdropFilter: "none",
        WebkitBackdropFilter: "none",
      } : { zIndex: 9999 }}
    >
      <div
        className="detail"
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Detail úkolu: ${task.title || "bez názvu"}`}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        style={isMobile ? {
          transform: `translateY(${dragY}px)`,
          transition: dragging ? "none" : "transform .3s cubic-bezier(.4,0,.2,1)",
          borderRadius: 0,
          top: 0,
          position: "fixed",
          bottom: 0,
          left: 0,
          right: 0,
          width: "100%",
          maxWidth: "100%",
          height: "100%",
          maxHeight: "100%",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          background: "var(--bg-2)",
          border: "none",
          boxShadow: "none",
          margin: 0,
        } : undefined}
      >
        {/* Mobile drag handle */}
        {isMobile && (
          <div
            onTouchStart={onDragStart}
            onTouchMove={onDragMove}
            onTouchEnd={onDragEnd}
            style={{
              display: "flex", justifyContent: "center",
              paddingTop: "calc(10px + env(safe-area-inset-top, 0px))",
              paddingBottom: "4px",
              cursor: "grab", touchAction: "none",
              background: "var(--bg-2)",
              flexShrink: 0,
            }}
          >
            <div style={{ width: 40, height: 4, borderRadius: 2, background: "var(--border-soft)" }} />
          </div>
        )}

        {/* ── Header ── */}
        <div className="detail-top" style={isMobile ? { background: "var(--bg-2)", flexShrink: 0 } : undefined}>
          <div className="detail-top-l">Detail úkolu · #{taskNumber}</div>
          <div className="row">
            <button className="icon-btn" onClick={closeDrawer}>
              <Icon name="x" size={14} color="var(--text-2)" strokeWidth={2} />
            </button>
          </div>
        </div>

        {/* ── Body ── */}
        <div
          className="detail-body"
          style={isMobile ? {
            flex: 1,
            overflowY: "auto",
            paddingBottom: "calc(104px + env(safe-area-inset-bottom, 0px))",
            scrollPaddingBottom: "calc(104px + env(safe-area-inset-bottom, 0px))",
          } : undefined}
        >

          {/* Star + Project pill + Priority + Due (top row) */}
          <div className="row">
            <button
              className={`icon-btn star ${task.starred ? "on" : ""}`}
              onClick={() => s({ starred: !task.starred })}
              title={task.starred ? "Odebrat z TOP" : "Přidat do TOP"}
            >
              <Icon name="star" size={18} color="#eab308" fill={task.starred ? "#eab308" : "none"} strokeWidth={1.75} />
            </button>
            {projectObj && (
              <span className="proj-pill" style={{ "--proj-color": projectColor(projectObj.id) }}>
                <span className="pp-dot" />
                {projectObj.name}
              </span>
            )}
            <PrioChip priority={task.priority} />
            {task.dueDate && (
              <span className={`due ${task.dueDate < formatDateKey(startOfToday()) ? "overdue" : ""}`}>
                {task.dueDate}
              </span>
            )}
          </div>

          {/* Title */}
          <input
            className="detail-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => s({ title })}
            placeholder="Název úkolu"
            autoFocus={!task.title}
            style={{ border: "none", background: "transparent", outline: "none", width: "100%", cursor: "text", color: "var(--text)" }}
          />

          {/* ── Grid: Status, Priority, Due, Project, Tags, Assignee ── */}
          <div className="detail-grid">

            <div className="detail-k">Status</div>
            <div className="detail-v">
              {Object.entries(STATUSES).map(([k, v]) => (
                <span
                  key={k}
                  className={`chip ${task.status === k ? "active" : ""}`}
                  onClick={(e) => {
                    if (k === "done" && task.status !== "done") {
                      triggerConfettiBurst(e);
                    }
                    s({ status: k });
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
                onClick={() => s({ priority: null })}
              >
                — Žádná
              </span>
              {Object.entries(PRIORITIES).map(([k, v]) => (
                <span
                  key={k}
                  className={`chip ${task.priority === k ? "active" : ""}`}
                  onClick={() => s({ priority: k })}
                  style={task.priority === k ? { borderColor: v.color, color: v.color, background: v.bg } : undefined}
                >
                  <Icon name={v.icon} size={11} color="currentColor" strokeWidth={2.5} />
                  {v.label}
                </span>
              ))}
            </div>

            <div className="detail-k">Termín</div>
            <div className="detail-v" style={{ flexDirection: "column", alignItems: "flex-start", gap: 6 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <div style={{ position: "relative", display: "inline-flex", alignItems: "center" }}>
                  <span style={{ position: "absolute", left: 10, pointerEvents: "none", display: "flex", zIndex: 1 }}>
                    <Icon name="calendar" size={14} color="var(--text-3)" strokeWidth={1.75} />
                  </span>
                  <input
                    type="date"
                    className="detail-input"
                    value={task.dueDate || ""}
                    onChange={(e) => s({ dueDate: e.target.value || null })}
                    onClick={(e) => { try { e.target.showPicker(); } catch(err) {} }}
                    onFocus={(e) => { try { e.target.showPicker(); } catch(err) {} }}
                    style={{ maxWidth: 180, width: "auto", paddingLeft: 32 }}
                  />
                </div>
                {task.dueDate && (
                  <button
                    className="chip"
                    onClick={() => s({ dueDate: null })}
                    title="Zrušit termín"
                    style={{ padding: "2px 8px", fontSize: 12, color: "var(--text-3)" }}
                  >✕</button>
                )}
              </div>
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
                      onClick={() => s({ dueDate: val })}
                      style={{ padding: "2px 9px", fontSize: 12 }}
                    >{label}</button>
                  );
                })}
              </div>
              <span style={{ fontFamily: "var(--mono)", fontSize: 11, color: "var(--text-3)" }}>
                založeno {formatDate(task.createdAt, { day: "numeric", month: "long", year: "numeric" })}
              </span>
            </div>

            <div className="detail-k">Projekt</div>
            <div className="detail-v" style={{ flexDirection: "column", alignItems: "stretch" }}>
              <select
                className="detail-input"
                value={task.projectId || ""}
                onChange={(e) => {
                  if (e.target.value === "__new__") {
                    setShowNewProject(true);
                    return;
                  }
                  s({ projectId: e.target.value || null });
                }}
                style={{ width: "100%" }}
              >
                <option value="">Inbox (bez projektu)</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({PROJ_STATUS[p.status]?.label || p.status})
                  </option>
                ))}
                <option value="__new__">+ Vytvořit nový projekt…</option>
              </select>

              {showNewProject && (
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

            <div className="detail-k">Tagy</div>
            <div className="detail-v" style={{ flexDirection: "column", alignItems: "stretch", gap: 10 }}>
              {/* Active Task Tags */}
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {(task.tagIds || []).length > 0 ? (
                  tags.filter(tg => (task.tagIds || []).includes(tg.id)).map((tg) => {
                    const c = tg.color;
                    return (
                      <span
                        key={tg.id}
                        className="tag"
                        onClick={() => s({ tagIds: task.tagIds.filter((id) => id !== tg.id) })}
                        style={{
                          cursor: "pointer",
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
                        <Icon name="x" size={10} color={c || "var(--accent)"} strokeWidth={2.5} />
                      </span>
                    );
                  })
                ) : (
                  <span style={{ fontSize: 12, color: "var(--text-4)" }}>Žádné štítky</span>
                )}
              </div>

              {/* Tag Search / Add Input */}
              <div style={{ display: "flex", flexDirection: "column", gap: 6, width: "100%" }}>
                <div style={{ position: "relative" }}>
                  <span style={{
                    position: "absolute", left: 10, top: "50%",
                    transform: "translateY(-50%)", pointerEvents: "none",
                    display: "flex", opacity: 0.5,
                  }}>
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
                    placeholder="Hledat nebo vytvořit štítek…"
                  />
                </div>
              </div>

              {/* Interactive Filtered Tag List */}
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {(() => {
                  const searchLower = newTagName.trim().toLowerCase();
                  const filteredTags = searchLower
                    ? tags.filter(tg => tg.name.toLowerCase().includes(searchLower))
                    : tags;

                  return (
                    <>
                      {filteredTags.length > 0 ? (
                        <div style={{
                          display: "flex",
                          flexWrap: "wrap",
                          gap: 6,
                          maxHeight: 120,
                          overflowY: "auto",
                          padding: "6px 8px",
                          border: "1px solid var(--border-soft)",
                          borderRadius: 8,
                          background: "var(--bg-3)"
                        }}>
                          {filteredTags.map((tg) => {
                            const active = (task.tagIds || []).includes(tg.id);
                            return (
                              <span
                                key={tg.id}
                                className="tag"
                                onClick={()=>toggleExistingTag(tg.id)}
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
                                <span style={{
                                  width: 8,
                                  height: 8,
                                  borderRadius: "50%",
                                  background: tg.color || "var(--accent)",
                                  display: "inline-block",
                                }} />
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

                      {searchLower && !tags.some(tg => tg.name.toLowerCase() === searchLower) && (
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
                            marginTop: 2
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
            </div>

            <div className="detail-k">Přiřazeno</div>
            <div className="detail-v" style={{ flex: 1 }}>
              <AssigneeSelector currentAssigneeId={task.assigneeUserId} onChange={(uid) => s({ assigneeUserId: uid })} />
            </div>
          </div>

          {/* ── Description ── */}
          <div className="detail-sect">
            <div className="detail-h" style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              Popis
              {desc.trim() && (
                <button
                  onClick={() => setDescPreview(v => !v)}
                  style={{
                    background: "none", border: "none", cursor: "pointer",
                    fontSize: 11.5, fontWeight: 600, color: "var(--accent)",
                    display: "flex", alignItems: "center", gap: 4, padding: "2px 0",
                  }}
                >
                  {descPreview
                    ? <><Icon name="edit-3" size={11} color="currentColor" strokeWidth={2.5} /> Upravit</>
                    : <><Icon name="eye" size={11} color="currentColor" strokeWidth={2.5} /> Náhled</>}
                </button>
              )}
            </div>
            {descPreview && desc.trim() ? (
              <div
                onClick={() => setDescPreview(false)}
                title="Klikni pro editaci"
                style={{
                  cursor: "text", padding: "10px 14px",
                  background: "var(--surface-2)", border: "1px solid var(--border)",
                  borderRadius: "var(--r)", minHeight: 72,
                }}
              >
                {renderMarkdown(desc)}
              </div>
            ) : (
              <textarea
                className="detail-input"
                value={desc}
                onChange={(e) => setDesc(e.target.value)}
                onBlur={() => s({ description: desc })}
                rows={4}
                placeholder="Poznámky, kontext, odkazy… (podporuje Markdown)"
                style={{ resize: "vertical", minHeight: 80 }}
              />
            )}
          </div>

          {/* ── AI Assistant ── */}
          <div className="detail-sect">
            <AITaskAssist task={task} onTitleChange={setTitle} />
          </div>

          {/* ── Subtasks ── */}
          <div className="detail-sect">
            <SubtasksSection task={task} updateTask={updateTask} />
          </div>

          {/* ── People & Waiting For ── */}
          <div className="detail-sect">
            <div className="detail-h">Lidé &amp; stav čekání</div>
            <div className="row" style={{ gap: 8, marginBottom: 10 }}>
              <input
                className="detail-input"
                value={waitingForDraft}
                disabled={!canEditContent}
                onChange={(e) => setWaitingForDraft(e.target.value)}
                onBlur={() => {
                  if (!canEditContent) return;
                  const next = waitingForDraft.trim() || null;
                  if (next !== (task.waitingFor ?? null)) s({ waitingFor: next });
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && canEditContent) {
                    e.preventDefault();
                    const next = waitingForDraft.trim() || null;
                    if (next !== (task.waitingFor ?? null)) s({ waitingFor: next });
                  }
                }}
                placeholder="Čeká na… (např. reakce mailem od Malone)"
              />
              {waitingForDraft && canEditContent && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => { setWaitingForDraft(""); s({ waitingFor: null }); }}
                  title="Vymazat čekání"
                  style={{ flexShrink: 0 }}
                >
                  ×
                </button>
              )}
            </div>

            {(task.collaborators || []).length > 0 && (
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
                {(task.collaborators || []).map((person) => (
                  <span
                    key={person}
                    style={{
                      display: "inline-flex", alignItems: "center", gap: 6,
                      padding: "3px 9px", borderRadius: 999,
                      background: "var(--bg-2)", border: "1px solid var(--border)",
                      fontSize: 12, color: "var(--text)",
                    }}
                  >
                    <span>👥 {person}</span>
                    {canEditContent && (
                      <button
                        type="button"
                        onClick={() => removeCollaborator(person)}
                        style={{ background: "none", border: "none", color: "var(--text-3)", cursor: "pointer", padding: 0, lineHeight: 1 }}
                        title="Odebrat"
                      >
                        ×
                      </button>
                    )}
                  </span>
                ))}
              </div>
            )}

            {canEditContent && (
              <div className="row" style={{ gap: 8 }}>
                <input
                  className="detail-input"
                  value={newCollab}
                  onChange={(e) => setNewCollab(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addCollaborator(); } }}
                  placeholder="Kdo na tom pracuje… (Enter přidá jméno)"
                />
                <button type="button" className="btn" onClick={addCollaborator} style={{ flexShrink: 0 }}>+</button>
              </div>
            )}

            {(task.status === "waiting" || Boolean(task.waitingFor || waitingForDraft.trim())) && (
              <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px dashed var(--border-soft)", display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                  <div style={{ display: "flex", gap: 4, background: "var(--bg-2)", padding: 2, borderRadius: 8, border: "1px solid var(--border-soft)" }}>
                    <button
                      type="button"
                      onClick={() => setFollowupTone("friendly")}
                      style={{
                        padding: "3px 9px", borderRadius: 6, fontSize: 11.5, fontWeight: 600, border: "none", cursor: "pointer",
                        background: followupTone === "friendly" ? "var(--surface)" : "transparent",
                        color: followupTone === "friendly" ? "var(--text)" : "var(--text-3)",
                      }}
                    >
                      Tykání
                    </button>
                    <button
                      type="button"
                      onClick={() => setFollowupTone("formal")}
                      style={{
                        padding: "3px 9px", borderRadius: 6, fontSize: 11.5, fontWeight: 600, border: "none", cursor: "pointer",
                        background: followupTone === "formal" ? "var(--surface)" : "transparent",
                        color: followupTone === "formal" ? "var(--text)" : "var(--text-3)",
                      }}
                    >
                      Vykání
                    </button>
                  </div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="btn"
                      onClick={handleGenerateFollowup}
                      disabled={followupLoading || !allowed(space,"follow",task.projectId)}
                      title={allowed(space,"follow",task.projectId)?undefined:"Vypnuto v předvolbách prostoru"}
                      style={{ fontSize: 12 }}
                    >
                      <Icon name="sparkles" size={12} color="var(--accent)" /> {followupLoading ? "Píšu návrh…" : "Napsat follow-up"}
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={handleRecordFollowupSent}
                      disabled={!canEditContent || recordingFollowup}
                      style={{ fontSize: 12 }}
                    >
                      <Icon name="check" size={12} color="currentColor" /> {recordingFollowup ? "Ukládám…" : "Zaznamenat odeslání"}
                    </button>
                  </div>
                </div>

                {followupDraft && (
                  <div style={{ padding: "10px 12px", borderRadius: 10, background: "var(--bg-2)", border: "1px solid var(--border)", display: "flex", flexDirection: "column", gap: 6, fontSize: 12.5 }}>
                    {followupDraft.subject && (
                      <div style={{ fontWeight: 600, color: "var(--text)" }}>Předmět: {followupDraft.subject}</div>
                    )}
                    <div style={{ whiteSpace: "pre-wrap", color: "var(--text-2)", lineHeight: 1.45 }}>{followupDraft.body}</div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end", marginTop: 2 }}>
                      <button type="button" className="btn" onClick={() => setFollowupDraft(null)} style={{ fontSize: 11.5 }}>Zavřít</button>
                      <button type="button" className="btn primary" onClick={handleCopyFollowup} style={{ fontSize: 11.5 }}>Kopírovat zprávu</button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* ── AI Email Parser ── */}
          <div className="detail-sect">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: emailOpen ? 10 : 0 }}>
              <div className="detail-h" style={{ marginBottom: 0 }}>Zpracovat e-mail / komunikaci (AI)</div>
              <button
                type="button"
                className={`btn ${emailOpen ? "primary" : ""}`}
                disabled={!emailOpen && !allowed(space,"mail",task.projectId)}
                title={allowed(space,"mail",task.projectId)?undefined:"Vypnuto v předvolbách prostoru"}
                onClick={() => setEmailOpen((v) => !v)}
                style={{ fontSize: 12 }}
              >
                <Icon name="sparkles" size={12} color="currentColor" /> {emailOpen ? "Skrýt" : "Vložit e-mail"}
              </button>
            </div>

            {emailOpen && (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <textarea
                  className="detail-input"
                  rows={4}
                  value={emailText}
                  onChange={(e) => setEmailText(e.target.value)}
                  placeholder="Vlož text e-mailu nebo vlákna zpráv… AI vyzobe aktuální stav, lidi, podúkoly, termín a doporučí další krok."
                  style={{ resize: "vertical", minHeight: 88 }}
                />
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="btn primary"
                    onClick={handleAnalyzeEmail}
                    disabled={!emailText.trim() || emailLoading || !allowed(space,"mail",task.projectId)}
                    style={{ fontSize: 12 }}
                  >
                    {emailLoading ? "Analyzuji e-mail…" : "Analyzovat e-mail pomocí AI"}
                  </button>
                </div>

                {emailResult && (
                  <div style={{ padding: "10px 12px", borderRadius: 12, background: "var(--bg-2)", border: "1px solid var(--border)", display: "flex", flexDirection: "column", gap: 8, fontSize: 12.5 }}>
                    {emailResult.summary && (
                      <div><strong>Aktuální stav:</strong> {emailResult.summary}</div>
                    )}
                    {emailResult.recommendation && (
                      <div><strong>Doporučení:</strong> {emailResult.recommendation}</div>
                    )}
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {emailResult.recommendedStatus && (
                        <span style={{ padding: "2px 8px", borderRadius: 999, background: "var(--surface)", border: "1px solid var(--border)" }}>
                          Stav: {STATUSES[emailResult.recommendedStatus]?.label || emailResult.recommendedStatus}
                        </span>
                      )}
                      {emailResult.waitingFor && (
                        <span style={{ padding: "2px 8px", borderRadius: 999, background: "rgba(245, 158, 11, 0.14)", color: "#d97706", fontWeight: 600 }}>
                          ⏳ {emailResult.waitingFor}
                        </span>
                      )}
                      {emailResult.dueDate && (
                        <span style={{ padding: "2px 8px", borderRadius: 999, background: "var(--surface)", border: "1px solid var(--border)" }}>
                          Termín: {emailResult.dueDate}
                        </span>
                      )}
                      {Array.isArray(emailResult.people) && emailResult.people.map((p) => (
                        <span key={p} style={{ padding: "2px 8px", borderRadius: 999, background: "var(--surface)", border: "1px solid var(--border)" }}>
                          👥 {p}
                        </span>
                      ))}
                    </div>
                    {Array.isArray(emailResult.subtasks) && emailResult.subtasks.length > 0 && (
                      <div>
                        <strong>Navržené podúkoly:</strong>
                        <ul style={{ margin: "4px 0 0 18px", padding: 0 }}>
                          {emailResult.subtasks.map((sub, idx) => (
                            <li key={idx}>{sub}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                      <button type="button" className="btn" onClick={() => setEmailResult(null)} style={{ fontSize: 12 }}>Zahodit</button>
                      <button type="button" className="btn primary" onClick={handleApplyEmailResult} style={{ fontSize: 12 }}>
                        Použít do úkolu
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* ── Phases ── */}
          <div className="detail-sect">
            <div className="detail-h">Průběh a fáze</div>

            {(task.phases || []).length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 10 }}>
                {(task.phases || []).slice().reverse().map((ph) => (
                  <div
                    key={ph.id}
                    style={{
                      padding: "10px 14px",
                      background: "var(--bg-2)",
                      borderRadius: "var(--r, 14px)",
                      border: "1px solid var(--border-soft)",
                      display: "flex", gap: 10, alignItems: "flex-start",
                    }}
                  >
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 13, lineHeight: 1.4 }}>{ph.text}</div>
                      <div style={{ fontFamily: "var(--mono)", fontSize: 12, color: "var(--text-3)", marginTop: 4 }}>
                        {formatDateTime(ph.date)}
                      </div>
                    </div>
                    <button
                      className="icon-btn"
                      onClick={() => {
                        const next = (task.phases || []).filter((x) => x.id !== ph.id);
                        s({ phases: next });
                      }}
                      title="Smazat"
                    >
                      <Icon name="x" size={14} color="var(--text-3)" strokeWidth={2} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="row" style={{ gap: 8 }}>
              <input
                className="detail-input"
                value={newPhase}
                onChange={(e) => setNewPhase(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") addPhase(); }}
                placeholder="Nová fáze / záznam průběhu…"
              />
              <button className="btn primary" onClick={addPhase} style={{ flexShrink: 0 }}>+</button>
            </div>
          </div>

          {/* ── Reminder ── */}
          <div className="detail-sect">
            <div className="detail-h">Připomínka e-mailem</div>
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              <input
                type="datetime-local"
                className="detail-input"
                value={remindAtDraft}
                onChange={(e) => setRemindAtDraft(e.target.value)}
                onBlur={(e) => {
                  const val = e.target.value ? new Date(e.target.value).toISOString() : null;
                  if (val !== (task.remindAt ?? null)) s({ remindAt: val });
                }}
                style={{ width: "auto" }}
              />
              {task.remindAt && (
                <button
                  className="btn danger"
                  onClick={() => { setRemindAtDraft(""); s({ remindAt: null }); }}
                  style={{ fontSize: 12 }}
                >
                  <Icon name="x" size={12} color="currentColor" strokeWidth={2} /> Zrušit
                </button>
              )}
            </div>
            {task.remindAt && (
              <div style={{ fontSize: 12, color: "var(--text-3)", marginTop: 5 }}>
                Nastaveno: {formatDate(task.remindAt, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}
              </div>
            )}
          </div>

          {/* ── Recurrence ── */}
          <div className="detail-sect">
            <div className="detail-h">Opakování</div>
            <div className="row" style={{ flexWrap: "wrap", gap: 6 }}>
              {[
                { value: null, label: "Žádné" },
                { value: "daily", label: "Každý den" },
                { value: "weekdays", label: "Pracovní dny" },
                { value: "weekly", label: "Každý týden" },
                { value: "biweekly", label: "Každé 2 týdny" },
                { value: "monthly", label: "Každý měsíc" },
              ].map(({ value, label }) => {
                const active = (task.recurrence ?? null) === value;
                return (
                  <span
                    key={String(value)}
                    className={`chip ${active ? "active" : ""}`}
                    onClick={() => updateTask(task.id, { recurrence: value })}
                    style={{ cursor: "pointer" }}
                  >
                    {label}
                  </span>
                );
              })}
            </div>
            {task.recurrence && (
              <>
                <div style={{ marginTop: 8, fontSize: 12, color: "var(--text-3)" }}>
                  ↺ Opakuje se <strong style={{ color: "var(--text-2)" }}>
                    {(RECURRENCE_LABELS[task.recurrence] || task.recurrence).toLowerCase()}
                  </strong> — po dokončení se automaticky vytvoří nový úkol.
                </div>
                <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                  <button
                    className="btn"
                    style={{ fontSize: 12, gap: 5, display: "inline-flex", alignItems: "center" }}
                    title="Přeskočí toto opakování a posune termín na příští"
                    onClick={() => {
                      if (!task.dueDate) return;
                      const nextDue = getNextRecurrenceDueDate(task.recurrence, task.dueDate);
                      if (nextDue) updateTask(task.id, { dueDate: nextDue });
                    }}
                  >
                    <Icon name="skip-forward" size={12} color="currentColor" strokeWidth={2} />
                    Přeskočit
                  </button>
                  <button
                    className="btn"
                    style={{ fontSize: 12, gap: 5, display: "inline-flex", alignItems: "center", color: "var(--text-3)" }}
                    title="Zastavit opakování tohoto úkolu"
                    onClick={() => updateTask(task.id, { recurrence: null })}
                  >
                    <Icon name="x-circle" size={12} color="currentColor" strokeWidth={2} />
                    Zastavit
                  </button>
                </div>
              </>
            )}
          </div>

          {/* ── Attachments ── */}
          <div className="detail-sect">
            <div className="detail-h">Přílohy</div>
            <AttachmentsMiniList taskId={task.id} />
          </div>

          {/* ── Notes ── */}
          <div className="detail-sect">
            <div className="detail-h">Poznámky</div>
            <NotesMiniList taskId={task.id} />
          </div>

          {/* ── Footer metadata ── */}
          <div style={{ borderTop: "1px solid var(--border-soft)", paddingTop: 12, marginTop: 28, fontSize: 12, color: "var(--text-3)", fontFamily: "var(--mono)" }}>
            <div>Vytvořeno: {formatDateTime(task.createdAt)}</div>
            <div>Upraveno: {formatDateTime(task.updatedAt)}</div>
            {task.completedAt && <div style={{ color: "var(--green)" }}>Dokončeno: {formatDateTime(task.completedAt)}</div>}
          </div>

          {/* ── Danger zone ── */}
          <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
            <button
              className="btn"
              style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, fontSize: 13 }}
              onClick={() => {
                const copy = addTask({
                  title: `Kopie: ${task.title}`,
                  description: task.description,
                  status: "todo",
                  priority: task.priority,
                  dueDate: task.dueDate,
                  projectId: task.projectId,
                  tagIds: task.tagIds || [],
                  subtasks: (task.subtasks || []).map((st) => ({ ...st, done: false })),
                  recurrence: task.recurrence,
                  assigneeUserId: task.assigneeUserId ?? null,
                  starred: false,
                });
                if (copy?.id) setTaskDetail(copy.id);
              }}
            >
              <Icon name="copy" size={13} color="currentColor" strokeWidth={2} />
              Duplikovat
            </button>
            <button
              className="btn danger"
              style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, fontSize: 13 }}
              onClick={async () => {
                if (await confirm("Smazat úkol?")) {
                  setTaskDetail(null);
                  deleteTask(task.id);
                }
              }}
            >
              <Icon name="trash-2" size={13} color="currentColor" strokeWidth={2} />
              Smazat úkol
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
