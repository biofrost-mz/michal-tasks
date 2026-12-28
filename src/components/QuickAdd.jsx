import {rememberChoice} from "../insights/learning.js";
import { useContacts, connectCreated } from "../pages/tags/useContacts.js";
import { entryIndex, withExamples } from "./quickadd/suggestions.js";
import { useTagAssignment } from "../hooks/useTagAssignment.js";
import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { allowed, quickPreset, taskPreset, useSpaceSettings } from '../context/workspacePreferences.js'
import { reminderAt } from '../context/workCalendar.js'
import { useApp } from '../context/AppContext.jsx'
import { useToast } from './Toast.jsx'
import Icon from './Icon.jsx'
import { PRIORITIES } from '../constants.js'
import NewTaskDialog from './quickadd/NewTaskDialog.jsx'
import { takeWaitingQuickAdd } from './quickadd/openQuickAdd.js'
import { fillFromDraft } from './quickadd/aiFill.js'
import { invokeAiFunction } from '../services/aiService.js'
import { startOfToday, uuid4 } from '../utils.js'
import { formatDateKey } from '../locale.js'
import { parseSmartTaskInput, naturalDateLabel } from '../utils/naturalDate.js'
import { parseAiJsonResult, aiToast } from '../utils/aiErrors.js'

