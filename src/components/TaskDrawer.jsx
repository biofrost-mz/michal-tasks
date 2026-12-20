import { useTagAssignment } from "../hooks/useTagAssignment.js";
import React, { useState, useEffect, useRef, useCallback } from 'react'
import { ArrowLeft, Trash2, CalendarClock, Clock, ChevronDown, Check, Copy, RotateCcw, NotebookPen, Paperclip, Users, History, MessagesSquare, Bell, Repeat } from 'lucide-react'
import { DesignRoot } from '../design/DesignRoot.jsx'
import { Button } from './ui/index.js'
import { Silk } from '../pages/TeamArt.jsx'
import { taskDetailPilot } from './tasks/taskPilot.js'
import { StateControls, WaitingBox, WaitingDialog, EstimateDialog, DetailFold, DetailGroup } from './tasks/TaskDetailControls.jsx'
import { readWaitingContext, formatEstimate, dueUrgency } from '../utils/taskDetailFields.js'
import './tasks/detail.css'
import { allowed, useSpaceSettings, workspacePilot } from '../context/workspacePreferences.js'
import { useApp } from '../context/AppContext.jsx'
import { useToast } from './Toast.jsx'
import { useConfirm } from './Confirm.jsx'
import Icon from './Icon.jsx'
import AttachmentsMiniList from './AttachmentsMiniList.jsx'
import NotesMiniList from './NotesMiniList.jsx'
import AITaskAssist from './AITaskAssist.jsx'
import SubtasksSection from './task-drawer/SubtasksSection.jsx'
import TaskOrganizationSection from './task-drawer/TaskOrganizationSection.jsx'
import TaskPeopleFollowupSection from './task-drawer/TaskPeopleFollowupSection.jsx'
import TaskEmailSection from './task-drawer/TaskEmailSection.jsx'
import TaskPhasesSection from './task-drawer/TaskPhasesSection.jsx'
import { TaskReminderSection, TaskRecurrenceSection } from './task-drawer/TaskScheduleSection.jsx'
import { formatDate, formatDateTime, formatDateKey } from '../locale.js'
import { RECURRENCE_LABELS } from '../services/recurrenceService.js'
import { projectColor, triggerConfettiBurst, startOfToday, uuid4 } from '../utils.js'
import { invokeAiFunction } from '../services/aiService.js'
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
   TaskDrawer — Atlas .overlay + .detail design
───────────────────────────────────────────── */
export default function TaskDrawer() {
  const {uiSettings,taskDetail,activeWorkspaceId}=useApp();
  const content=<TaskDrawerContent key={taskDetailPilot?`${activeWorkspaceId}:${taskDetail}`:undefined}/>;
  return taskDetailPilot ? <DesignRoot className="td-design" settings={uiSettings}>{content}</DesignRoot> : content;
}

