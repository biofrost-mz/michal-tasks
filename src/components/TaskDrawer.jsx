import { useTagAssignment } from "../hooks/useTagAssignment.js";
import React, { useState, useEffect, useRef, useCallback } from 'react'
import {
  AlignLeft,
  Bell,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Folder,
  History,
  Hourglass,
  Inbox,
  Mail,
  MessagesSquare,
  MoreHorizontal,
  NotebookPen,
  Paperclip,
  Pencil,
  Plus,
  Repeat,
  RotateCcw,
  Sparkles,
  Star,
  Tag,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react'
import { DesignRoot } from '../design/DesignRoot.jsx'
import { Button } from './ui/index.js'
import { Silk } from '../pages/TeamArt.jsx'
import { taskDetailPilot } from './tasks/taskPilot.js'
import {
  PriorityGlyph,
  StatusGlyph,
  WaitingBox,
  EstimateDialog,
} from './tasks/TaskDetailControls.jsx'
import { ProjectIcon, colors as projectColors } from '../pages/projects/ProjectArt.jsx'
import { theme as projectTheme } from '../pages/projects/projectTheme.js'
import { STATUSES, PRIORITIES } from '../constants.js'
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
import AssigneeSelector from './task-drawer/AssigneeSelector.jsx'
import { openNativeDatePicker } from "../utils/openNativeDatePicker.js";
import DetailSheet from './task-drawer/DetailSheet.jsx'
import FollowupSheetBody from './task-drawer/FollowupSheetBody.jsx'
import TagsPickerSheet from './task-drawer/TagsPickerSheet.jsx'
import WaitingSheetBody from './task-drawer/WaitingSheetBody.jsx'
import SubtasksSection from './task-drawer/SubtasksSection.jsx'
import TaskOrganizationSection from './task-drawer/TaskOrganizationSection.jsx'
import TaskPeopleFollowupSection from './task-drawer/TaskPeopleFollowupSection.jsx'
import TaskEmailSection from './task-drawer/TaskEmailSection.jsx'
import TaskPhasesSection from './task-drawer/TaskPhasesSection.jsx'
import { TaskReminderSection, TaskRecurrenceSection } from './task-drawer/TaskScheduleSection.jsx'
import { formatDate, formatDateTime, formatDateKey } from '../locale.js'
import { RECURRENCE_LABELS, RECURRENCE_OPTIONS } from '../services/recurrenceService.js'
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
  const { tasks, projects, tags, addTag, updateTask, deleteTask, addTask, addProject, taskDetail, taskDetailSection, setTaskDetail, isMobile, canEditContent, userId, activeWorkspaceId, workspaceMembers } = useApp();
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
  const [detailModal,setDetailModal]=useState(() => {
    if (!taskDetailPilot || !["tags", "due", "estimate", "project"].includes(taskDetailSection)) return "";
    return taskDetailSection === "tags" || canEditContent ? taskDetailSection : "";
  });
  const [scrolled,setScrolled]=useState(false);
  const [descExpanded,setDescExpanded]=useState(false);
  const [commExpanded,setCommExpanded]=useState(false);
  const [peopleExpanded,setPeopleExpanded]=useState(false);
  const [selectedPerson,setSelectedPerson]=useState(null);
  const [personQuery,setPersonQuery]=useState("");
  const [newProjectName,setNewProjectName]=useState("");
  const [projectQuery,setProjectQuery]=useState("");
  const [draftError,setDraftError]=useState("");
  const [draftSaving,setDraftSaving]=useState(false);
  const draftFields=useRef({title:null,description:null});
  const draftPromise=useRef(null);
  const closingRef=useRef(false);
  const detailModalRef=useRef("");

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
    setDescExpanded(false);
    setCommExpanded(false);
    setPeopleExpanded(false);
    setSelectedPerson(null);
    setPersonQuery("");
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
  // Drž v refu vždy nejnovější closeDrawer a detailModal (kvůli ESC handleru níže).
  useEffect(() => { closeRef.current = closeDrawer; });
  useEffect(() => { detailModalRef.current = detailModal; }, [detailModal]);

  // A11y: ESC zavře, fokus se přesune do dialogu a uvnitř ho udrží (focus-trap),
  // po zavření se vrátí na prvek, ze kterého se drawer otevřel.
  useEffect(() => {
    if (!taskDetail) return;
    const dialog = dialogRef.current;
    const prevFocused = document.activeElement;
    const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
    const visible = () => [...(dialog?.querySelectorAll(FOCUSABLE) || [])].filter((el) => el.offsetParent !== null);

    const tid = setTimeout(() => {
      if (detailModalRef.current) return;
      if (taskDetailSection === "subtasks") {
        const subtasks = dialog?.querySelector(".td-subtasks");
        subtasks?.scrollIntoView({ block: "start" });
        subtasks?.querySelector("button")?.focus({ preventScroll: true });
        return;
      }
      (visible()[0] || dialog)?.focus?.();
    }, 30);
    const onKey = (e) => {
      if (taskDetailPilot && (detailModalRef.current || e.target.closest?.(".zt-dialog,.zt-options,.td-sheet"))) return;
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
  }, [taskDetail, taskDetailSection]);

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
  const renderProjectIcon = (proj, size = 18) => {
    if (!proj) return <Folder size={size} aria-hidden="true" />;
    const idx = projectTheme(proj);
    return <ProjectIcon project={proj} fallbackIndex={idx} size={size} strokeWidth={1.85} style={{ color: projectColors[idx] || "var(--zt-action)", flexShrink: 0 }} />;
  };
  const tomorrow = startOfToday();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const todayKey = formatDateKey(startOfToday());
  const tomorrowKey = formatDateKey(tomorrow);
  const urgency = dueUrgency(task, todayKey, tomorrowKey);
  const dueLabel = !task.dueDate
    ? "Nastavit"
    : urgency === "late"
      ? `Po termínu · ${formatDate(task.dueDate, { day: "numeric", month: "numeric" })}`
      : urgency === "today"
        ? `Dnes · ${formatDate(task.dueDate, { day: "numeric", month: "long" })}`
        : urgency === "soon"
          ? `Zítra · ${formatDate(task.dueDate, { day: "numeric", month: "long" })}`
          : formatDate(task.dueDate, { weekday: "short", day: "numeric", month: "long" });
  const shiftDateKey = (days) => {
    const d = startOfToday();
    d.setDate(d.getDate() + days);
    return formatDateKey(d);
  };
  const selectedTags = tags.filter((tg) => (task.tagIds || []).includes(tg.id));
  const toggleTagInSheet = async (id) => {
    if (!canEditContent) return;
    const currentIds = task.tagIds || [];
    if (currentIds.includes(id)) {
      s({ tagIds: currentIds.filter((t) => t !== id) });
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
  const createTagInSheet = (name, chosenColor) => {
    const trimmed = name.trim();
    if (!trimmed || !canEditContent) return;
    const match = tags.find((tg) => tg.name.trim().toLowerCase() === trimmed.toLowerCase());
    if (match) {
      if (!(task.tagIds || []).includes(match.id)) toggleTagInSheet(match.id);
      return;
    }
    const BRAND_COLORS = [
      "#e11d48", "#db2777", "#c084fc", "#6366f1", "#3b82f6",
      "#06b6d4", "#14b8a6", "#10b981", "#f59e0b", "#f97316",
    ];
    const color = chosenColor || BRAND_COLORS[Math.floor(Math.random() * BRAND_COLORS.length)];
    const newTg = addTag({ name: trimmed, color });
    if (newTg) {
      s({ tagIds: [...(task.tagIds || []), newTg.id] });
      toast("Tag vytvořen a přiřazen", "success");
    }
  };
  const createProjectInSheet = () => {
    const trimmed = newProjectName.trim();
    if (!trimmed || !canEditContent) return;
    const created = addProject({ name: trimmed });
    if (!created?.id) return;
    s({ projectId: created.id });
    setNewProjectName("");
    setDetailModal("");
    toast("Projekt vytvořen a přiřazen", "success");
  };
  const getMemberInitials = (m) => {
    if (m?.displayName) {
      const parts = m.displayName.trim().split(/\s+/);
      if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
      return m.displayName.slice(0, 2).toUpperCase();
    }
    return (m?.email || m?.userId || "?").slice(0, 2).toUpperCase();
  };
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
  const descSummary = desc.trim() ? desc.trim().replace(/\s+/g, " ") : "Zatím prázdné";
  const phaseSummary = lastPhase ? `${formatDate(new Date(lastPhase.date).toISOString(), { day: "numeric", month: "numeric" })} · ${lastPhase.text}` : "Zatím prázdné";
  const reminderSummary = task.remindAt ? formatDate(new Date(task.remindAt).toISOString(), { weekday: "short", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) : "Vypnuto";
  const recurrenceSummary = task.recurrence ? (RECURRENCE_LABELS[task.recurrence] || task.recurrence) : "Žádné";
  const statusMeta = STATUSES[task.status] || STATUSES.todo;
  const priorityMeta = task.priority ? PRIORITIES[task.priority] : null;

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
            <SubtasksSection
              key={task.id}
              task={task}
              updateTask={updateTask}
              canEdit={canEditContent}
              menuResetKey={detailModal}
              onOpenAi={canEditContent && taskDetailPilot ? () => setDetailModal("ai") : undefined}
            />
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
        {taskDetailPilot ? (
          <>
            <div className="td-pattern" aria-hidden="true"><Silk /></div>
            <div className={`td-nav ${scrolled ? "moved" : ""}`}>
              <button
                type="button"
                className="td-nav-project"
                disabled={!canEditContent}
                onClick={() => setDetailModal("project")}
                title={projectObj?.name || "Bez projektu"}
              >
                {renderProjectIcon(projectObj, 18)}
                <span className="td-nav-project-text">
                  <small>PROJEKT</small>
                  <strong>
                    <span>{projectObj?.name || "Bez projektu"}</span>
                    {canEditContent && <ChevronDown size={13} aria-hidden="true" />}
                  </strong>
                </span>
              </button>
              <div className="td-nav-pill">
                <button
                  type="button"
                  className={`td-nav-btn ${task.starred ? "is-starred" : ""}`}
                  aria-pressed={!!task.starred}
                  aria-label={task.starred ? "Odebrat z TOP" : "Přidat do TOP"}
                  title={task.starred ? "Odebrat z TOP" : "Přidat do TOP"}
                  disabled={!canEditContent}
                  onClick={() => s({ starred: !task.starred })}
                >
                  <Star size={17} fill={task.starred ? "currentColor" : "none"} />
                </button>
                <button
                  type="button"
                  className="td-nav-btn"
                  aria-label="Možnosti"
                  title="Možnosti"
                  onClick={() => setDetailModal("options")}
                >
                  <MoreHorizontal size={18} />
                </button>
                <span className="td-nav-sep" aria-hidden="true" />
                <button
                  type="button"
                  className="td-nav-btn"
                  aria-label="Zavřít detail úkolu"
                  title="Zavřít"
                  onClick={closeDrawer}
                >
                  <X size={18} />
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="detail-top" style={isMobile ? { background: "var(--bg-2)", flexShrink: 0 } : undefined}>
            <div className="detail-top-l">{`Detail úkolu · #${taskNumber}`}</div>
            <div className="row">
              <button className="icon-btn" aria-label="Zavřít detail úkolu" onClick={closeDrawer}>
                <Icon name="x" size={14} color="var(--text-2)" strokeWidth={2} />
              </button>
            </div>
          </div>
        )}

        {/* ── Body ── */}
        <div
          className={`detail-body ${taskDetailPilot?"td-body":""}`}
          onScroll={taskDetailPilot ? (e) => setScrolled(e.currentTarget.scrollTop > 24) : undefined}
          style={isMobile ? {
            flex: 1,
            overflowY: "auto",
            paddingBottom: taskDetailPilot ? 108 : "calc(104px + env(safe-area-inset-bottom, 0px))",
            scrollPaddingBottom: taskDetailPilot ? 108 : "calc(104px + env(safe-area-inset-bottom, 0px))",
          } : undefined}
        >
          {taskDetailPilot ? (
            <>
              <div className={`td-title-field ${isDone ? "is-done" : ""}`}>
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

              {draftError && (
                <div className="td-draft-error" role="alert">
                  <strong>{draftError}</strong>
                  <div>
                    <Button variant="secondary" onClick={() => setDraftError("")}>Pokračovat v úpravách</Button>
                    <Button variant="danger" onClick={() => { draftFields.current = { title: null, description: null }; setTitle(task.title); setDesc(task.description || ""); setDraftError(""); }}>Zahodit změny</Button>
                  </div>
                </div>
              )}

              <div className="td-props">
                <button
                  type="button"
                  className="td-prop-btn"
                  data-status={task.status}
                  disabled={!canEditContent}
                  aria-label={`Stav · ${statusMeta.label}`}
                  onClick={() => setDetailModal("status")}
                >
                  <StatusGlyph status={task.status} size={17} />
                  <span>{statusMeta.label}</span>
                  <ChevronDown size={14} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="td-prop-btn"
                  data-priority={task.priority || "none"}
                  disabled={!canEditContent}
                  aria-label={`Priorita · ${priorityMeta ? priorityMeta.label : "Bez priority"}`}
                  onClick={() => setDetailModal("priority")}
                >
                  <PriorityGlyph priority={task.priority} size={15} />
                  <span>{priorityMeta ? priorityMeta.label : "Bez priority"}</span>
                  <ChevronDown size={14} aria-hidden="true" />
                </button>
              </div>

              <div className="td-deadline" data-urgency={urgency}>
                <button
                  type="button"
                  disabled={!canEditContent}
                  onClick={() => setDetailModal("due")}
                >
                  <CalendarClock size={18} aria-hidden="true" />
                  <span className="td-deadline-label">Termín závazku</span>
                  <strong>{dueLabel}</strong>
                  <ChevronRight size={16} className="td-chev" aria-hidden="true" />
                </button>
              </div>

              {subtasksSection}

              <WaitingBox
                task={task}
                onEdit={() => setDetailModal("waiting")}
                canEdit={canEditContent}
                onFollowup={() => setDetailModal("followup")}
                onAnalyzeEmail={() => setDetailModal("communication")}
              />

              <section className="td-sect">
                <h3 className="td-sect-title">Kontext</h3>
                <div className="td-card">
                  <div className="td-inline-group">
                    <button
                      type="button"
                      className="td-row td-row-desc"
                      aria-expanded={descExpanded}
                      onClick={() => setDescExpanded((v) => !v)}
                    >
                      <AlignLeft size={19} className="td-row-icon" aria-hidden="true" />
                      <span className="td-row-text">
                        <strong>Popis</strong>
                        {!descExpanded && <small>{descSummary}</small>}
                      </span>
                      {descExpanded
                        ? <ChevronDown size={16} className="td-chev" aria-hidden="true" />
                        : <ChevronRight size={16} className="td-chev" aria-hidden="true" />}
                    </button>
                    {descExpanded && (
                      <div className="td-inline-panel">
                        {desc.trim()
                          ? <div className="td-inline-desc">{renderMarkdown(desc)}</div>
                          : <p className="td-inline-muted">Zatím bez popisu</p>}
                        {canEditContent && (
                          <button
                            type="button"
                            className="td-inline-edit-link"
                            onClick={() => { setDescPreview(false); setDetailModal("description"); }}
                          >
                            <Pencil size={14} aria-hidden="true" />
                            Upravit popis
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  <button type="button" className="td-row" onClick={() => setDetailModal("notes")}>
                    <NotebookPen size={19} className="td-row-icon" aria-hidden="true" />
                    <span className="td-row-text">
                      <strong>Poznámky</strong>
                      <small>Související poznámky k úkolu</small>
                    </span>
                    <ChevronRight size={16} className="td-chev" aria-hidden="true" />
                  </button>
                  <button type="button" className="td-row" onClick={() => setDetailModal("attachments")}>
                    <Paperclip size={19} className="td-row-icon" aria-hidden="true" />
                    <span className="td-row-text">
                      <strong>Přílohy</strong>
                      <small>Soubory do 10 MB</small>
                    </span>
                    <ChevronRight size={16} className="td-chev" aria-hidden="true" />
                  </button>
                  <div className="td-inline-group">
                    <button
                      type="button"
                      className="td-row td-row-people"
                      aria-expanded={peopleExpanded}
                      onClick={() => setPeopleExpanded((v) => !v)}
                    >
                      <Users size={19} className="td-row-icon" aria-hidden="true" />
                      <span className="td-row-text">
                        <strong>Lidé</strong>
                        {!peopleExpanded && <small>{peopleSummary}</small>}
                      </span>
                      {assigneeName && (
                        <span className="td-avatar-badge" aria-hidden="true">
                          {getMemberInitials(assigneeName)}
                        </span>
                      )}
                      {peopleExpanded
                        ? <ChevronDown size={16} className="td-chev" aria-hidden="true" />
                        : <ChevronRight size={16} className="td-chev" aria-hidden="true" />}
                    </button>
                    {peopleExpanded && (
                      <div className="td-inline-panel">
                        {assigneeName && (
                          <div className="td-person-row">
                            <span className="td-person-avatar" aria-hidden="true">
                              {getMemberInitials(assigneeName)}
                            </span>
                            <span className="td-person-name">{assigneeName.displayName || assigneeName.email}</span>
                            <span className="td-person-badge">
                              <UserCheck size={12} aria-hidden="true" /> Řešitel
                            </span>
                            {canEditContent && (
                              <button
                                type="button"
                                className="td-person-more"
                                aria-label={`Možnosti osoby ${assigneeName.displayName || assigneeName.email}`}
                                onClick={() => {
                                  setSelectedPerson({
                                    type: "assignee",
                                    name: assigneeName.displayName || assigneeName.email,
                                    initials: getMemberInitials(assigneeName),
                                  });
                                  setDetailModal("person");
                                }}
                              >
                                <MoreHorizontal size={17} />
                              </button>
                            )}
                          </div>
                        )}
                        {(task.collaborators || []).map((collab) => {
                          const initials = collab.trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join("").toUpperCase() || "?";
                          return (
                            <div key={collab} className="td-person-row">
                              <span className="td-person-avatar" aria-hidden="true">{initials}</span>
                              <span className="td-person-name">{collab}</span>
                              {canEditContent && (
                                <button
                                  type="button"
                                  className="td-person-more"
                                  aria-label={`Možnosti osoby ${collab}`}
                                  onClick={() => {
                                    setSelectedPerson({ type: "collab", name: collab, initials });
                                    setDetailModal("person");
                                  }}
                                >
                                  <MoreHorizontal size={17} />
                                </button>
                              )}
                            </div>
                          );
                        })}
                        {!assigneeName && !(task.collaborators || []).length && (
                          <p className="td-inline-muted">Nikdo nepřiřazen</p>
                        )}
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 4 }}>
                          <button
                            type="button"
                            className="td-link-btn is-muted"
                            style={{ fontSize: 12.5 }}
                            onClick={() => setDetailModal("people")}
                          >
                            Čekání a follow-up
                          </button>
                          {canEditContent && (
                            <button
                              type="button"
                              className="td-inline-edit-link"
                              onClick={() => { setPersonQuery(""); setDetailModal("add-person"); }}
                            >
                              <Plus size={15} aria-hidden="true" />
                              Přidat spolupracovníka
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                  <button type="button" className="td-row" onClick={() => setDetailModal("phases")}>
                    <History size={19} className="td-row-icon" aria-hidden="true" />
                    <span className="td-row-text">
                      <strong>Průběh</strong>
                      <small>{phaseSummary}</small>
                    </span>
                    <ChevronRight size={16} className="td-chev" aria-hidden="true" />
                  </button>
                  <div className="td-inline-group">
                    <button
                      type="button"
                      className="td-row td-row-comm"
                      aria-expanded={commExpanded}
                      onClick={() => setCommExpanded((v) => !v)}
                    >
                      <MessagesSquare size={19} className="td-row-icon" aria-hidden="true" />
                      <span className="td-row-text">
                        <strong>Komunikace</strong>
                        {!commExpanded && <small>Čekání, e-mail a follow-up</small>}
                      </span>
                      {commExpanded
                        ? <ChevronDown size={16} className="td-chev" aria-hidden="true" />
                        : <ChevronRight size={16} className="td-chev" aria-hidden="true" />}
                    </button>
                    {commExpanded && (
                      <div className="td-inline-panel">
                        {canEditContent && (
                          <button type="button" className="td-inline-subrow" onClick={() => setDetailModal("waiting")}>
                            <Hourglass size={16} className="td-row-icon" aria-hidden="true" />
                            <span>Nastavit čekání</span>
                            <ChevronRight size={15} className="td-chev" aria-hidden="true" />
                          </button>
                        )}
                        <button type="button" className="td-inline-subrow" onClick={() => setDetailModal("followup")}>
                          <Sparkles size={16} className="td-row-icon" aria-hidden="true" />
                          <span>Připravit follow-up</span>
                          <ChevronRight size={15} className="td-chev" aria-hidden="true" />
                        </button>
                        <button type="button" className="td-inline-subrow" onClick={() => setDetailModal("communication")}>
                          <Mail size={16} className="td-row-icon" aria-hidden="true" />
                          <span>Analyzovat e-mail</span>
                          <ChevronRight size={15} className="td-chev" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </section>

              {canEditContent && (
                <button type="button" className="td-ai-row" onClick={() => setDetailModal("ai")}>
                  <Sparkles size={18} aria-hidden="true" />
                  <span>AI asistent</span>
                  <ChevronRight size={16} className="td-chev" aria-hidden="true" />
                </button>
              )}

              <section className="td-sect">
                <h3 className="td-sect-title">Organizace</h3>
                <div className="td-card td-org-card">
                  <button type="button" className="td-row td-row-inline" disabled={!canEditContent} onClick={() => setDetailModal("project")}>
                    {renderProjectIcon(projectObj, 18)}
                    <strong>Projekt</strong>
                    <span className="td-row-val">{projectObj?.name || "Bez projektu"}</span>
                    <ChevronRight size={16} className="td-chev" aria-hidden="true" />
                  </button>
                  <button type="button" className="td-row td-row-inline" onClick={() => setDetailModal("tags")}>
                    <Tag size={18} className="td-row-icon" aria-hidden="true" />
                    <strong>Štítky</strong>
                    <span className="td-row-val td-row-tags">
                      {selectedTags.length === 0 ? (
                        "Žádné"
                      ) : (
                        <>
                          <span
                            className="td-tag-dot"
                            style={{ background: selectedTags[0].color || "var(--zt-action)" }}
                            aria-hidden="true"
                          />
                          <span>
                            {selectedTags[0].name}
                            {selectedTags.length > 1 ? ` +${selectedTags.length - 1}` : ""}
                          </span>
                        </>
                      )}
                    </span>
                    <ChevronRight size={16} className="td-chev" aria-hidden="true" />
                  </button>
                  <button type="button" className="td-row td-row-inline" onClick={() => setDetailModal("reminder")}>
                    <Bell size={18} className="td-row-icon" aria-hidden="true" />
                    <strong>Připomínka</strong>
                    <span className="td-row-val">{reminderSummary}</span>
                    <ChevronRight size={16} className="td-chev" aria-hidden="true" />
                  </button>
                  <button type="button" className="td-row td-row-inline" onClick={() => setDetailModal("recurrence")}>
                    <Repeat size={18} className="td-row-icon" aria-hidden="true" />
                    <strong>Opakování</strong>
                    <span className="td-row-val">{recurrenceSummary}</span>
                    <ChevronRight size={16} className="td-chev" aria-hidden="true" />
                  </button>
                  <button type="button" className="td-row td-row-inline" disabled={!canEditContent} onClick={() => setDetailModal("estimate")}>
                    <Clock size={18} className="td-row-icon" aria-hidden="true" />
                    <strong>Odhad práce</strong>
                    <span className="td-row-val">{formatEstimate(task.estimateMinutes)}</span>
                    <ChevronRight size={16} className="td-chev" aria-hidden="true" />
                  </button>
                </div>
              </section>
            </>
          ) : (
            <>
              {/* Star + Project pill + Priority + Due (legacy top row) */}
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
                <PrioChip priority={task.priority} />
                {task.dueDate && (
                  <span className={`due ${task.dueDate < formatDateKey(startOfToday()) ? "overdue" : ""}`}>
                    {task.dueDate}
                  </span>
                )}
              </div>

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

              {organizationSection}{descriptionSection}{assistantSection}{subtasksSection}{peopleSection}{emailSection}{phasesSection}{reminderSection}{recurrenceSection}{attachmentsSection}{notesSection}
            </>
          )}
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
            <div className="td-bar">
              <span className="td-footbar-state" role="status">
                <Inbox size={15} aria-hidden="true" />
                {draftSaving ? "Ukládám…" : "Uloženo"}
              </span>
              <button type="button" className="td-bar-icon" aria-label="Komunikace" title="Komunikace" onClick={() => setDetailModal("communication")}>
                <MessagesSquare size={18} />
              </button>
              <button type="button" className="td-bar-icon" aria-label="Připomínka" title="Připomínka" onClick={() => setDetailModal("reminder")}>
                <Bell size={18} />
              </button>
              {canEditContent && (
                <button
                  type="button"
                  className={`td-bar-done ${isDone ? "is-done" : ""}`}
                  onClick={toggleDone}
                >
                  {isDone ? <><RotateCcw size={16} /> Vrátit</> : <><Check size={17} /> Dokončit</>}
                </button>
              )}
            </div>
          </div>
        )}

        {/* ── In-drawer modal sheets (zentero-ukoly preview) ── */}
        {taskDetailPilot && (
          <>
            <DetailSheet open={detailModal === "status"} title="Stav" onClose={() => setDetailModal("")}>
              <div className="td-choice-list">
                {Object.entries(STATUSES).map(([key, meta]) => (
                  <button
                    key={key}
                    type="button"
                    className={`td-choice-row ${task.status === key ? "is-active-outline" : ""}`}
                    data-status={key}
                    data-selected={task.status === key ? "true" : undefined}
                    onClick={() => { s({ status: key }); setDetailModal(""); }}
                  >
                    <StatusGlyph status={key} size={18} />
                    <span>{meta.label}</span>
                    {task.status === key && <Check size={16} className="td-choice-check" aria-hidden="true" />}
                  </button>
                ))}
              </div>
            </DetailSheet>

            <DetailSheet open={detailModal === "priority"} title="Priorita" onClose={() => setDetailModal("")}>
              <div className="td-choice-list">
                <button
                  type="button"
                  className={`td-choice-row ${!task.priority ? "is-active-outline" : ""}`}
                  data-priority="none"
                  data-selected={!task.priority ? "true" : undefined}
                  onClick={() => { s({ priority: null }); setDetailModal(""); }}
                >
                  <PriorityGlyph size={17} />
                  <span>Bez priority</span>
                  {!task.priority && <Check size={16} className="td-choice-check" aria-hidden="true" />}
                </button>
                {Object.entries(PRIORITIES).map(([key, meta]) => (
                  <button
                    key={key}
                    type="button"
                    className={`td-choice-row ${task.priority === key ? "is-active-outline" : ""}`}
                    data-priority={key}
                    data-selected={task.priority === key ? "true" : undefined}
                    onClick={() => { s({ priority: key }); setDetailModal(""); }}
                  >
                    <PriorityGlyph priority={key} size={17} />
                    <span>{meta.label}</span>
                    {task.priority === key && <Check size={16} className="td-choice-check" aria-hidden="true" />}
                  </button>
                ))}
              </div>
            </DetailSheet>

            <DetailSheet open={detailModal === "due"} title="Termín závazku" onClose={() => setDetailModal("")}>
              <div className="td-due-sheet">
                <div className="td-due-quick-row">
                  <button type="button" className="td-due-chip" onClick={() => { s({ dueDate: shiftDateKey(0) }); setDetailModal(""); }}>Dnes</button>
                  <button type="button" className="td-due-chip" onClick={() => { s({ dueDate: shiftDateKey(1) }); setDetailModal(""); }}>Zítra</button>
                  <button type="button" className="td-due-chip" onClick={() => { s({ dueDate: shiftDateKey(7) }); setDetailModal(""); }}>Za týden</button>
                </div>
                <span className="td-due-other-label">Jiný termín</span>
                <label className="td-date-picker-wrap">
                  <CalendarClock size={18} aria-hidden="true" />
                  <input
                    id="td-due-field"
                    aria-label="Termín"
                    type="date"
                    onClick={openNativeDatePicker}
                    value={task.dueDate || ""}
                    disabled={!canEditContent}
                    onChange={(e) => s({ dueDate: e.target.value || null })}
                  />
                </label>
                {task.dueDate && canEditContent && (
                  <button
                    type="button"
                    className="td-link-btn is-danger"
                    style={{ alignSelf: "flex-start" }}
                    onClick={() => { s({ dueDate: null }); setDetailModal(""); }}
                  >
                    Odebrat termín
                  </button>
                )}
              </div>
            </DetailSheet>

            <DetailSheet open={detailModal === "project"} title="Projekt" onClose={() => { setProjectQuery(""); setDetailModal(""); }}>
              <input
                type="search"
                className="td-tag-search"
                value={projectQuery}
                onChange={(e) => setProjectQuery(e.target.value)}
                placeholder="Hledat projekt…"
                aria-label="Hledat projekt"
                style={{ marginBottom: 10 }}
                data-no-autofocus
              />
              <div className="td-choice-list">
                {!projectQuery.trim() && (
                  <button
                    type="button"
                    className="td-choice-row"
                    data-selected={!task.projectId ? "true" : undefined}
                    disabled={!canEditContent}
                    onClick={() => { s({ projectId: null }); setProjectQuery(""); setDetailModal(""); }}
                  >
                    <Folder size={17} aria-hidden="true" />
                    <span>Bez projektu</span>
                    {!task.projectId && <Check size={16} className="td-choice-check" aria-hidden="true" />}
                  </button>
                )}
                {projects
                  .filter((p) => !p.deleted && p.status !== "deleted")
                  .filter((p) => !projectQuery.trim() || p.name.toLowerCase().includes(projectQuery.trim().toLowerCase()))
                  .map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="td-choice-row"
                    data-selected={task.projectId === p.id ? "true" : undefined}
                    disabled={!canEditContent}
                    onClick={() => { s({ projectId: p.id }); setProjectQuery(""); setDetailModal(""); }}
                  >
                    {renderProjectIcon(p, 18)}
                    <span>{p.name}</span>
                    {task.projectId === p.id && <Check size={16} className="td-choice-check" aria-hidden="true" />}
                  </button>
                ))}
              </div>
              {canEditContent && (
                <div className="td-inline-create">
                  <input
                    className="detail-input"
                    value={newProjectName}
                    onChange={(e) => setNewProjectName(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); createProjectInSheet(); } }}
                    placeholder="Nový projekt…"
                    data-no-autofocus
                  />
                  <button type="button" className="td-primary-pill" disabled={!newProjectName.trim()} onClick={createProjectInSheet}>
                    <Plus size={15} /> Vytvořit
                  </button>
                </div>
              )}
            </DetailSheet>

            <DetailSheet
              open={detailModal === "tags"}
              title="Štítky"
              subtitle={task?.title}
              className="td-sheet-scroll td-tags-sheet-modal"
              onClose={() => setDetailModal("")}
            >
              <TagsPickerSheet
                task={task}
                tags={tags}
                canEditContent={canEditContent}
                onToggleTag={toggleTagInSheet}
                onCreateTag={createTagInSheet}
                onDone={() => setDetailModal("")}
              />
            </DetailSheet>

            <DetailSheet open={detailModal === "description"} title="Upravit popis" className="td-sheet-tall" onClose={() => setDetailModal("")}>
              <div className="td-desc-sheet">
                <span className="td-sheet-label">Popis · Markdown</span>
                {descPreview ? (
                  <div className="td-desc-preview">
                    {desc.trim() ? renderMarkdown(desc) : <p className="td-inline-muted">Zatím bez popisu</p>}
                  </div>
                ) : (
                  <textarea
                    className="td-desc-textarea"
                    value={desc}
                    readOnly={!canEditContent}
                    onChange={(e) => { setDesc(e.target.value); draftFields.current.description = e.target.value; }}
                    placeholder="Poznámky, kontext, odkazy… (podporuje Markdown)"
                  />
                )}
                <div className="td-sheet-split-foot">
                  <button
                    type="button"
                    className="td-link-btn"
                    onClick={() => setDescPreview((v) => !v)}
                  >
                    {descPreview ? "Upravit" : "Náhled"}
                  </button>
                  {canEditContent && (
                    <button
                      type="button"
                      className="td-primary-pill"
                      onClick={async () => {
                        if (await commitDraft()) {
                          setDescPreview(true);
                          setDetailModal("");
                        }
                      }}
                    >
                      Uložit
                    </button>
                  )}
                </div>
              </div>
            </DetailSheet>

            <DetailSheet open={detailModal === "notes"} title="Poznámky" onClose={() => setDetailModal("")}>
              {notesSection}
            </DetailSheet>

            <DetailSheet open={detailModal === "attachments"} title="Přílohy" onClose={() => setDetailModal("")}>
              {attachmentsSection}
            </DetailSheet>

            <DetailSheet open={detailModal === "person" && !!selectedPerson} title="Osoba" onClose={() => { setSelectedPerson(null); setDetailModal(""); }}>
              {selectedPerson && (
                <div className="td-choice-list">
                  <div className="td-person-sheet-head">
                    <span className="td-person-avatar" aria-hidden="true">{selectedPerson.initials}</span>
                    <span>{selectedPerson.name}</span>
                  </div>
                  {selectedPerson.type === "assignee" ? (
                    <button
                      type="button"
                      className="td-choice-row"
                      onClick={() => { setSelectedPerson(null); setDetailModal("people"); }}
                    >
                      <UserCheck size={17} className="td-choice-row-icon" aria-hidden="true" />
                      <span>Změnit řešitele</span>
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="td-choice-row is-danger"
                    onClick={() => {
                      if (selectedPerson.type === "assignee") {
                        s({ assigneeUserId: null });
                      } else {
                        removeCollaborator(selectedPerson.name);
                      }
                      setSelectedPerson(null);
                      setDetailModal("");
                    }}
                  >
                    <span>Odebrat z úkolu</span>
                  </button>
                </div>
              )}
            </DetailSheet>

            <DetailSheet open={detailModal === "add-person"} title="Přidat osobu" onClose={() => { setPersonQuery(""); setDetailModal(""); }}>
              <div className="td-tags-sheet">
                <input
                  type="search"
                  className="td-tag-search"
                  value={personQuery}
                  onChange={(e) => setPersonQuery(e.target.value)}
                  onKeyDown={(e) => {
                    const name = personQuery.trim();
                    if (e.key === "Enter" && name && canEditContent) {
                      e.preventDefault();
                      const existing = Array.isArray(task.collaborators) ? task.collaborators : [];
                      if (!existing.some((c) => c.trim().toLowerCase() === name.toLowerCase())) {
                        s({ collaborators: [...existing, name] });
                      }
                      setPersonQuery("");
                      setDetailModal("");
                    }
                  }}
                  placeholder="Vybrat nebo zadat jméno..."
                  aria-label="Vybrat nebo zadat jméno"
                  data-no-autofocus
                />
                <div className="td-choice-list">
                  {personQuery.trim() && !waitPeople.some((n) => n.toLowerCase() === personQuery.trim().toLowerCase()) && (
                    <button
                      type="button"
                      className="td-choice-row"
                      style={{ color: "var(--zt-action)" }}
                      onClick={() => {
                        const name = personQuery.trim();
                        const existing = Array.isArray(task.collaborators) ? task.collaborators : [];
                        if (!existing.some((c) => c.trim().toLowerCase() === name.toLowerCase())) {
                          s({ collaborators: [...existing, name] });
                        }
                        setPersonQuery("");
                        setDetailModal("");
                      }}
                    >
                      <Plus size={16} aria-hidden="true" />
                      <span>Přidat „{personQuery.trim()}“</span>
                    </button>
                  )}
                  {waitPeople
                    .filter((name) => !personQuery.trim() || name.toLowerCase().includes(personQuery.trim().toLowerCase()))
                    .map((name) => (
                      <button
                        key={name}
                        type="button"
                        className="td-choice-row"
                        onClick={() => {
                          const existing = Array.isArray(task.collaborators) ? task.collaborators : [];
                          if (!existing.some((c) => c.trim().toLowerCase() === name.toLowerCase())) {
                            s({ collaborators: [...existing, name] });
                          }
                          setPersonQuery("");
                          setDetailModal("");
                        }}
                      >
                        <span>{name}</span>
                      </button>
                    ))}
                </div>
              </div>
            </DetailSheet>

            <DetailSheet open={detailModal === "people"} title="Lidé" onClose={() => setDetailModal("")}>
              <div className="td-sheet-stack">
                <div className="td-sheet-field">
                  <span className="detail-k">Řešitel</span>
                  <AssigneeSelector
                    currentAssigneeId={task.assigneeUserId}
                    disabled={!canEditContent}
                    onChange={(userId) => s({ assigneeUserId: userId })}
                  />
                </div>
                {peopleSection}
              </div>
            </DetailSheet>

            <DetailSheet open={detailModal === "phases"} title="Průběh" onClose={() => setDetailModal("")}>
              {phasesSection}
            </DetailSheet>

            <DetailSheet open={detailModal === "communication"} title="Komunikace" onClose={() => setDetailModal("")}>
              {emailSection}
            </DetailSheet>

            <DetailSheet open={detailModal === "reminder"} title="Připomínka" onClose={() => setDetailModal("")}>
              <div className="td-reminder-sheet">
                <p className="td-sheet-helper">Nastavte e-mailovou připomínku. Termín úkolu zůstane stejný.</p>
                <label className="td-sheet-field">
                  <span className="td-sheet-label">Datum a čas</span>
                  <input
                    type="datetime-local"
                    className="detail-input"
                    value={remindAtDraft}
                    disabled={!canEditContent}
                    onChange={(e) => setRemindAtDraft(e.target.value)}
                  />
                </label>
                <div className="td-sheet-split-foot">
                  {task.remindAt && canEditContent ? (
                    <button
                      type="button"
                      className="td-link-btn is-danger"
                      onClick={() => {
                        setRemindAtDraft("");
                        s({ remindAt: null });
                        setDetailModal("");
                      }}
                    >
                      Zrušit připomínku
                    </button>
                  ) : <span />}
                  {canEditContent && (
                    <button
                      type="button"
                      className="td-primary-pill"
                      onClick={() => {
                        s({ remindAt: remindAtDraft ? new Date(remindAtDraft).toISOString() : null });
                        setDetailModal("");
                      }}
                    >
                      Uložit
                    </button>
                  )}
                </div>
              </div>
            </DetailSheet>

            <DetailSheet open={detailModal === "recurrence"} title="Opakování" onClose={() => setDetailModal("")}>
              <div className="td-choice-list">
                <button
                  type="button"
                  className={`td-choice-row ${!task.recurrence ? "is-active-outline" : ""}`}
                  data-selected={!task.recurrence ? "true" : undefined}
                  disabled={!canEditContent}
                  onClick={() => { s({ recurrence: null }); setDetailModal(""); }}
                >
                  <span>Žádné</span>
                  {!task.recurrence && <Check size={16} className="td-choice-check" aria-hidden="true" />}
                </button>
                {RECURRENCE_OPTIONS.map((key) => (
                  <button
                    key={key}
                    type="button"
                    className={`td-choice-row ${task.recurrence === key ? "is-active-outline" : ""}`}
                    data-selected={task.recurrence === key ? "true" : undefined}
                    disabled={!canEditContent}
                    onClick={() => { s({ recurrence: key }); setDetailModal(""); }}
                  >
                    <span>{RECURRENCE_LABELS[key] || key}</span>
                    {task.recurrence === key && <Check size={16} className="td-choice-check" aria-hidden="true" />}
                  </button>
                ))}
              </div>
            </DetailSheet>

            <DetailSheet open={detailModal === "ai"} title="AI asistent" onClose={() => setDetailModal("")}>
              <div className="td-sheet-stack">
                {assistantSection}
                <div className="td-ai-comm-links">
                  <h4 className="td-sheet-subhead">Komunikace</h4>
                  <button type="button" className="td-row" onClick={() => setDetailModal("communication")}>
                    <MessagesSquare size={18} className="td-row-icon" aria-hidden="true" />
                    <span className="td-row-text">
                      <strong>Analyzovat e-mail</strong>
                      <small>Vyčíst úkol a další kroky z e-mailu</small>
                    </span>
                    <ChevronRight size={16} className="td-chev" aria-hidden="true" />
                  </button>
                  <button type="button" className="td-row" onClick={() => setDetailModal("followup")}>
                    <Sparkles size={18} className="td-row-icon" aria-hidden="true" />
                    <span className="td-row-text">
                      <strong>Připravit follow-up</strong>
                      <small>Vygenerovat zdvořilé připomenutí</small>
                    </span>
                    <ChevronRight size={16} className="td-chev" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </DetailSheet>

            <DetailSheet open={detailModal === "options"} title="Možnosti" onClose={() => setDetailModal("")}>
              <div className="td-options-sheet">
                <div className="td-choice-list">
                  {canEditContent && (
                    <>
                      <button type="button" className="td-choice-row" onClick={() => setDetailModal("ai")}>
                        <Sparkles size={17} className="td-choice-row-icon" aria-hidden="true" />
                        <span>AI asistent</span>
                      </button>
                      <button
                        type="button"
                        className="td-choice-row"
                        onClick={() => {
                          setDetailModal("");
                          setTimeout(() => {
                            dialogRef.current?.querySelector(".td-title-field textarea")?.focus();
                          }, 30);
                        }}
                      >
                        <Pencil size={17} className="td-choice-row-icon" aria-hidden="true" />
                        <span>Název úkolu</span>
                      </button>
                      <button type="button" className="td-choice-row" onClick={() => setDetailModal("waiting")}>
                        <Hourglass size={17} className="td-choice-row-icon" aria-hidden="true" />
                        <span>Čekání</span>
                      </button>
                    </>
                  )}
                  <button type="button" className="td-choice-row" onClick={() => setDetailModal("communication")}>
                    <Mail size={17} className="td-choice-row-icon" aria-hidden="true" />
                    <span>Analýza e-mailu</span>
                  </button>
                  {canEditContent && (
                    <>
                      <button type="button" className="td-choice-row" onClick={() => setDetailModal("recurrence")}>
                        <Repeat size={17} className="td-choice-row-icon" aria-hidden="true" />
                        <span>Opakování</span>
                      </button>
                      <button type="button" className="td-choice-row" onClick={() => { setDetailModal(""); duplicateTask(); }}>
                        <Copy size={17} className="td-choice-row-icon" aria-hidden="true" />
                        <span>Duplikovat</span>
                      </button>
                      <button type="button" className="td-choice-row is-danger" onClick={() => { setDetailModal(""); removeTask(); }}>
                        <Trash2 size={17} aria-hidden="true" />
                        <span>Smazat úkol</span>
                      </button>
                    </>
                  )}
                </div>
                <div className="td-options-meta">
                  <div className="td-options-code">Úkol #{taskNumber}</div>
                  <div><span>Vytvořeno</span><strong>{formatDateTime(task.createdAt)}</strong></div>
                  <div><span>Upraveno</span><strong>{formatDateTime(task.updatedAt)}</strong></div>
                  {task.completedAt && <div><span>Dokončeno</span><strong>{formatDateTime(task.completedAt)}</strong></div>}
                </div>
              </div>
            </DetailSheet>
            <DetailSheet open={detailModal === "waiting" && canEditContent} title="Čekání" onClose={() => setDetailModal("")}>
              <WaitingSheetBody
                task={task}
                people={waitPeople}
                onSave={saveDetailField}
                onClose={() => setDetailModal("")}
              />
            </DetailSheet>

            <DetailSheet open={detailModal === "followup"} title="Follow-up" onClose={() => setDetailModal("")}>
              <FollowupSheetBody
                canEditContent={canEditContent}
                followupTone={followupTone}
                setFollowupTone={setFollowupTone}
                followupLoading={followupLoading}
                followupDraft={followupDraft}
                recordingFollowup={recordingFollowup}
                onGenerateFollowup={handleGenerateFollowup}
                onCopyFollowup={handleCopyFollowup}
                onRecordFollowupSent={handleRecordFollowupSent}
              />
            </DetailSheet>
          </>
        )}

        {taskDetailPilot && detailModal==="estimate" && canEditContent && <EstimateDialog task={task} onClose={()=>setDetailModal("")} onSave={saveDetailField}/>}
      </div>
    </div>
  );
}
