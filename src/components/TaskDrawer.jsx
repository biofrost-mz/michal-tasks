import { WorkFocus, FocusLink } from "../work/Focus.jsx";
import { change } from "../work/change.js";
import { sameWait } from "../work/work.js";
import {RelatedWork} from "../insights/RelatedWork.jsx";
import {rememberCorrection} from "../insights/learning.js";
import ContextPanel from "../insights/ContextPanel.jsx";
import {Commitments,Handoff,useFinishCheck} from "../work/Flow.jsx";
import { Dependencies,useGraph } from "../insights/Dependencies.jsx";
import { useTagMarks } from "../pages/tags/useTagMarks.js";
import { Glyph } from "../pages/tags/Elements.jsx";
import { useTagAssignment } from "../hooks/useTagAssignment.js";
import React, { useState, useEffect, useRef } from 'react';
import {
  AlignLeft,
  Bell,
  BookUser,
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
  UserMinus,
  Users,
  X,
} from 'lucide-react'
import { DesignRoot } from '../design/DesignRoot.jsx'
import { Button } from './ui/index.js'
import { Silk } from '../pages/TeamArt.jsx'
import {
  PriorityGlyph,
  StatusGlyph,
  WaitingBox,
  EstimateDialog,
} from './tasks/TaskDetailControls.jsx'
import { ProjectIcon, colors as projectColors } from '../pages/projects/ProjectArt.jsx'
import { theme as projectTheme } from '../pages/projects/projectTheme.js'
import { STATUSES, PRIORITIES } from '../constants.js'
import { readWaitingContext } from '../utils/taskDetailFields.js'
import './tasks/detail.css'
import { allowed, useSpaceSettings } from '../context/workspacePreferences.js';
import { Communication } from '../communication/Communication.jsx'
import { useApp } from '../context/AppContext.jsx'
import { useToast } from './Toast.jsx'
import { useConfirm } from './Confirm.jsx'
import AttachmentsMiniList from './AttachmentsMiniList.jsx'
import NotesMiniList from './NotesMiniList.jsx'
import AITaskAssist from './AITaskAssist.jsx'
import AssigneeSelector from './task-drawer/AssigneeSelector.jsx'
import { ActionList, ChoiceList } from '../design/Choices.jsx'
import { DueChoice, ProjectChoice, ReminderChoice, priorityOptions, recurrenceOptions, statusOptions } from './pickers/pickers.jsx'
import { SegmentedControl } from '../design/Controls.jsx'
import { TaskHistory } from "./tasks/TaskHistory.jsx";
import { StatusSwitch, TaskTiles } from './tasks/TaskOverview.jsx'
import { PlanPicker } from '../pages/tasks/PlanPicker.jsx'
import { usePlanner } from '../pages/plan/usePlanner.js'
import { getRelatedNotes } from '../services/noteRelationsService.js'
import DetailSheet from './task-drawer/DetailSheet.jsx'
import FollowupSheetBody from './task-drawer/FollowupSheetBody.jsx'
import TagsPickerSheet from './task-drawer/TagsPickerSheet.jsx'
import WaitingSheetBody from './task-drawer/WaitingSheetBody.jsx'
import SubtasksSection from './task-drawer/SubtasksSection.jsx'
import TaskPeopleFollowupSection from './task-drawer/TaskPeopleFollowupSection.jsx'
import { DirectoryBrowser, LinkedContacts } from "../pages/tags/Directory.jsx";
import TaskEmailSection from './task-drawer/TaskEmailSection.jsx'
import TaskPhasesSection from './task-drawer/TaskPhasesSection.jsx'
import { formatDate, formatDateTime, formatDateKey } from '../locale.js'
import { RECURRENCE_LABELS } from '../services/recurrenceService.js'
import { triggerConfettiBurst, startOfToday, uuid4 } from '../utils.js';
import { invokeAiFunction } from '../services/aiService.js'
import { parseAiJsonResult, aiToast } from '../utils/aiErrors.js'
import {
  copyFollowupMessage,
  recordConfirmedFollowupSent,
  requestFollowupDraft,
} from '../services/followupService.js'
import { renderMarkdown } from '../utils/markdownToJsx.jsx'