export default function QuickAdd({ defaultProjectId = null, defaultDueDate = null }) {
  const { addTask, projects, tags, addProject, addTag, setTaskDetail, isMobile, tasks, updateTask, activeWorkspaceId, userId, workspaceMembers, uiSettings } = useApp();
  const { value: space, save: saveSpace } = useSpaceSettings(userId, activeWorkspaceId);
  const presetContext = useMemo(() => ({ userId, projects, members: workspaceMembers || [] }), [userId, projects, workspaceMembers]);
  const toast = useToast();
  const prepareTagAssignment=useTagAssignment(userId,activeWorkspaceId,tags,workspaceMembers);
  const tagSubmitLock=useRef(false);

  const [val, setVal] = useState("");
  const inputRef = useRef(null);

  // Modal States
  const [modalOpen, setModalOpen] = useState(false);
  const directory = useContacts(activeWorkspaceId, modalOpen && !!userId);
  const [selectedContact, pickContact] = useState(null);
  const contact = directory?.entries.find(e => e.id === selectedContact?.id && e.workspace_id === selectedContact.workspace_id);
  const entry = useMemo(() => modalOpen ? entryIndex(tasks || [], projects, tags, userId, activeWorkspaceId, space.ai?.excluded) : null,
    [modalOpen, tasks, projects, tags, userId, activeWorkspaceId, space.ai?.excluded]);
  const [modalTitle, setModalTitle] = useState("");
  const [status, setStatus] = useState("todo");
  const [priority, setPriority] = useState(null);
  const [projectId, setProjectId] = useState(defaultProjectId);
  const [dueDate, setDueDate] = useState("");
  const [remindAt, setRemindAt] = useState(null);
  const [assignee, setAssignee] = useState(null);
  const [autoReminder, setAutoReminder] = useState(false);
  const [tagIds, setTagIds] = useState([]);
  const [estimateMinutes, setEstimateMinutes] = useState(null);
  const [recurrence, setRecurrence] = useState(null);
  const [waitingFor, setWaitingFor] = useState(null);
  const [collaborators, setCollaborators] = useState([]);
  const [dismissedTokens, setDismissedTokens] = useState({});

  // AI Drafting States
  const [showAiDraft, setShowAiDraft] = useState(false);
  const [aiInputText, setAiInputText] = useState("");
  const [aiLength, setAiLength] = useState("short"); // "short" or "long"
  const [aiLoading, setAiLoading] = useState(false);
  const [description, setDescription] = useState(""); // Description state for manual preview and edit
  const [draftSubtasks, setDraftSubtasks] = useState([]);
  const [aiSubtasksLoading, setAiSubtasksLoading] = useState(false);
  const [newSubtaskText, setNewSubtaskText] = useState("");
  const [aiSuggestedTasks, setAiSuggestedTasks] = useState(null);
  const [aiExplanation, setAiExplanation] = useState("");
  // Pole doplněná AI a jejich původní hodnoty; ruční změna pole z návrhu vyřadí.
  const [aiFilled, setAiFilled] = useState({});
  const aiRequest = useRef(0);
  const onCreatedRef = useRef(null);

  // Text napsaný do názvu („zítra v 9:00 !vysoka @projekt #štítek“) hned vyplní dlaždice.
  // Z názvu zmizí až po jeho opuštění nebo při založení, ať se pod prsty nic nepřepisuje.
  const [titleTyped, setTitleTyped] = useState(false);
  const [dueTouched, setDueTouched] = useState(false);
  const [addedTitle, setAddedTitle] = useState("");
  const typed = useMemo(() => {
    const parsed = titleTyped ? parseSmartTaskInput(modalTitle, { projects, tags, dates: !dueTouched }) : null;
    if (!parsed?.title) return {};
    const found = {
      ...(parsed.dueDate ? { dueDate: parsed.dueDate } : {}),
      ...(parsed.priority ? { priority: parsed.priority } : {}),
      ...(parsed.projectId ? { projectId: parsed.projectId } : {}),
      ...(parsed.tagIds.length ? { tagIds: [...new Set([...tagIds, ...parsed.tagIds])] } : {}),
    };
    return Object.keys(found).length ? { fields: found, title: parsed.title, remindAt: parsed.remindAt } : {};
  }, [titleTyped, modalTitle, projects, tags, dueTouched, tagIds]);
  const effectiveDue = typed.fields?.dueDate ?? dueDate;
  const reminder = typed.remindAt || (autoReminder && space.features.reminder ? reminderAt(effectiveDue, space.calendar, space.task.reminder) : remindAt);

  const form = { title: modalTitle, projectId, dueDate, priority, tagIds, ...typed.fields, description, subtasks: draftSubtasks, status, waitingFor, collaborators };
  const formRef = useRef(form);
  useEffect(() => { formRef.current = form; });
  const setters = {
    title: setModalTitle, projectId: setProjectId, dueDate: setDueDate, priority: setPriority, tagIds: setTagIds,
    description: setDescription, subtasks: setDraftSubtasks, status: setStatus, waitingFor: setWaitingFor, collaborators: setCollaborators,
  };
  const applyFields = (patch) => { for (const [field, value] of Object.entries(patch)) setters[field](value); };
  const dropAiMarks = (fields) => setAiFilled((prev) => {
    if (!fields.some((f) => f in prev)) return prev;
    return Object.fromEntries(Object.entries(prev).filter(([f]) => !fields.includes(f)));
  });
  const commitTyped = () => {
    if (!typed.fields) return;
    applyFields({ ...typed.fields, title: typed.title });
    dropAiMarks(Object.keys(typed.fields));
    if (typed.remindAt) { setAutoReminder(false); setRemindAt(typed.remindAt); }
  };
  const editField = (field, value) => {
    setters[field](value);
    if (field === "title") { setTitleTyped(true); setAddedTitle(""); }
    if (field === "dueDate") setDueTouched(true);
    dropAiMarks([field]);
  };
  const undoAi = () => { applyFields(aiFilled); setAiFilled({}); };

  const smartParsed = useMemo(() => {
    const base = parseSmartTaskInput(val, { projects, tags });
    return {
      ...base,
      dueDate: dismissedTokens.dueDate ? null : base.dueDate,
      remindAt: dismissedTokens.remindAt ? null : base.remindAt,
      remindLabel: dismissedTokens.remindAt ? null : base.remindLabel,
      priority: dismissedTokens.priority ? null : base.priority,
      projectId: dismissedTokens.project ? null : base.projectId,
      projectName: dismissedTokens.project ? null : base.projectName,
      tagIds: dismissedTokens.tags ? [] : base.tagIds,
      tagNames: dismissedTokens.tags ? [] : base.tagNames,
    };
  }, [val, projects, tags, dismissedTokens]);

  // Triggered when clicking "Detail" or pressing Shift+Enter
  const handleOpenModal = useCallback((initialTitle = "", prefill = null) => {
    const prefTitle = typeof initialTitle === "string" ? initialTitle.trim() : "";
    const parsed = prefill
      ? { title: prefTitle, ...prefill }
      : prefTitle
      ? parseSmartTaskInput(prefTitle, { projects, tags })
      : smartParsed;
    setModalTitle(parsed.title || prefTitle || (prefill ? "" : val.trim()));
    setStatus("todo");
    const preset = quickPreset(space, presetContext, parsed, dismissedTokens, defaultProjectId);
    setAssignee(preset.assigneeUserId);
    setAutoReminder(!parsed.remindAt && !dismissedTokens.remindAt && !!space.task.reminder);
    setPriority(preset.priority);
    setProjectId(preset.projectId);
    setDueDate(parsed.dueDate || defaultDueDate || preset.dueDate || "");
    setRemindAt(parsed.remindAt || null);
    setTagIds(parsed.tagIds || []);
    setDescription("");
    setEstimateMinutes(null);
    setRecurrence(null);
    setWaitingFor(null);
    setCollaborators([]);
    setAiFilled({});
    setTitleTyped(false);
    setDueTouched(false);
    setAddedTitle("");
    aiRequest.current += 1;
    onCreatedRef.current = null;
    setDraftSubtasks([]);
    setAiSubtasksLoading(false);
    setNewSubtaskText("");
    setShowAiDraft(false);
    setAiInputText("");
    setAiLength(space.ai.length);
    setAiLoading(false);
    setAiSuggestedTasks(null);
    setAiExplanation("");
    pickContact(null);
    setModalOpen(true);
    setVal("");
    setDismissedTokens({});
  }, [defaultDueDate, defaultProjectId, projects, smartParsed, tags, val, presetContext, space, dismissedTokens]);

  const applyTaskTemplate = (template) => {
    const preset=taskPreset(space,presetContext,template);
    setModalTitle(template.title);
    const validTags = (template.tagIds || []).filter(id => entry.tags.some(t => t.id === id));
    setTagIds(prev => [...new Set([...prev,...validTags])]);
    setTitleTyped(false);
    setPriority(preset.priority);
    setProjectId(preset.projectId);
    setDueDate(preset.dueDate||"");
    setAssignee(preset.assigneeUserId);
    setAutoReminder(false);
    setRemindAt(preset.remindAt||null);
    setDraftSubtasks(template.steps.map(text=>({id:uuid4(),text,done:false})));
    setAiFilled({});
  };

  // Instant smart capture on Enter without opening the heavy modal
  const handleInstantAdd = useCallback(async () => {
    const raw = val.trim();
    if (!raw) {
      handleOpenModal();
      return;
    }
    const finalTitle = (smartParsed.title || raw).trim();
    if(tagSubmitLock.current)return;
    tagSubmitLock.current=true;
    const payload={
      title: finalTitle,
      description: "",
      status: "todo",
      ...quickPreset(space, presetContext, smartParsed, dismissedTokens, defaultProjectId),
      ...(defaultDueDate && !smartParsed.dueDate && !dismissedTokens.dueDate ? { dueDate: defaultDueDate } : {}),
      tagIds: smartParsed.tagIds || [],
    };
    let planned;
    try{planned=await prepareTagAssignment(payload);}finally{tagSubmitLock.current=false;}
    if(!planned)return;
    const created=addTask(planned,{recover:true});
    if(!created)return;
    navigator.vibrate?.([15, 25]);
    setVal("");
    setDismissedTokens({});
    // „Uloženo“ až po potvrzení serverem; neodeslaný úkol ukáže UnsavedTasksBar.
    if ((await created.persistPromise)?.ok) {
      toast(
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span>Úkol uložen</span>
          <button
            type="button"
            onClick={() => setTaskDetail(created.id)}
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
        </div>,
        "success",
      );
    }
  }, [addTask, defaultDueDate, defaultProjectId, handleOpenModal, setTaskDetail, smartParsed, toast, val, space, presetContext, dismissedTokens, prepareTagAssignment]);

  const handleOpenAiBar = useCallback(() => {
    const seed = val.trim();
    handleOpenModal();
    setShowAiDraft(true);
    if (seed) setAiInputText(seed);
  }, [handleOpenModal, val]);

  useEffect(() => {
    const focusHandler = () => inputRef.current?.focus();
    const modalHandler = (event) => {
      event.preventDefault();
      const { title = "", fields = null, onCreated = null } = event?.detail || {};
      handleOpenModal(title, fields);
      onCreatedRef.current = onCreated;
    };
    const aiHandler = (event) => {
      const seed = typeof event?.detail?.text === "string" ? event.detail.text.trim() : "";
      handleOpenModal();
      setShowAiDraft(true);
      if (seed) setAiInputText(seed);
    };
    window.addEventListener("focusQuickAdd", focusHandler);
    window.addEventListener("openQuickAddModal", modalHandler);
    window.addEventListener("openQuickAddAI", aiHandler);
    if (takeWaitingQuickAdd()) handleOpenModal();
    return () => {
      window.removeEventListener("focusQuickAdd", focusHandler);
      window.removeEventListener("openQuickAddModal", modalHandler);
      window.removeEventListener("openQuickAddAI", aiHandler);
    };
  }, [handleOpenModal]);

  // Robust scroll lock for iOS and general mobile devices
  useEffect(() => {
    if (!modalOpen) return;

    const scrollY = window.scrollY;

    const originalPosition = document.body.style.position;
    const originalTop = document.body.style.top;
    const originalWidth = document.body.style.width;
    const originalOverflow = document.body.style.overflow;

    document.body.style.position = "fixed";
    document.body.style.top = `-${scrollY}px`;
    document.body.style.width = "100%";
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.position = originalPosition;
      document.body.style.top = originalTop;
      document.body.style.width = originalWidth;
      document.body.style.overflow = originalOverflow;
      window.scrollTo(0, scrollY);
    };
  }, [modalOpen]);

  const closeModal = () => {
    aiRequest.current += 1;
    setAiLoading(false);
    setModalOpen(false);
  };

  // Návrh z názvu (hvězdičky) nebo z vloženého textu
  const handleGenerateAiDraft = async (source) => {
    if (!allowed(space, "draft", form.projectId)) return;
    const text = (source === "title" ? modalTitle : aiInputText).trim();
    if (!text) {
      toast("Nejdřív něco napiš", "warning");
      return;
    }

    const request = ++aiRequest.current;
    const isStale = () => request !== aiRequest.current || formRef.current.title !== form.title ||
      formRef.current.projectId !== form.projectId;
    setAiLoading(true);
    try {
      const todayDate = formatDateKey(startOfToday());
      const availableProjects = entry.projects.filter(p => allowed(space, "draft", p.id)).map(p => p.name);
      const availableTags = entry.tags.map(t => t.name);
      const existingTasks = entry.rows.map(row => row.task)
        .filter(t => t.status !== "done" && t.status !== "deleted" && allowed(space, "draft", t.projectId))
        .map(t => ({ id: t.id, title: t.title }));

      const { data, error } = await invokeAiFunction("ai-task-assist", {
        body: {
          action: "draft_task",
          text: withExamples(text, text, entry, space, "draft", form.projectId),
          length: aiLength,
          todayDate,
          availableProjects,
          availableTags,
          existingTasks,
        }
      });
      if (isStale()) return;

      if (error || data?.error) {
        toast(aiToast(error, data));
        return;
      }

      const raw = data?.result ?? "";
      if (!raw) {
        toast("AI nic nenavrhla", "warning");
        return;
      }

      localStorage.setItem("mt3:ai_tried", "1");
      window.dispatchEvent(new Event("mt3:ai_tried"));

      const parsed = parseAiJsonResult(raw);
      if (!parsed || typeof parsed !== "object") {
        toast(aiToast("json"));
        return;
      }

      let suggestedTasksArray = [];
      if (Array.isArray(parsed.tasks)) {
        suggestedTasksArray = parsed.tasks;
      } else if (parsed.title) {
        suggestedTasksArray = [{
          title: parsed.title,
          description: parsed.description || "",
          suggestedProject: parsed.suggestedProject || "",
          suggestedTags: parsed.suggestedTags || [],
          priority: parsed.priority || null,
          dueDate: parsed.dueDate || "",
          status: parsed.status || "todo",
          waitingFor: parsed.waitingFor || "",
          collaborators: parsed.collaborators || [],
          subtasks: parsed.subtasks || [],
          duplicateOfTaskId: parsed.duplicateOfTaskId || "",
          duplicateOfTaskTitle: parsed.duplicateOfTaskTitle || "",
        }];
      }

      if (suggestedTasksArray.length === 0) {
        toast("AI v textu žádný úkol nenašla", "warning");
        return;
      }

      const mappedTasks = suggestedTasksArray.map(rawTask => {
        let matchedProjectId = null;
        if (rawTask.suggestedProject) {
          const matchedProj = entry.projects.filter(p => allowed(space, "draft", p.id)).find(
            (p) => p.name.toLowerCase() === rawTask.suggestedProject.toLowerCase()
          );
          if (matchedProj) {
            matchedProjectId = matchedProj.id;
          }
        }

        const matchedTagIds = [];
        if (Array.isArray(rawTask.suggestedTags)) {
          rawTask.suggestedTags.forEach((name) => {
            const matchedTag = entry.tags.find(
              (t) => t.name.toLowerCase() === name.toLowerCase()
            );
            if (matchedTag) {
              matchedTagIds.push(matchedTag.id);
            }
          });
        }

        const validStatus = ["todo", "doing", "waiting"].includes(rawTask.status) ? rawTask.status : "todo";
        const waitingFor = typeof rawTask.waitingFor === "string" && rawTask.waitingFor.trim()
          ? rawTask.waitingFor.trim()
          : null;
        const collaborators = Array.isArray(rawTask.collaborators)
          ? rawTask.collaborators.map((c) => String(c || "").trim()).filter(Boolean)
          : [];
        const subtasks = Array.isArray(rawTask.subtasks)
          ? rawTask.subtasks
              .map((s) => String(s || "").trim())
              .filter(Boolean)
              .map((text) => ({ id: uuid4(), text, done: false }))
          : [];

        return {
          id: Math.random().toString(36).substring(2, 9),
          title: rawTask.title || "",
          description: rawTask.description || "",
          projectId: matchedProjectId,
          suggestedProjectName: rawTask.suggestedProject || "",
          tagIds: matchedTagIds,
          priority: ["high", "medium", "low"].includes(rawTask.priority) ? rawTask.priority : null,
          dueDate: rawTask.dueDate || "",
          status: validStatus,
          waitingFor,
          collaborators,
          subtasks,
          duplicateOfTaskId: rawTask.duplicateOfTaskId || "",
          duplicateOfTaskTitle: rawTask.duplicateOfTaskTitle || "",
          selected: true,
          action: rawTask.duplicateOfTaskId ? "merge" : "create" // "create" | "merge" | "skip"
        };
      });

      const [only] = mappedTasks;
      if (mappedTasks.length === 1 && !only.duplicateOfTaskId) {
        const { patch, before } = fillFromDraft(formRef.current, only);
        if (!Object.keys(patch).length) {
          toast("AI nemá co doplnit", "warning");
          return;
        }
        applyFields(patch);
        setAiFilled((prev) => ({ ...before, ...prev }));
        setShowAiDraft(false);
        return;
      }
      setAiSuggestedTasks(mappedTasks);
      setAiExplanation(parsed.explanation || "");
      setShowAiDraft(false);
    } catch (err) {
      if (isStale()) return;
      console.error("AI draft generation failed:", err);
      toast(aiToast(err));
    } finally {
      if (request === aiRequest.current) setAiLoading(false);
    }
  };

  // Saves multiple parsed AI tasks or merges them with existing ones
  const handleSaveMultipleAiTasks = async () => {
    const selectedTasks = (aiSuggestedTasks || []).filter(t => t.selected);
    if (selectedTasks.length === 0) {
      toast("Vyber aspoň jeden úkol", "warning");
      return;
    }

    if(tagSubmitLock.current)return;
    tagSubmitLock.current=true;
    const plans=new Map();
    try{
      for(const proposal of selectedTasks.filter(t=>t.action!=="skip")){
        const existing=proposal.action==="merge"?tasks.find(t=>t.id===proposal.duplicateOfTaskId):null;
        const oldIds=existing?.tagIds||[];
        const initial={...existing,...proposal,tagIds:[...new Set([...oldIds,...(proposal.tagIds||[])])],subtasks:existing?[...(existing.subtasks||[]),...(proposal.subtasks||[]).filter(s=>!(existing.subtasks||[]).some(e=>e.text.trim().toLowerCase()===s.text.trim().toLowerCase()))]:proposal.subtasks};
        const planned=await prepareTagAssignment(initial,oldIds);
        if(!planned)return;
        plans.set(proposal.id,Object.fromEntries(["priority","assigneeUserId","remindAt","subtasks"].filter(field=>Object.hasOwn(planned,field)&&planned[field]!==initial[field]).map(field=>[field,planned[field]])));
      }
    }finally{tagSubmitLock.current=false;}
    let createdCount = 0;
    let mergedCount = 0;
    const writes = [];
    const create = (task) => writes.push(addTask(task, { recover: true })?.persistPromise);

    selectedTasks.forEach(t => {
      const tagActions=plans.get(t.id)||{};
      if (t.action === "merge" && t.duplicateOfTaskId) {
        // Find existing task
        const existing = tasks.find(ex => ex.id === t.duplicateOfTaskId);
        if (existing) {
          const currentDesc = existing.description || "";
          const addedDesc = t.description ? `\n\n**Doplnění z AI návrhu:**\n${t.description}` : "";
          const mergedDesc = currentDesc ? `${currentDesc}${addedDesc}` : t.description;
          
          // Merge tag IDs, collaborators and subtasks
          const mergedTagIds = [...new Set([...(existing.tagIds || []), ...t.tagIds])];
          const existingCollabs = Array.isArray(existing.collaborators) ? existing.collaborators : [];
          const seenCollabs = new Set(existingCollabs.map((c) => c.trim().toLowerCase()));
          const mergedCollabs = [...existingCollabs];
          (t.collaborators || []).forEach((c) => {
            if (!seenCollabs.has(c.toLowerCase())) {
              seenCollabs.add(c.toLowerCase());
              mergedCollabs.push(c);
            }
          });
          const existingSubs = Array.isArray(existing.subtasks) ? existing.subtasks : [];
          const seenSubTexts = new Set(existingSubs.map((s) => String(s?.text || "").trim().toLowerCase()));
          const mergedSubs = [...existingSubs];
          (t.subtasks || []).forEach((s) => {
            if (!seenSubTexts.has(s.text.toLowerCase())) {
              seenSubTexts.add(s.text.toLowerCase());
              mergedSubs.push(s);
            }
          });

          const mergePatch = {
            description: mergedDesc,
            tagIds: mergedTagIds,
            ...(mergedCollabs.length > existingCollabs.length ? { collaborators: mergedCollabs } : {}),
            ...(mergedSubs.length > existingSubs.length ? { subtasks: mergedSubs } : {}),
            ...(!existing.waitingFor && t.waitingFor ? { waitingFor: t.waitingFor } : {}),
            ...tagActions,
          };

          updateTask(t.duplicateOfTaskId, mergePatch, { silent: true });
          mergedCount++;
        } else {
          // Fallback to create if existing task not found
          create({
            title: t.title,
            description: t.description,
            status: t.status || "todo",
            priority: t.priority,
            projectId: t.projectId,
            dueDate: t.dueDate || null,
            tagIds: t.tagIds,
            waitingFor: t.waitingFor || null,
            collaborators: t.collaborators || [],
            subtasks: t.subtasks || [],
            ...tagActions,
          });
          createdCount++;
        }
      } else if (t.action !== "skip") {
        create({
          title: t.title,
          description: t.description,
          status: t.status || "todo",
          priority: t.priority,
          projectId: t.projectId,
          dueDate: t.dueDate || null,
          tagIds: t.tagIds,
          waitingFor: t.waitingFor || null,
          collaborators: t.collaborators || [],
          subtasks: t.subtasks || [],
            ...tagActions,
        });
        createdCount++;
      }
    });

    navigator.vibrate?.([20, 30, 60]);
    closeModal();
    onCreatedRef.current?.();

    let msg = "";
    if (createdCount > 0 && mergedCount > 0) {
      msg = `Vytvořeno ${createdCount} úkolů, sloučeno ${mergedCount} úkolů ✨`;
    } else if (createdCount > 0) {
      msg = createdCount === 1 ? "Úkol vytvořen ✨" : `Vytvořeno ${createdCount} úkolů ✨`;
    } else if (mergedCount > 0) {
      msg = mergedCount === 1 ? "Úkol sloučen ✨" : `Sloučeno ${mergedCount} úkolů ✨`;
    } else {
      msg = "Úkoly uloženy ✨";
    }
    Promise.all(writes).then((results) => { if (results.every((r) => r?.ok)) toast(msg, "success"); });
    setAiSuggestedTasks(null);
    setAiExplanation("");
  };

  // Helper to update a single suggested task in the state array
  const updateSuggestedTask = (taskId, fields) => {
    setAiSuggestedTasks(prev => {
      if (!prev) return null;
      return prev.map(t => t.id === taskId ? { ...t, ...fields } : t);
    });
  };

  const handleAiSubtasks = async () => {
    const title = modalTitle.trim();
    if (!title || aiSubtasksLoading || !allowed(space, "steps", form.projectId)) return;
    const request = aiRequest.current;
    const stale = () => request !== aiRequest.current || formRef.current.title !== form.title ||
      formRef.current.projectId !== form.projectId;
    setAiSubtasksLoading(true);
    try {
      const { data, error } = await invokeAiFunction("ai-task-assist", {
        body: {
          action: "subtasks",
          task: {
            title,
            description: withExamples(description.trim(), title, entry, space, "steps", form.projectId),
          },
        },
      });
      if (error || data?.error) {
        toast(aiToast(error, data));
        return;
      }

      if (stale()) return;
      let items = data?.result;
      if (typeof items === "string") {
        const cleaned = items.replace(/^```[a-z]*\n?/i, "").replace(/```$/, "").trim();
        try {
          items = JSON.parse(cleaned);
        } catch {
          toast(aiToast("json"));
          return;
        }
      }
      if (!Array.isArray(items) || items.length === 0) {
        toast("AI žádné podúkoly nenavrhla", "warning");
        return;
      }

      setDraftSubtasks((prev) => {
        const existing = new Set(prev.map((s) => s.text.trim().toLowerCase()));
        const next = [...prev];
        for (const raw of items) {
          const text = String(raw || "").trim();
          if (!text) continue;
          const key = text.toLowerCase();
          if (!existing.has(key)) {
            existing.add(key);
            next.push({ id: uuid4(), text, done: false });
          }
        }
        return next;
      });
    } catch (err) {
      toast(aiToast(err));
    } finally {
      if (request === aiRequest.current) setAiSubtasksLoading(false);
    }
  };

  const handleAddDraftSubtask = () => {
    const text = newSubtaskText.trim();
    if (!text) return;
    setDraftSubtasks((prev) => [...prev, { id: uuid4(), text, done: false }]);
    setNewSubtaskText("");
  };

  const handleRemoveDraftSubtask = (id) => {
    setDraftSubtasks((prev) => prev.filter((s) => s.id !== id));
  };

  // after: "open" otevře detail, "next" nechá okno připravené pro další úkol.
  const handleCreate = async (after = "") => {
    const title = (typed.title || modalTitle).trim();
    if (!title) {
      toast("Doplň název úkolu", "warning");
      return;
    }

    if(tagSubmitLock.current)return;
    tagSubmitLock.current=true;
    const payload={
      title,
      description: description.trim(),
      status,
      priority: form.priority,
      projectId: form.projectId,
      dueDate: form.dueDate || null,
      remindAt: reminder || null,
      assigneeUserId: assignee,
      tagIds: form.tagIds,
      subtasks: draftSubtasks,
      estimateMinutes,
      recurrence,
      ...(status === "waiting" && waitingFor ? { waitingFor } : {}),
      ...(collaborators.length ? { collaborators } : {}),
    };
    let planned;
    try{planned=await prepareTagAssignment(payload);}finally{tagSubmitLock.current=false;}
    if(!planned)return;
    const tsk=addTask(planned,{recover:true});
    if(!tsk)return;
    if(space.suggestions!==false) tsk.persistPromise?.then(r=>{if(r?.ok&&!r.data?.queued)rememberChoice(userId,activeWorkspaceId,tsk.id,title);}).catch(()=>{});
    if (contact) connectCreated(tsk, contact).catch(() =>
      toast("Kontakt se nepodařilo propojit. Zkontroluj vazbu v detailu úkolu.", "warning"));
    navigator.vibrate?.([20, 30, 60]);

    setDraftSubtasks([]);
    setNewSubtaskText("");
    onCreatedRef.current?.();
    if (after === "next") {
      // Více úkolů za sebou patří většinou do stejného projektu.
      handleOpenModal("", { projectId: form.projectId });
      setProjectId(form.projectId);
      setAddedTitle(title);
      return;
    }
    closeModal();

    if (after === "open") {
      setTimeout(() => {
        setTaskDetail(tsk.id);
      }, 50);
    }
  };

  const createProject = (name, color) => {
    const p = addProject({ name, color });
    if (p) editField("projectId", p.id);
    return Boolean(p);
  };

  // Stejně pojmenovaný štítek se jen vybere.
  const createTag = (name, color) => {
    const same = tags.find((t) => t.name.trim().toLowerCase() === name.trim().toLowerCase());
    const tag = same || addTag({ name: name.trim(), color });
    if (tag && !form.tagIds.includes(tag.id)) editField("tagIds", [...form.tagIds, tag.id]);
  };

  const hasSmartMeta = Boolean(
    val.trim() && (
      smartParsed.dueDate ||
      smartParsed.remindLabel ||
      smartParsed.priority ||
      smartParsed.projectName ||
      smartParsed.tagNames.length
    )
  );

  return (
    <>
      {/* Inline QuickAdd input bar */}
      <div
        style={{
          background: "var(--surface)",
          border: "1px solid var(--border)",
          borderRadius: 12,
          overflow: "hidden",
          boxShadow: "var(--shadow-sm)",
          transition: "border-color .15s",
        }}
        className="quickadd-container"
      >
        <div style={{ display: "flex", alignItems: "center", gap: 0 }}>
          <div style={{ display: "flex", alignItems: "center", padding: "0 14px", color: "var(--text-3)" }}>
            <span style={{ fontSize: 20, fontWeight: 300 }}>+</span>
          </div>

          <input
            name="quick-add-task" autoComplete="off"
            ref={inputRef}
            value={val}
            onChange={(e) => {
              const nextVal = e.target.value.slice(0, 200);
              setVal(nextVal);
              if (!nextVal.trim()) setDismissedTokens({});
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && e.shiftKey) {
                e.preventDefault();
                handleOpenModal();
              } else if (e.key === "Enter") {
                e.preventDefault();
                handleInstantAdd();
              }
            }}
            placeholder="Nový úkol… (např. Zítra v 10:00 zavolat !vysoka @projekt #tag · Enter uloží, Shift+Enter detail)"
            maxLength={200}
            style={{
              flex: 1,
              minWidth: 0,
              border: "none",
              background: "transparent",
              outline: "none",
              color: "var(--text)",
              fontSize: 14,
              padding: "13px 0",
            }}
          />

          <button
            type="button"
            onClick={handleOpenAiBar}
            disabled={!allowed(space, "draft", smartParsed.projectId ?? defaultProjectId ?? space.task.projectId)}
            className="btn-press"
            title="AI návrh úkolu nebo rozpad z textu"
            style={{
              padding: "0 10px",
              border: "none",
              height: "44px",
              background: "transparent",
              color: "var(--accent)",
              fontSize: 12,
              fontWeight: 600,
              cursor: "pointer",
              whiteSpace: "nowrap",
              flexShrink: 0,
            }}
          >
            ✨ AI
          </button>

          <button
            type="button"
            onClick={() => handleOpenModal()}
            className="btn-press"
            title="Otevřít podrobný formulář (Shift+Enter)"
            style={{
              padding: "0 11px",
              border: "none",
              borderLeft: "1px solid var(--border-soft)",
              height: "44px",
              background: "transparent",
              color: "var(--text-3)",
              fontSize: 12,
              fontWeight: 600,
              cursor: "pointer",
              whiteSpace: "nowrap",
              flexShrink: 0,
            }}
          >
            Detail
          </button>

          <button
            type="button"
            onClick={handleInstantAdd}
            className="btn-press"
            style={{
              padding: "0 18px",
              border: "none",
              height: "44px",
              background: val.trim() ? "var(--accent)" : "transparent",
              color: val.trim() ? "#fff" : "var(--text-3)",
              fontSize: 13,
              fontWeight: 600,
              transition: "all .15s",
              cursor: "pointer",
              flexShrink: 0,
            }}
          >
            Přidat
          </button>
        </div>

        {hasSmartMeta && (
          <div style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 6,
            padding: "6px 14px 10px 42px",
            borderTop: "1px solid var(--border-soft)",
            background: "var(--bg-2, rgba(0,0,0,0.02))",
            fontSize: 11.5,
          }}>
            {smartParsed.dueDate && (
              <span className="chip active" style={{ padding: "2px 8px", fontSize: 11.5, gap: 5 }}>
                📅 {naturalDateLabel(smartParsed.dueDate)}
                <button type="button" onClick={() => setDismissedTokens((p) => ({ ...p, dueDate: true }))} style={{ background: "none", border: "none", color: "inherit", cursor: "pointer", padding: 0, fontWeight: 700 }} aria-label="Zrušit termín">×</button>
              </span>
            )}
            {smartParsed.remindLabel && (
              <span className="chip active" style={{ padding: "2px 8px", fontSize: 11.5, gap: 5 }}>
                🔔 {smartParsed.remindLabel}
                <button type="button" onClick={() => setDismissedTokens((p) => ({ ...p, remindAt: true }))} style={{ background: "none", border: "none", color: "inherit", cursor: "pointer", padding: 0, fontWeight: 700 }} aria-label="Zrušit připomínku">×</button>
              </span>
            )}
            {smartParsed.priority && (
              <span className="chip active" style={{ padding: "2px 8px", fontSize: 11.5, gap: 5, borderColor: PRIORITIES[smartParsed.priority]?.color, color: PRIORITIES[smartParsed.priority]?.color }}>
                {PRIORITIES[smartParsed.priority]?.label}
                <button type="button" onClick={() => setDismissedTokens((p) => ({ ...p, priority: true }))} style={{ background: "none", border: "none", color: "inherit", cursor: "pointer", padding: 0, fontWeight: 700 }} aria-label="Zrušit prioritu">×</button>
              </span>
            )}
            {smartParsed.projectName && (
              <span className="chip active" style={{ padding: "2px 8px", fontSize: 11.5, gap: 5 }}>
                📁 {smartParsed.projectName}
                <button type="button" onClick={() => setDismissedTokens((p) => ({ ...p, project: true }))} style={{ background: "none", border: "none", color: "inherit", cursor: "pointer", padding: 0, fontWeight: 700 }} aria-label="Zrušit projekt">×</button>
              </span>
            )}
            {smartParsed.tagNames.length > 0 && (
              <span className="chip active" style={{ padding: "2px 8px", fontSize: 11.5, gap: 5 }}>
                #{smartParsed.tagNames.join(", #")}
                <button type="button" onClick={() => setDismissedTokens((p) => ({ ...p, tags: true }))} style={{ background: "none", border: "none", color: "inherit", cursor: "pointer", padding: 0, fontWeight: 700 }} aria-label="Zrušit tagy">×</button>
              </span>
            )}
          </div>
        )}
      </div>

      {/* Modal Dialog */}
      {modalOpen && createPortal(
        <NewTaskDialog m={{
          uiSettings, isMobile, space, projects, tags, userId, workspaceMembers: workspaceMembers || [],
          directory, contact, pickContact, entry, entryTitle: typed.title || modalTitle, saveSpace, setTaskDetail,
          close: closeModal, create: handleCreate, applyTaskTemplate,
          form, editField, commitTyped, addedTitle, aiFilled, undoAi,
          assignee, setAssignee, reminder, setReminder: (value) => { setAutoReminder(false); setRemindAt(value); },
          estimateMinutes, setEstimateMinutes, recurrence, setRecurrence,
          createProject, createTag,
          newSubtaskText, setNewSubtaskText, addSubtask: handleAddDraftSubtask, removeSubtask: handleRemoveDraftSubtask,
          aiSubtasks: handleAiSubtasks, aiSubtasksLoading,
          showAiDraft, setShowAiDraft, aiInputText, setAiInputText, aiLength, setAiLength, aiLoading, generateAiDraft: handleGenerateAiDraft,
          aiSuggestedTasks, aiExplanation, updateSuggestedTask, saveSuggestions: handleSaveMultipleAiTasks,
          cancelSuggestions: () => { setAiSuggestedTasks(null); setAiExplanation(""); },
        }} />
      , document.getElementById("root") || document.body)}
    </>
  );
}