function TaskDrawerContent() {
  const { tasks, projects, tags, addTag, updateTask, deleteTask, addTask, addProject, taskDetail, setTaskDetail, isMobile, canEditContent, userId, activeWorkspaceId, workspaceMembers } = useApp();
  const {value:space} = useSpaceSettings(userId,activeWorkspaceId);
  const toast = useToast();
  const confirm = useConfirm();
  const prepareTagAssignment = useTagAssignment(userId,activeWorkspaceId,tags,workspaceMembers);

  // ── All hooks must be declared before any early return ──
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [descPreview, setDescPreview] = useState(taskDetailPilot);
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
  const [detailModal,setDetailModal]=useState("");
  const [draftError,setDraftError]=useState("");
  const [draftSaving,setDraftSaving]=useState(false);
  const draftFields=useRef({title:null,description:null});
  const draftPromise=useRef(null);
  const closingRef=useRef(false);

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
    if (!taskDetailPilot || draftFields.current.title===null) setTitle(task.title);
    if (!taskDetailPilot || draftFields.current.description===null) setDesc(task.description || "");
    setRemindAtDraft(toLocalDateTimeValue(task.remindAt));
    setWaitingForDraft(task.waitingFor || "");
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
      if(taskDetailPilot)closeRef.current?.();else setTaskDetail(null);
    }
    setDragY(0);
    dragStartRef.current = null;
  }, [dragY, setTaskDetail]);

  const commitDraft = async () => {
    if (!taskDetailPilot || !canEditContent || !task) return true;
    if (draftPromise.current) return draftPromise.current;
    const pending=Object.fromEntries(Object.entries(draftFields.current).filter(([,value])=>value!==null));
    if(!Object.keys(pending).length)return true;
    if(Object.hasOwn(pending,"title")&&!pending.title.trim()){setDraftError("Název úkolu nesmí být prázdný.");return false;}
    setDraftSaving(true);setDraftError("");
    const work=(async()=>{
      const result=await updateTask(task.id,pending);
      if(!mountedRef.current||activeTaskIdRef.current!==task.id)return false;
      if(!result?.ok){setDraftError("Změny se nepodařilo uložit. Můžeš je upravit nebo zahodit.");return false;}
      for(const field of Object.keys(pending))if(draftFields.current[field]===pending[field])draftFields.current[field]=null;
      return true;
    })();
    draftPromise.current=work;
    try{return await work;}finally{draftPromise.current=null;if(mountedRef.current)setDraftSaving(false);}
  };
  const closeDrawer = async () => {
    if (!taskDetailPilot) {if (!title.trim() && task) deleteTask(task.id);setTaskDetail(null);return;}
    if(closingRef.current)return;
    closingRef.current=true;
    try {
      if(await commitDraft()){
        if(Object.values(draftFields.current).some(value=>value!==null)&&!await commitDraft())return;
        if(mountedRef.current&&activeTaskIdRef.current===task?.id)setTaskDetail(null);
      }
    }finally{closingRef.current=false;}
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
      if (taskDetailPilot && e.target.closest?.(".zt-dialog,.zt-options")) return;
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
    if (!canEditContent) return Promise.resolve({ok:false,reason:"forbidden"});
    return updateTask(task.id, u);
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
        invokeFn: invokeAiFunction,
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
    if (!raw || emailLoading || !canEditContent || !allowed(space,"mail",task.projectId)) return;
    const session=detailSessionRef.current;
    setEmailLoading(true);
    try {
      const { data, error } = await invokeAiFunction("ai-task-assist", {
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
      if(!mountedRef.current || session!==detailSessionRef.current)return;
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
      if(mountedRef.current && session===detailSessionRef.current)toast(err?.message || "Chyba při analýze e-mailu", "error");
    } finally {
      if(mountedRef.current && session===detailSessionRef.current)setEmailLoading(false);
    }
  };

  const handleApplyEmailResult = () => {
    if (!emailResult || !canEditContent) return;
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

  const taskNumber = String(task.id).slice(0, 8);
  const projectObj = projects.find((p) => p.id === task.projectId);
  const tomorrow=startOfToday();tomorrow.setDate(tomorrow.getDate()+1);
  const urgency=dueUrgency(task,formatDateKey(startOfToday()),formatDateKey(tomorrow));
  const waitPeople=[...new Set([...(workspaceMembers||[]).map(member=>member.displayName||member.email).filter(Boolean),...(task.collaborators||[]),...tasks.flatMap(item=>readWaitingContext(item).people)])];
  const saveDetailField=async patch=>{const result=await s(patch);if(result?.ok&&Object.hasOwn(patch,"waitingFor"))setWaitingForDraft(patch.waitingFor||"");return !!result?.ok;};


  const duplicateTask = () => {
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
      estimateMinutes: task.estimateMinutes,
      assigneeUserId: task.assigneeUserId ?? null,
      starred: false,
    });
    if (copy?.id) setTaskDetail(copy.id);
  };
  const removeTask = async () => {
    if (await confirm("Smazat úkol?")) {
      setTaskDetail(null);
      deleteTask(task.id);
    }
  };
  const isDone = task.status === "done";
  const toggleDone = (e) => {
    if (!isDone) triggerConfettiBurst(e);
    s({ status: isDone ? "todo" : "done" });
  };
  const assigneeName = (workspaceMembers || []).find((m) => m.userId === task.assigneeUserId);
  const peopleNames = [assigneeName ? (assigneeName.displayName || assigneeName.email) : null, ...(task.collaborators || [])].filter(Boolean);
  const peopleSummary = peopleNames.length ? (assigneeName ? `Řeší ${peopleNames[0]}${peopleNames.length > 1 ? ` + ${peopleNames.length - 1}` : ""}` : peopleNames.join(", ")) : "Nikdo nepřiřazen";
  const lastPhase = (task.phases || []).at(-1);
  const phaseSummary = lastPhase ? `${formatDate(new Date(lastPhase.date).toISOString(), { day: "numeric", month: "numeric" })} · ${lastPhase.text}` : "Zatím bez záznamu";
  const reminderSummary = task.remindAt ? formatDate(new Date(task.remindAt).toISOString(), { weekday: "short", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) : "Vypnuto";
  const recurrenceSummary = task.recurrence ? (RECURRENCE_LABELS[task.recurrence] || task.recurrence) : "Žádné";

  const organizationSection = (
    <TaskOrganizationSection
      key={task.id}
      task={task}
      projects={projects}
      tags={tags}
      canEditContent={canEditContent}
      onUpdate={s}
      updateTask={updateTask}
      addTag={addTag}
      addProject={addProject}
      prepareTagAssignment={prepareTagAssignment}
      toast={toast}
      detailSessionRef={detailSessionRef}
      mountedRef={mountedRef}
      activeTaskIdRef={activeTaskIdRef}
    />
  );
  const descriptionSection = <>
<div className="detail-sect td-description">
            <div className="detail-h" style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              Popis
              {desc.trim() && canEditContent && (
                <button
                  onClick={() => setDescPreview(v => !v)}
                  style={{
                    background: "none", border: "none", cursor: "pointer",
                    fontSize: 11.5, fontWeight: 600, color: "var(--accent)",
                    display: "flex", alignItems: "center", gap: 4, padding: "2px 0",
                  }}
                >
                  {descPreview
                    ? <><Icon name="edit-3" size={11} color="currentColor" strokeWidth={2.5} /> {taskDetailPilot?"Upravit popis":"Upravit"}</>
                    : <><Icon name="eye" size={11} color="currentColor" strokeWidth={2.5} /> Náhled</>}
                </button>
              )}
            </div>
            {descPreview && desc.trim() ? (
              <div
                onClick={canEditContent ? () => setDescPreview(false) : undefined}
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
                readOnly={!canEditContent}
                onChange={(e) => {setDesc(e.target.value);if(taskDetailPilot)draftFields.current.description=e.target.value;}}
                onBlur={() => taskDetailPilot?commitDraft():s({ description:desc })}
                rows={4}
                placeholder="Poznámky, kontext, odkazy… (podporuje Markdown)"
                style={{ resize: "vertical", minHeight: 80 }}
              />
            )}
          </div>
  </>;
  const assistantSection = <>
{canEditContent&&<div className="detail-sect td-ai"><AITaskAssist task={task} onTitleChange={setTitle} /></div>}
  </>;
  const subtasksSection = <>
<div className="detail-sect td-subtasks">
            <SubtasksSection key={task.id} task={task} updateTask={updateTask} canEdit={canEditContent} />
          </div>
  </>;
  const peopleSection = (
    <TaskPeopleFollowupSection
      task={task}
      canEditContent={canEditContent}
      space={space}
      waitingForDraft={waitingForDraft}
      setWaitingForDraft={setWaitingForDraft}
      newCollab={newCollab}
      setNewCollab={setNewCollab}
      onAddCollaborator={addCollaborator}
      onRemoveCollaborator={removeCollaborator}
      onUpdate={s}
      onOpenWaitingModal={() => setDetailModal("waiting")}
      followupTone={followupTone}
      setFollowupTone={setFollowupTone}
      followupLoading={followupLoading}
      followupDraft={followupDraft}
      setFollowupDraft={setFollowupDraft}
      recordingFollowup={recordingFollowup}
      onGenerateFollowup={handleGenerateFollowup}
      onCopyFollowup={handleCopyFollowup}
      onRecordFollowupSent={handleRecordFollowupSent}
    />
  );
  const emailSection = (
    <TaskEmailSection
      task={task}
      canEditContent={canEditContent}
      space={space}
      emailOpen={emailOpen}
      setEmailOpen={setEmailOpen}
      emailText={emailText}
      setEmailText={setEmailText}
      emailLoading={emailLoading}
      emailResult={emailResult}
      setEmailResult={setEmailResult}
      onAnalyzeEmail={handleAnalyzeEmail}
      onApplyEmailResult={handleApplyEmailResult}
    />
  );
  const phasesSection = (
    <TaskPhasesSection
      task={task}
      canEditContent={canEditContent}
      onUpdate={s}
      updateTask={updateTask}
    />
  );
  const reminderSection = (
    <TaskReminderSection
      task={task}
      canEditContent={canEditContent}
      remindAtDraft={remindAtDraft}
      setRemindAtDraft={setRemindAtDraft}
      onUpdate={s}
    />
  );
  const recurrenceSection = (
    <TaskRecurrenceSection
      task={task}
      canEditContent={canEditContent}
      updateTask={updateTask}
    />
  );
  const attachmentsSection = <>
<div className="detail-sect td-attachments">
            <div className="detail-h">Přílohy</div>
            <AttachmentsMiniList taskId={task.id} />
          </div>
  </>;
  const notesSection = <>
<div className="detail-sect td-notes">
            <div className="detail-h">Poznámky</div>
            <NotesMiniList taskId={task.id} />
          </div>
  </>;

  return (
    <div
      className={`overlay ${taskDetailPilot?"td-overlay":""}`}
      onClick={taskDetailPilot?undefined:closeDrawer}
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
        className={`detail ${taskDetailPilot?"td-detail":""}`}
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
        {isMobile && !taskDetailPilot && (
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
          <div className="detail-top-l">{taskDetailPilot?<button type="button" className="td-back" onClick={closeDrawer}><ArrowLeft size={17}/> Zpět</button>:`Detail úkolu · #${taskNumber}`}</div>
          {taskDetailPilot&&<span className="td-header-project">{projectObj?.name||"Bez projektu"}</span>}
          <div className="row">
            <button className="icon-btn" aria-label="Zavřít detail úkolu" onClick={closeDrawer}>
              <Icon name="x" size={14} color="var(--text-2)" strokeWidth={2} />
            </button>
          </div>
        </div>

        {/* ── Body ── */}
        <div
          className={`detail-body ${taskDetailPilot?"td-body":""}`}
          style={isMobile ? {
            flex: 1,
            overflowY: "auto",
            paddingBottom: taskDetailPilot ? 24 : "calc(104px + env(safe-area-inset-bottom, 0px))",
            scrollPaddingBottom: taskDetailPilot ? 24 : "calc(104px + env(safe-area-inset-bottom, 0px))",
          } : undefined}
        >

          {/* Star + Project pill + Priority + Due (top row) */}
          <div className={taskDetailPilot?"td-hero":""}>
          {taskDetailPilot&&<Silk/>}
          <div className="row td-hero-meta">
            <button
              className={`icon-btn star ${task.starred ? "on" : ""}`}
              disabled={!canEditContent}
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
            {!taskDetailPilot&&<PrioChip priority={task.priority} />}
            {!taskDetailPilot&&task.dueDate && (
              <span className={`due ${task.dueDate < formatDateKey(startOfToday()) ? "overdue" : ""}`}>
                {task.dueDate}
              </span>
            )}
          </div>

          {/* Title */}
          {taskDetailPilot ? (
            <div className="td-title-field">
              <span aria-hidden="true">{title || "Název úkolu"}</span>
              <textarea
                className="detail-title"
                rows={1}
                aria-label="Název úkolu"
                value={title}
                readOnly={!canEditContent}
                onChange={(e) => {
                  const value = e.target.value.replace(/[\r\n]+/g, " ");
                  setTitle(value);
                  draftFields.current.title = value;
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    e.currentTarget.blur();
                  }
                }}
                onBlur={() => commitDraft()}
                placeholder="Název úkolu"
                autoFocus={!task.title}
              />
            </div>
          ) : (
            <input
              className="detail-title"
              value={title}
              readOnly={!canEditContent}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={() => s({ title })}
              placeholder="Název úkolu"
              autoFocus={!task.title}
              style={{ border: "none", background: "transparent", outline: "none", width: "100%", cursor: "text", color: "var(--text)" }}
            />
          )}

          {taskDetailPilot&&<StateControls task={task} update={s} disabled={!canEditContent}/>}
          </div>
          {taskDetailPilot&&draftError&&<div className="td-draft-error" role="alert"><strong>{draftError}</strong><div><Button variant="secondary" onClick={()=>setDraftError("")}>Pokračovat v úpravách</Button><Button variant="danger" onClick={()=>{draftFields.current={title:null,description:null};setTitle(task.title);setDesc(task.description||"");setDraftError("");}}>Zahodit změny</Button></div></div>}
          {taskDetailPilot&&<div className="td-quick-meta"><button type="button" data-urgency={urgency} onClick={()=>document.getElementById("td-due-field")?.scrollIntoView({block:"center",behavior:"instant"})}><CalendarClock size={19}/><span><small>Termín</small><strong>{task.dueDate?formatDate(task.dueDate,{day:"numeric",month:"long"}):"Bez termínu"}</strong></span>{urgency!=="normal"&&<small>{urgency==="late"?"Po termínu":urgency==="today"?"Dnes":"Zítra"}</small>}</button><button type="button" disabled={!canEditContent} onClick={()=>setDetailModal("estimate")}><Clock size={19}/><span><small>Odhad práce</small><strong>{formatEstimate(task.estimateMinutes)}</strong></span><ChevronDown size={16}/></button></div>}
          {taskDetailPilot&&<WaitingBox task={task} onEdit={()=>setDetailModal("waiting")} canEdit={canEditContent}/>}
          {taskDetailPilot?<div className="td-columns"><div className="td-column">{subtasksSection}<DetailGroup title="Kontext" className="td-context">{descriptionSection}<DetailFold icon={NotebookPen} title="Poznámky" summary="Související poznámky k úkolu" className="td-fold-notes">{notesSection}</DetailFold><DetailFold icon={Paperclip} title="Přílohy" summary="Soubory do 10 MB" className="td-fold-attachments">{attachmentsSection}</DetailFold><DetailFold icon={Users} title="Lidé" count={peopleNames.length||null} summary={peopleSummary} className="td-fold-people">{peopleSection}</DetailFold><DetailFold icon={History} title="Průběh" count={(task.phases||[]).length||null} summary={phaseSummary} className="td-fold-phases">{phasesSection}</DetailFold><DetailFold icon={MessagesSquare} title="Komunikace" summary="Čekání, e-mail a follow-up" className="td-fold-email">{emailSection}</DetailFold></DetailGroup>{assistantSection}</div><div className="td-column"><DetailGroup title="Organizace" className="td-organization">{organizationSection}<DetailFold icon={Bell} title="Připomínka" summary={reminderSummary} className="td-fold-reminder">{reminderSection}</DetailFold><DetailFold icon={Repeat} title="Opakování" summary={recurrenceSummary} className="td-fold-repeat">{recurrenceSection}</DetailFold></DetailGroup><p className="td-meta-line">Vytvořeno {formatDateTime(task.createdAt)} · Upraveno {formatDateTime(task.updatedAt)}{task.completedAt?` · Dokončeno ${formatDateTime(task.completedAt)}`:""}</p></div></div>:<>{organizationSection}{descriptionSection}{assistantSection}{subtasksSection}{peopleSection}{emailSection}{phasesSection}{reminderSection}{recurrenceSection}{attachmentsSection}{notesSection}</>}
          {/* ── Footer metadata ── */}
          {!taskDetailPilot&&<div style={{ borderTop: "1px solid var(--border-soft)", paddingTop: 12, marginTop: 28, fontSize: 12, color: "var(--text-3)", fontFamily: "var(--mono)" }}>
            <div>Vytvořeno: {formatDateTime(task.createdAt)}</div>
            <div>Upraveno: {formatDateTime(task.updatedAt)}</div>
            {task.completedAt && <div style={{ color: "var(--green)" }}>Dokončeno: {formatDateTime(task.completedAt)}</div>}
          </div>}

          {/* ── Danger zone ── */}
          {canEditContent&&!taskDetailPilot&&<div style={{ display: "flex", gap: 8, marginTop: 16 }}>
            <button
              className="btn"
              style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, fontSize: 13 }}
              onClick={duplicateTask}
            >
              <Icon name="copy" size={13} color="currentColor" strokeWidth={2} />
              Duplikovat
            </button>
            <button
              className="btn danger"
              style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, fontSize: 13 }}
              onClick={removeTask}
            >
              <Icon name="trash-2" size={13} color="currentColor" strokeWidth={2} />
              Smazat úkol
            </button>
          </div>}
        </div>
        {taskDetailPilot && (
          <div className="td-footbar">
            <span className="td-footbar-state" role="status">{draftSaving ? "Ukládám…" : "Uloženo"}</span>
            {canEditContent && <>
              <button type="button" className="td-footbar-icon" aria-label="Duplikovat úkol" title="Duplikovat" onClick={duplicateTask}><Copy size={18}/></button>
              <button type="button" className="td-footbar-icon" data-danger aria-label="Smazat úkol" title="Smazat" onClick={removeTask}><Trash2 size={18}/></button>
              <Button size="lg" variant={isDone ? "secondary" : "primary"} className="td-footbar-done" onClick={toggleDone}>{isDone ? <><RotateCcw size={17}/> Vrátit</> : <><Check size={18}/> Dokončit</>}</Button>
            </>}
          </div>
        )}
        {taskDetailPilot && detailModal==="waiting" && canEditContent && <WaitingDialog task={task} people={waitPeople} onClose={()=>setDetailModal("")} onSave={saveDetailField}/>}
        {taskDetailPilot && detailModal==="estimate" && canEditContent && <EstimateDialog task={task} onClose={()=>setDetailModal("")} onSave={saveDetailField}/>}
      </div>
    </div>
  );
}