/* ─────────────────────────────────────────────
   TaskDrawer — Atlas .overlay + .detail design
───────────────────────────────────────────── */
export default function TaskDrawer() {
  const {uiSettings,taskDetail,activeWorkspaceId}=useApp();
  const content=<TaskDrawerContent key={`${activeWorkspaceId}:${taskDetail}`}/>;
  return <DesignRoot className="td-design" settings={uiSettings}>{content}</DesignRoot>;
}

function TaskDrawerContent() {
  const app = useApp();
  const tagMarks = useTagMarks();
  const { tasks, projects, tags, addTag, updateTask, deleteTask, addTask, addProject, taskDetail, taskDetailSection, setTaskDetail, isMobile, canEditContent, userId, activeWorkspaceId, workspaceMembers } = app;
  const {value:space} = useSpaceSettings(userId,activeWorkspaceId);
  const toast = useToast();
  const graph=useGraph(app);
  const checkFinish=useFinishCheck(app,graph);
  const confirm = useConfirm();
  const prepareTagAssignment = useTagAssignment(userId,activeWorkspaceId,tags,workspaceMembers);

  const planner = usePlanner(app);

  // ── All hooks must be declared before any early return ──
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [descPreview, setDescPreview] = useState(true);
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
  const [sheet,setSheet]=useState(() => {
    const name = ["tags", "due", "estimate", "project", "followup", "waiting", "communication"].includes(taskDetailSection)
      && (taskDetailSection === "tags" || canEditContent) ? taskDetailSection : "";
    return { name, from: "" };
  });
  const detailModal=sheet.name;
  const setDetailModal=(name) => setSheet({ name, from: "" });
  // Z Možností se jde do dalšího okna a šipkou zpátky.
  const openFromSheet=(name) => setSheet((s) => ({ name, from: s.name }));
  const sheetBack=sheet.from ? () => setDetailModal(sheet.from) : undefined;
  const [scrolled,setScrolled]=useState(false);
  const [tab,setTab]=useState(["focus","split"].includes(taskDetailSection) ? "focus" : taskDetailSection === "notes" ? "notes" : "task");
  const [commExpanded,setCommExpanded]=useState(false);
  const [peopleExpanded,setPeopleExpanded]=useState(false);
  const [selectedPerson,setSelectedPerson]=useState(null);
  const [personQuery,setPersonQuery]=useState("");
  const [newProjectName,setNewProjectName]=useState("");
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
    setCommExpanded(false);
    setPeopleExpanded(false);
    setSelectedPerson(null);
    setPersonQuery("");
  }, [task?.id]);

  useEffect(() => {
    setFollowupTone(space.ai.tone);
  }, [task?.id, space.ai.tone]);

  useEffect(() => {
    if (!task) return;
    if (draftFields.current.title===null) setTitle(task.title);
    if (draftFields.current.description===null) setDesc(task.description || "");
    setWaitingForDraft(task.waitingFor || "");
  }, [task]);

  const commitDraft = async () => {
    if (!canEditContent || !task) return true;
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
  const flowApp={...app,setTaskDetail:async (id,section)=>{
    if(!await commitDraft()||!mountedRef.current||activeTaskIdRef.current!==task?.id||Object.values(draftFields.current).some(v=>v!==null))return;
    setTaskDetail(id,section);
  }};
  const closeDrawer = async () => {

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
      if (taskDetailSection === "subtasks" || taskDetailSection === "next-step") {
        const subtasks = dialog?.querySelector(".td-subtasks");
        subtasks?.scrollIntoView({ block: "start" });
        subtasks?.querySelector(taskDetailSection === "next-step" ? ".td-sub-add-form input" : "button")?.focus({ preventScroll: true });
        return;
      }
      // Hledání otevřené hned po detailu si kurzor nechá.
      if (document.querySelector(".zs-palette")) return;
      (visible()[0] || dialog)?.focus?.();
    }, 30);
    const onKey = (e) => {
      if (detailModalRef.current || e.target.closest?.(".zt-dialog,.zt-options,.td-sheet")) return;
      // Hledání se otevírá nad detailem: klávesy patří jemu a Esc zavře nejdřív je.
      if (document.querySelector(".zs-palette")) return;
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
    const saved=updateTask(task.id,u);
    if(space.suggestions!==false && u && (Object.hasOwn(u,"projectId")||u.tagIds))
      Promise.resolve(saved).then(result=>rememberCorrection(userId,activeWorkspaceId,task,u,result)).catch(()=>{});
    return saved;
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
        toast(aiToast(error, data));
        return;
      }
      const parsed = parseAiJsonResult(data?.result);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        toast(aiToast("json"));
        return;
      }
      setEmailResult(parsed);
    } catch (err) {
      if(mountedRef.current && session===detailSessionRef.current)toast(aiToast(err));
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
    toast("Úkol doplněn z e-mailu", "success");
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
  const selectedTags = (task.tagIds || []).map(id => tagMarks[id] || tags.find(tag => tag.id === id)).filter(Boolean);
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
    if(space.suggestions!==false)rememberCorrection(userId,activeWorkspaceId,task,{tagIds:[...currentIds,id]},result);
    if (!result?.ok) toast("Štítek se nepodařilo změnit", "error");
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
      toast("Štítek vytvořen a přidán", "success");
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
    }, { recover: true });
    if (copy?.id) setTaskDetail(copy.id);
  };
  const removeTask = async () => {
    if (await confirm("Přesunout úkol do koše?", { confirmLabel: "Do koše" })) {
      setTaskDetail(null);
      deleteTask(task.id);
    }
  };
  const isDone = task.status === "done";
  const attached = getRelatedNotes(app.notes, { taskId: task.id, workspaceId: activeWorkspaceId }).length
    + (app.attachments || []).filter((a) => a.taskId === task.id).length;
  const toggleDone = async (e) => {
    if(!isDone && !await checkFinish(task)) return;
    if (!isDone) triggerConfettiBurst(e);
    if(!isDone&&!task.recurrence) return change(app,task,t=>t.status===task.status?{status:"done"}:{},toast,"Úkol dokončen");
    s({ status: isDone ? "todo" : "done" });
  };
  const assigneeName = (workspaceMembers || []).find((m) => m.userId === task.assigneeUserId);
  const peopleNames = [assigneeName ? (assigneeName.displayName || assigneeName.email) : null, ...(task.collaborators || [])].filter(Boolean);
  const peopleSummary = peopleNames.length ? (assigneeName ? `Řeší ${peopleNames[0]}${peopleNames.length > 1 ? ` + ${peopleNames.length - 1}` : ""}` : peopleNames.join(", ")) : "Zatím bez řešitele a spolupracovníků";
  const lastPhase = (task.phases || []).at(-1);
  const phaseSummary = lastPhase ? `${formatDate(new Date(lastPhase.date).toISOString(), { day: "numeric", month: "numeric" })} · ${lastPhase.text}` : "Zatím prázdné";
  const reminderSummary = task.remindAt ? formatDate(new Date(task.remindAt).toISOString(), { weekday: "short", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) : "Vypnuto";
  const recurrenceSummary = task.recurrence ? (RECURRENCE_LABELS[task.recurrence] || task.recurrence) : "Žádné";

  const assistantSection = <>
{canEditContent&&<div className="detail-sect td-ai"><AITaskAssist task={task} onTitleChange={setTitle} flat={true} /></div>}
  </>;
  const subtasksSection = <>
<div className="detail-sect td-subtasks">
            <SubtasksSection
              key={task.id}
              task={task}
              updateTask={updateTask}
              canEdit={canEditContent}
              startAdding={taskDetailSection === "next-step" && canEditContent}
              menuResetKey={detailModal}
              onOpenAi={canEditContent ? () => setDetailModal("ai") : undefined}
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

  const attachmentsSection = <>
<div className="detail-sect td-attachments">
            <h3 className="td-sect-title">Přílohy</h3>
            <AttachmentsMiniList taskId={task.id} />
          </div>
  </>;
  const notesSection = <>
<div className="detail-sect td-notes">
            <h3 className="td-sect-title">Poznámky</h3>
            <NotesMiniList taskId={task.id} />
          </div>
  </>;

  return (
    <div
      className={`overlay ${"td-overlay"}`}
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
        className={`detail ${"td-detail"}`}
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Detail úkolu: ${task.title || "bez názvu"}`}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        style={isMobile ? {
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

        {/* ── Header ── */}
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

        {/* ── Body ── */}
        <div
          className={`detail-body ${"td-body"}`}
          onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 24)}
          style={isMobile ? {
            flex: 1,
            overflowY: "auto",
            paddingBottom: 108,
            scrollPaddingBottom: 108,
          } : undefined}
        >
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

              {tab === "focus" ? (
                <WorkFocus shared={graph} split={taskDetailSection==="split"} task={task} app={flowApp} canSuggest={space.suggestions!==false} back={()=>setTab("task")} open={setDetailModal}>
                  {{steps:subtasksSection,files:<>{notesSection}{attachmentsSection}</>,people:<><LinkedContacts app={app} task={task}/>{peopleSection}</>,history:phasesSection}}
                </WorkFocus>
              ) : <div className="td-tabs">
                <SegmentedControl label="Části úkolu" value={tab} onChange={setTab} options={[
                  { value: "task", label: "Úkol" },
                  { value: "notes", label: "Poznámky" + (attached ? " · " + attached : "") },
                  { value: "more", label: "Více" },
                ]} />
              </div>}

              {tab === "task" && <>
              <StatusSwitch status={task.status} disabled={!canEditContent}
                onChange={(status, e) => (status === "done" ? toggleDone(e) : status === "waiting" ? setDetailModal("waiting") : s({ status }))} />
              <TaskTiles task={task} entry={planner.plan.dates[task.id]} today={formatDateKey(new Date())} disabled={!canEditContent}
                onPick={(key) => setDetailModal(key === "date" ? "due" : key)} />

              <Handoff app={flowApp} task={task} graph={graph}/>
              <FocusLink onClick={() => setTab("focus")}/>
      <ContextPanel kind="task" id={task.id}/>
              <Dependencies graph={graph} key={"edges"+task.id} app={app} task={task}/>
              {space.suggestions!==false&&<RelatedWork key={"related:"+task.id} onSave={saveDetailField} onHistory={()=>setDetailModal("history")} onContact={contactId=>setSheet({name:"directory",from:"",contactId})} app={app} task={task} open={async row=>{
                const session=detailSessionRef.current;
                if(!await commitDraft()||!mountedRef.current||session!==detailSessionRef.current||activeTaskIdRef.current!==task.id||Object.values(draftFields.current).some(v=>v!==null))return;
                if(row.type==="task")setTaskDetail(row.id);
                else {setTaskDetail(null);app.openNote(row.id);}
              }}/>}
              <LinkedContacts key={task.id} app={app} task={task} />

              <WaitingBox
                task={task}
                onEdit={() => setDetailModal("waiting")}
                canEdit={canEditContent}
                onFollowup={() => setDetailModal("followup")}
                onAnalyzeEmail={() => setDetailModal("communication")}
              />

              <section className="td-sect">
                <h3 className="td-sect-title">Popis</h3>
                <button type="button" className="td-desc" disabled={!canEditContent && !desc.trim()} aria-label="Upravit popis"
                  onClick={() => { setDescPreview(!canEditContent); setDetailModal("description"); }}>
                  {desc.trim() ? <span className="td-inline-desc">{renderMarkdown(desc)}</span> : <span className="td-inline-muted">{canEditContent ? "Přidat popis" : "Bez popisu"}</span>}
                </button>
              </section>
              {subtasksSection}
              </>}

              {tab === "notes" && <>{notesSection}{attachmentsSection}</>}

              {tab === "more" && <>
              <section className="td-sect">
                <div className="td-card">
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
                    <LinkedContacts key={task.id} app={app} task={task} />
                    {peopleExpanded && (
                      <div className="td-inline-panel td-people-panel">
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
                          <p className="td-inline-muted">Zatím bez řešitele a spolupracovníků</p>
                        )}
                        <div className="td-people-actions">
                          <button type="button" onClick={()=>setDetailModal("directory")}><BookUser size={17} />Otevřít adresář</button>
                          <button
                            type="button"
                            onClick={() => setDetailModal("people")}
                          >
                            <Clock size={17} />Čekání a follow-up
                          </button>
                          {canEditContent && (
                            <button
                              type="button"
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
                          <span style={{ color: selectedTags[0].color || "var(--zt-action)" }}>
                            {selectedTags[0].icon ? <Glyph name={selectedTags[0].icon} size={16} /> : <i className="td-tag-dot" style={{ background:"currentColor" }}/> }
                          </span>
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
                  {canEditContent && (
                    <button type="button" className="td-row td-row-inline is-danger" onClick={removeTask}>
                      <Trash2 size={18} className="td-row-icon" aria-hidden="true" />
                      <strong>Přesunout do koše</strong>
                    </button>
                  )}
                </div>
              </section>
              </>}
            </>
          {/* ── Footer metadata ── */}

          {/* ── Danger zone ── */}

        </div>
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

        {/* ── In-drawer modal sheets (zentero-ukoly preview) ── */}
        <>
            {detailModal==="directory" && <DirectoryBrowser app={app} task={task} initialId={sheet.contactId} close={()=>setDetailModal("")}/>}
            <DetailSheet open={detailModal === "status"} title="Stav" onClose={() => setDetailModal("")}>
              <ChoiceList label="Stav" options={statusOptions} value={task.status} disabled={!canEditContent}
                onChange={(status) => { if(status==="done"){setDetailModal("");if(!isDone)return toggleDone();return} if(status==="waiting")return setDetailModal("waiting"); s({ status }); setDetailModal(""); }} />
            </DetailSheet>

            <DetailSheet open={detailModal === "priority"} title="Priorita" onClose={() => setDetailModal("")}>
              <ChoiceList label="Priorita" options={priorityOptions} value={task.priority || ""} disabled={!canEditContent}
                onChange={(priority) => { s({ priority: priority || null }); setDetailModal(""); }} />
            </DetailSheet>

            <DetailSheet open={detailModal === "due"} title="Termín" onClose={() => setDetailModal("")}>
              <DueChoice value={task.dueDate} disabled={!canEditContent} onChange={(dueDate) => { s({ dueDate: dueDate || null }); setDetailModal(""); }} />
            </DetailSheet>

            <DetailSheet open={detailModal === "project"} title="Projekt" onClose={() => setDetailModal("")}>
              <ProjectChoice projects={projects.filter((p) => !p.deleted && p.status !== "deleted")} value={task.projectId || ""} disabled={!canEditContent}
                onChange={(projectId) => { s({ projectId: projectId || null }); setDetailModal(""); }} />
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

            <DetailSheet open={detailModal === "description"} title="Upravit popis" className="td-sheet-tall" onClose={() => setDetailModal("")} footer={<>
              <Button variant="secondary" onClick={() => setDescPreview((v) => !v)}>{descPreview ? "Upravit" : "Náhled"}</Button>
              {canEditContent && <Button onClick={async () => {
                if (await commitDraft()) { setDescPreview(true); setDetailModal(""); }
              }}>Uložit</Button>}
            </>}>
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
              </div>
            </DetailSheet>

            <DetailSheet open={detailModal === "person" && !!selectedPerson} title="Osoba" onClose={() => { setSelectedPerson(null); setDetailModal(""); }}>
              {selectedPerson && (
                <div className="td-choice-list">
                  <div className="td-person-sheet-head">
                    <span className="td-person-avatar" aria-hidden="true">{selectedPerson.initials}</span>
                    <span>{selectedPerson.name}</span>
                  </div>
                  <ActionList actions={[
                    selectedPerson.type === "assignee" && { label: "Změnit řešitele", icon: UserCheck, more: true, onClick: () => { setSelectedPerson(null); setDetailModal("people"); } },
                    { label: "Odebrat z úkolu", icon: UserMinus, danger: true, onClick: () => {
                      if (selectedPerson.type === "assignee") s({ assigneeUserId: null });
                      else removeCollaborator(selectedPerson.name);
                      setSelectedPerson(null);
                      setDetailModal("");
                    } },
                  ]} />
                </div>
              )}
            </DetailSheet>

            <DetailSheet open={detailModal === "add-person"} title="Přidat osobu" onClose={() => { setPersonQuery(""); setDetailModal(""); }}>
              <div className="td-person-picker">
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
                        <span className="td-person-avatar" aria-hidden="true">{getMemberInitials({displayName:name})}</span><span>{name}</span>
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

            <DetailSheet open={detailModal === "communication"} title="Komunikace" onBack={sheetBack} onClose={() => setDetailModal("")}>
              <Commitments app={app} task={task}/>
              <Communication app={app} taskId={task.id} onResume={()=>{setDetailModal("");setTab("focus")}} />
              {emailSection}
            </DetailSheet>

            <DetailSheet open={detailModal === "reminder"} title="Připomínka" onClose={() => setDetailModal("")}>
              <p>Připomínka přijde e-mailem. Termín úkolu zůstane stejný.</p>
              <ReminderChoice value={task.remindAt} disabled={!canEditContent} onChange={(remindAt) => { s({ remindAt }); setDetailModal(""); }} />
            </DetailSheet>

            <DetailSheet open={detailModal === "recurrence"} title="Opakování" onBack={sheetBack} onClose={() => setDetailModal("")}>
              <ChoiceList label="Opakování" options={recurrenceOptions} value={task.recurrence || ""} disabled={!canEditContent}
                onChange={(recurrence) => { s({ recurrence: recurrence || null }); setDetailModal(""); }} />
            </DetailSheet>

            <DetailSheet open={detailModal === "ai"} title="AI asistent" onBack={sheetBack} onClose={() => setDetailModal("")}>
              <div className="td-sheet-stack">
                {assistantSection}
                <div className="td-ai-comm-links">
                  <h4 className="td-sheet-subhead">Komunikace</h4>
                  <button type="button" className="td-row" onClick={() => openFromSheet("communication")}>
                    <MessagesSquare size={18} className="td-row-icon" aria-hidden="true" />
                    <span className="td-row-text">
                      <strong>Analyzovat e-mail</strong>
                      <small>Vyčíst úkol a další kroky z e-mailu</small>
                    </span>
                    <ChevronRight size={16} className="td-chev" aria-hidden="true" />
                  </button>
                  <button type="button" className="td-row" onClick={() => openFromSheet("followup")}>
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
                <ActionList actions={[
                  canEditContent && { label: "AI asistent", icon: Sparkles, more: true, onClick: () => openFromSheet("ai") },
                  canEditContent && { label: "Název úkolu", icon: Pencil, onClick: () => {
                    setDetailModal("");
                    setTimeout(() => dialogRef.current?.querySelector(".td-title-field textarea")?.focus(), 30);
                  } },
                  canEditContent && { label: "Čekání", icon: Hourglass, more: true, onClick: () => openFromSheet("waiting") },
                  userId && { label: "Historie úkolu", icon: History, more: true, onClick: () => openFromSheet("history") },
                  { label: "Analýza e-mailu", icon: Mail, more: true, onClick: () => openFromSheet("communication") },
                  canEditContent && { label: "Opakování", icon: Repeat, more: true, onClick: () => openFromSheet("recurrence") },
                  canEditContent && { label: "Duplikovat", icon: Copy, onClick: () => { setDetailModal(""); duplicateTask(); } },
                  canEditContent && { label: "Smazat úkol", icon: Trash2, danger: true, onClick: () => { setDetailModal(""); removeTask(); } },
                ]} />
                <div className="td-options-meta">
                  <div className="td-options-code">Úkol #{taskNumber}</div>
                  <div><span>Vytvořeno</span><strong>{formatDateTime(task.createdAt)}</strong></div>
                  <div><span>Upraveno</span><strong>{formatDateTime(task.updatedAt)}</strong></div>
                  {task.completedAt && <div><span>Dokončeno</span><strong>{formatDateTime(task.completedAt)}</strong></div>}
                </div>
              </div>
            </DetailSheet>
            <DetailSheet open={detailModal === "history"} title="Historie úkolu" onBack={sheetBack} onClose={() => setDetailModal("")}>
              {detailModal === "history" && <TaskHistory key={task.id} workspaceId={activeWorkspaceId} taskId={task.id} />}
            </DetailSheet>
            <DetailSheet open={detailModal === "waiting" && canEditContent} title="Čekání" onBack={sheetBack} onClose={() => setDetailModal("")}>
              <WaitingSheetBody
                task={task}
                key={task.id}
                people={waitPeople}
                suggest={space.suggestions!==false}
                onSave={(patch,original)=>change(app,task,current=>sameWait(current,original)?patch:{},toast,patch.status==="waiting"?"Čekání uloženo":"Čekání ukončeno")}
                onClose={() => setDetailModal("")}
              />
            </DetailSheet>

            <DetailSheet open={detailModal === "followup"} title="Follow-up" onBack={sheetBack} onClose={() => setDetailModal("")}>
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

        {detailModal==="plan" && canEditContent && <PlanPicker tasks={[task]} planner={planner} today={formatDateKey(new Date())} onClose={()=>setDetailModal("")}/>}
        {detailModal==="estimate" && canEditContent && <EstimateDialog task={task} onClose={()=>setDetailModal("")} onSave={saveDetailField}/>}
      </div>
    </div>
  );
}
