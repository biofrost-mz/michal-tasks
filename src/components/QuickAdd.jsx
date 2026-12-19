import { useTagAssignment } from "../hooks/useTagAssignment.js";
import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { allowed, quickPreset, taskPreset, useSpaceSettings, workspacePilot } from '../context/workspacePreferences.js'
import { reminderAt } from '../context/workCalendar.js'
import { useApp } from '../context/AppContext.jsx'
import { useToast } from './Toast.jsx'
import Icon from './Icon.jsx'
import { STATUSES, PRIORITIES } from '../constants.js'
import { invokeAiFunction } from '../services/aiService.js'
import { SectionLabel } from "./ui/index.js";
import { startOfToday, uuid4 } from '../utils.js'
import { formatDateKey } from '../locale.js'
import { parseSmartTaskInput, naturalDateLabel } from '../utils/naturalDate.js'
import { parseAiJsonResult } from '../utils/aiErrors.js'

export default function QuickAdd({ defaultProjectId = null, defaultDueDate = null }) {
  const { dk, addTask, projects, tags, addProject, addTag, setTaskDetail, isMobile, tasks, updateTask, activeWorkspaceId, userId, workspaceMembers } = useApp();
  const { value: space } = useSpaceSettings(userId, activeWorkspaceId);
  const presetContext = useMemo(() => ({ userId, projects, members: workspaceMembers || [] }), [userId, projects, workspaceMembers]);
  const toast = useToast();
  const prepareTagAssignment=useTagAssignment(userId,activeWorkspaceId,tags,workspaceMembers);
  const tagSubmitLock=useRef(false);

  const [val, setVal] = useState("");
  const inputRef = useRef(null);

  // Modal States
  const [modalOpen, setModalOpen] = useState(false);
  const [modalTitle, setModalTitle] = useState("");
  const [templateOpen, setTemplateOpen] = useState(false);
  const [status, setStatus] = useState("todo");
  const [priority, setPriority] = useState(null);
  const [projectId, setProjectId] = useState(defaultProjectId);
  const [dueDate, setDueDate] = useState("");
  const [remindAt, setRemindAt] = useState(null);
  const [assignee, setAssignee] = useState(null);
  const [autoReminder, setAutoReminder] = useState(false);
  const reminder = autoReminder && space.features.reminder ? reminderAt(dueDate, space.calendar, space.task.reminder) : remindAt;
  const [tagIds, setTagIds] = useState([]);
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

  // Inline additions inside modal
  const [newProjOpen, setNewProjOpen] = useState(false);
  const [newProjName, setNewProjName] = useState("");
  const [newProjColor, setNewProjColor] = useState("#3b82f6");

  const [newTagOpen, setNewTagOpen] = useState(false);
  const [newTagName, setNewTagName] = useState("");
  const [newTagColor, setNewTagColor] = useState("#6366f1");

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
  const handleOpenModal = useCallback((initialTitle = "") => {
    const prefTitle = typeof initialTitle === "string" ? initialTitle.trim() : "";
    const parsed = prefTitle
      ? parseSmartTaskInput(prefTitle, { projects, tags })
      : smartParsed;
    setModalTitle(parsed.title || prefTitle || val.trim());
    setTemplateOpen(false);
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
    setDraftSubtasks([]);
    setAiSubtasksLoading(false);
    setNewSubtaskText("");
    setShowAiDraft(false);
    setAiInputText("");
    setAiLength(space.ai.length);
    setAiLoading(false);
    setNewProjOpen(false);
    setNewTagOpen(false);
    setAiSuggestedTasks(null);
    setAiExplanation("");
    setModalOpen(true);
    setVal("");
    setDismissedTokens({});
  }, [defaultDueDate, defaultProjectId, projects, smartParsed, tags, val, presetContext, space, dismissedTokens]);

  const applyTaskTemplate = (template) => {
    const preset=taskPreset(space,presetContext,template);
    setModalTitle(template.title);
    setPriority(preset.priority);
    setProjectId(preset.projectId);
    setDueDate(preset.dueDate||"");
    setAssignee(preset.assigneeUserId);
    setAutoReminder(false);
    setRemindAt(preset.remindAt||null);
    setDraftSubtasks(template.steps.map(text=>({id:uuid4(),text,done:false})));
    setTemplateOpen(false);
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
    const created=addTask(planned);
    if(!created)return;
    navigator.vibrate?.([15, 25]);
    setVal("");
    setDismissedTokens({});
    if (created) {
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
      const title = event?.detail?.title || "";
      handleOpenModal(title);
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

  // AI draft generation
  const handleGenerateAiDraft = async () => {
    if (!allowed(space, "draft", projectId)) return;
    const text = aiInputText.trim();
    if (!text) {
      toast("Zadej text pro návrh úkolu", "error");
      return;
    }

    setAiLoading(true);
    try {
      const todayDate = formatDateKey(startOfToday());
      const availableProjects = projects.filter(p => allowed(space, "draft", p.id)).map(p => p.name);
      const availableTags = tags.map(t => t.name);
      const existingTasks = (tasks || [])
        .filter(t => t.status !== "done" && t.status !== "deleted" && allowed(space, "draft", t.projectId))
        .map(t => ({ id: t.id, title: t.title }));

      const { data, error } = await invokeAiFunction("ai-task-assist", {
        body: {
          action: "draft_task",
          text,
          length: aiLength,
          todayDate,
          availableProjects,
          availableTags,
          existingTasks,
        }
      });

      if (error || data?.error) {
        const msg = data?.error || error?.message || String(error);
        if (msg.includes("non-2xx")) {
          toast("Chyba: AI služba není nasazená v Supabase (použij: supabase functions deploy ai-task-assist)", "error");
        } else if (msg.includes("Unauthorized") || error?.status === 401) {
          toast("Chyba přihlášení k AI službám.", "error");
        } else if (error?.status === 429 || msg.includes("Rate limit")) {
          toast("Příliš mnoho AI dotazů — zkus to za hodinu.", "error");
        } else {
          toast(`Chyba AI: ${msg || "neznámá chyba"}`, "error");
        }
        return;
      }

      const raw = data?.result ?? "";
      if (!raw) {
        toast("AI neposkytlo žádný návrh.", "error");
        return;
      }

      localStorage.setItem("mt3:ai_tried", "1");
      window.dispatchEvent(new Event("mt3:ai_tried"));

      const parsed = parseAiJsonResult(raw);
      if (!parsed || typeof parsed !== "object") {
        toast("AI vrátilo neplatnou odpověď. Zkus to znovu.", "error");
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
        toast("AI nevrátilo žádné platné úkoly k vytvoření.", "error");
        return;
      }

      const mappedTasks = suggestedTasksArray.map(rawTask => {
        let matchedProjectId = null;
        if (rawTask.suggestedProject) {
          const matchedProj = projects.find(
            (p) => p.name.toLowerCase() === rawTask.suggestedProject.toLowerCase()
          );
          if (matchedProj) {
            matchedProjectId = matchedProj.id;
          }
        }

        const matchedTagIds = [];
        if (Array.isArray(rawTask.suggestedTags)) {
          rawTask.suggestedTags.forEach((name) => {
            const matchedTag = tags.find(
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

      setAiSuggestedTasks(mappedTasks);
      setAiExplanation(parsed.explanation || "");

      toast("Návrh vytvořen ✨", "success");
    } catch (err) {
      console.error("AI draft generation failed:", err);
      toast("Chyba při parsování návrhu z AI.", "error");
    } finally {
      setAiLoading(false);
    }
  };

  // Saves multiple parsed AI tasks or merges them with existing ones
  const handleSaveMultipleAiTasks = async () => {
    const selectedTasks = (aiSuggestedTasks || []).filter(t => t.selected);
    if (selectedTasks.length === 0) {
      toast("Vyber alespoň jeden úkol k uložení", "error");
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
          addTask({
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
        addTask({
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
    setModalOpen(false);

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
    toast(msg, "success");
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
    if (!title || aiSubtasksLoading || !allowed(space, "steps", projectId)) return;
    setAiSubtasksLoading(true);
    try {
      const { data, error } = await invokeAiFunction("ai-task-assist", {
        body: {
          action: "subtasks",
          task: {
            title,
            description: description.trim(),
          },
        },
      });
      if (error || data?.error) {
        const msg = data?.error || error?.message || String(error);
        if (msg.includes("non-2xx")) {
          toast("Chyba: AI služba není nasazená v Supabase", "error");
        } else if (error?.status === 429 || msg.includes("Rate limit")) {
          toast("Příliš mnoho AI dotazů — zkus to za hodinu.", "error");
        } else {
          toast(`Chyba AI: ${msg || "neznámá chyba"}`, "error");
        }
        return;
      }

      let items = data?.result;
      if (typeof items === "string") {
        const cleaned = items.replace(/^```[a-z]*\n?/i, "").replace(/```$/, "").trim();
        try {
          items = JSON.parse(cleaned);
        } catch {
          toast("AI vrátilo neplatný seznam podúkolů.", "error");
          return;
        }
      }
      if (!Array.isArray(items) || items.length === 0) {
        toast("AI nenavrhlo žádné podúkoly.", "warning");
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
      toast(`Chyba AI: ${err?.message || "neznámá chyba"}`, "error");
    } finally {
      setAiSubtasksLoading(false);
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

  // Saves the task and closes modal
  const handleCreate = async (openDetailAfter = false) => {
    const title = modalTitle.trim();
    if (!title) {
      toast("Název úkolu nesmí být prázdný", "error");
      return;
    }

    if(tagSubmitLock.current)return;
    tagSubmitLock.current=true;
    const payload={
      title,
      description: description.trim(),
      status,
      priority,
      projectId,
      dueDate: dueDate || null,
      remindAt: reminder || null,
      assigneeUserId: assignee,
      tagIds,
      subtasks: draftSubtasks,
    };
    let planned;
    try{planned=await prepareTagAssignment(payload);}finally{tagSubmitLock.current=false;}
    if(!planned)return;
    const tsk=addTask(planned);
    if(!tsk)return;
    navigator.vibrate?.([20, 30, 60]);

    setDraftSubtasks([]);
    setNewSubtaskText("");
    setModalOpen(false);

    if (openDetailAfter && tsk) {
      setTimeout(() => {
        setTaskDetail(tsk.id);
      }, 50);
    }
  };

  // Quick relative date setters
  const setRelativeDate = (days) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    setDueDate(`${yyyy}-${mm}-${dd}`);
  };

  const openNativeDatePicker = (event) => {
    try {
      event.currentTarget.showPicker?.();
    } catch {
      // Some browsers only allow the native picker from direct pointer input.
    }
  };

  // Quick project creator inside modal
  const handleCreateProject = (e) => {
    e.preventDefault();
    const name = newProjName.trim();
    if (!name) return;
    const p = addProject({ name, color: newProjColor });
    setProjectId(p.id);
    setNewProjName("");
    setNewProjOpen(false);
    toast("Projekt vytvořen", "success");
  };

  // Quick tag creator inside modal
  const handleCreateTag = (e) => {
    e.preventDefault();
    const name = newTagName.trim();
    if (!name) return;
    const tg = addTag({ name, color: newTagColor });
    setTagIds((prev) => [...prev, tg.id]);
    setNewTagName("");
    setNewTagOpen(false);
    toast("Tag vytvořen", "success");
  };

  // Toggle tag ID in local array
  const toggleTag = (id) => {
    setTagIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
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

  // Top 3 active projects + Inbox
  const quickProjects = [
    { id: null, name: "Inbox" },
    ...projects.filter((p) => p.status === "active").slice(0, 3)
  ];

  // Top 4 tags
  const quickTags = tags.slice(0, 4);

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
        <div
          className="modal-backdrop"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9999,
            display: "flex",
            alignItems: isMobile ? "flex-end" : "center",
            justifyContent: "center",
            padding: isMobile ? "env(safe-area-inset-top, 16px) 16px var(--safe-area-inset-bottom, 16px)" : 0,
            background: dk ? "rgba(10, 12, 18, 0.45)" : "rgba(15, 18, 28, 0.45)",
            backdropFilter: "blur(20px) saturate(180%)",
            WebkitBackdropFilter: "blur(20px) saturate(180%)",
            animation: "fadeIn .2s ease-out",
            overflow: "hidden",
          }}
          onClick={() => setModalOpen(false)}
        >
          <div
            className="pop modal-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Nový úkol"
            onKeyDownCapture={(event) => {
              if (event.key === "Escape" && !modalTitle.trim() && !description.trim() && !draftSubtasks.length && !showAiDraft && !aiSuggestedTasks && !newProjOpen && !newTagOpen && !templateOpen) {
                event.stopPropagation();
                setModalOpen(false);
              }
            }}
            style={{
              background: "var(--surface)",
              border: `1px solid ${dk ? "rgba(255, 255, 255, 0.08)" : "rgba(0, 0, 0, 0.08)"}`,
              borderRadius: isMobile ? 24 : 16,
              boxShadow: isMobile
                ? "0 18px 48px rgba(0,0,0,0.48)"
                : "0 18px 42px rgba(20, 28, 45, .10)",
              padding: isMobile ? "16px" : "24px 28px",
              width: "100%",
              maxWidth: isMobile ? 420 : 600,
              maxHeight: isMobile ? "calc(100svh - 32px - env(safe-area-inset-top, 0px) - var(--safe-area-inset-bottom, 0px))" : "90vh",
              overflowY: "auto",
              overscrollBehavior: "contain",
              display: "flex",
              flexDirection: "column",
              gap: isMobile ? 14 : 18,
              position: "relative"
            }}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && e.target.tagName !== "TEXTAREA" && e.target.tagName !== "BUTTON" && handleCreate(false)}
          >
            {/* Modal Header */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--accent)", fontWeight: 600, fontSize: 13, fontFamily: "var(--font-mono)", textTransform: "uppercase", letterSpacing: "0.08em" }}>
                <Icon name={aiSuggestedTasks ? "sparkles" : "check-square"} size={14} color="currentColor" strokeWidth={2.5} />
                {aiSuggestedTasks ? "AI Návrh úkolů ✨" : "Nový úkol"}
              </div>
              <button
                aria-label="Zavřít nový úkol"
                onClick={() => setModalOpen(false)}
                style={{
                  background: "none",
                  border: "none",
                  color: "var(--text-3)",
                  cursor: "pointer",
                  padding: 4,
                  display: "flex",
                  borderRadius: 6,
                  transition: "background .12s"
                }}
                onMouseEnter={(e) => e.currentTarget.style.background = dk ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.04)"}
                onMouseLeave={(e) => e.currentTarget.style.background = "none"}
              >
                <Icon name="x" size={16} color="currentColor" strokeWidth={2.5} />
              </button>
            </div>

            {aiSuggestedTasks ? (
              /* ================= AI SUGGESTIONS REVIEW PANEL ================= */
              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                {/* AI Explanation Banner */}
                {aiExplanation && (
                  <div
                    style={{
                      background: dk ? "rgba(139, 92, 246, 0.12)" : "rgba(139, 92, 246, 0.08)",
                      border: `1px solid ${dk ? "rgba(139, 92, 246, 0.25)" : "rgba(139, 92, 246, 0.18)"}`,
                      padding: "12px 14px",
                      borderRadius: 12,
                      color: dk ? "#c084fc" : "#6d28d9",
                      fontSize: 13,
                      lineHeight: "1.4",
                      display: "flex",
                      alignItems: "flex-start",
                      gap: 10,
                      boxShadow: "0 4px 12px rgba(139, 92, 246, 0.04)",
                      animation: "fadeIn .2s ease-out"
                    }}
                  >
                    <Icon name="sparkles" size={16} color="currentColor" strokeWidth={2.2} style={{ flexShrink: 0, marginTop: 1 }} />
                    <div>
                      <strong style={{ display: "block", marginBottom: 2, fontWeight: 600 }}>AI Analýza zadání</strong>
                      {aiExplanation}
                    </div>
                  </div>
                )}

                {/* Suggested Tasks Cards */}
                <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  {aiSuggestedTasks.map((t) => {
                    const hasDuplicate = !!t.duplicateOfTaskId;
                    return (
                      <div
                        key={t.id}
                        style={{
                          background: "var(--surface)",
                          border: `1.5px solid ${t.selected ? (dk ? "rgba(139, 92, 246, 0.3)" : "rgba(139, 92, 246, 0.2)") : "var(--border)"}`,
                          borderRadius: 14,
                          padding: 14,
                          opacity: t.selected ? 1 : 0.55,
                          transition: "all 0.2s ease-out",
                          display: "flex",
                          flexDirection: "column",
                          gap: 10,
                          boxShadow: t.selected ? "0 4px 16px rgba(139, 92, 246, 0.03)" : "none"
                        }}
                      >
                        {/* Card Header (Checkbox + Title Input) */}
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <button
                            type="button"
                            onClick={() => updateSuggestedTask(t.id, { selected: !t.selected })}
                            style={{
                              background: t.selected ? "var(--accent)" : "transparent",
                              border: `1.5px solid ${t.selected ? "var(--accent)" : "var(--text-3)"}`,
                              borderRadius: 6,
                              width: 20,
                              height: 20,
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              color: "#fff",
                              cursor: "pointer",
                              padding: 0,
                              flexShrink: 0
                            }}
                          >
                            {t.selected && <Icon name="check" size={12} color="#fff" strokeWidth={3} />}
                          </button>

                          <input
                            name="suggested-task-title" autoComplete="off"
                            value={t.title}
                            onChange={(e) => updateSuggestedTask(t.id, { title: e.target.value.slice(0, 200) })}
                            disabled={!t.selected}
                            placeholder="Název úkolu…"
                            maxLength={200}
                            style={{
                              fontSize: 14,
                              fontWeight: 600,
                              border: "none",
                              background: "transparent",
                              color: "var(--text)",
                              width: "100%",
                              outline: "none",
                              padding: "2px 0"
                            }}
                          />
                        </div>

                        {/* Card Body (Editable fields) */}
                        {t.selected && (
                          <div style={{ display: "flex", flexDirection: "column", gap: 8, paddingLeft: 30, animation: "fadeIn .15s ease-out" }}>
                            {/* Description */}
                            <textarea
                              name="suggested-task-description" autoComplete="off"
                              value={t.description}
                              onChange={(e) => updateSuggestedTask(t.id, { description: e.target.value })}
                              placeholder="Popis úkolu (volitelný)"
                              rows={2}
                              style={{
                                fontSize: 12.5,
                                padding: "6px 10px",
                                borderRadius: 8,
                                border: "1.5px solid var(--border)",
                                background: "var(--input)",
                                color: "var(--text)",
                                width: "100%",
                                outline: "none",
                                resize: "vertical",
                                fontFamily: "inherit"
                              }}
                            />

                            {/* Dropdowns row */}
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                              {/* Project dropdown */}
                              <div>
                                <label style={{ fontSize: 10, fontWeight: 600, color: "var(--text-3)", display: "block", marginBottom: 3, textTransform: "uppercase", letterSpacing: "0.02em" }}>Projekt</label>
                                <select
                                  value={t.projectId || ""}
                                  onChange={(e) => updateSuggestedTask(t.id, { projectId: e.target.value ? e.target.value : null })}
                                  style={{
                                    width: "100%",
                                    padding: "5px 8px",
                                    borderRadius: 6,
                                    fontSize: 12,
                                    border: "1px solid var(--border)",
                                    background: "var(--input)",
                                    color: "var(--text-2)",
                                    outline: "none",
                                    cursor: "pointer"
                                  }}
                                >
                                  <option value="">Inbox</option>
                                  {projects
                                    .filter(p => p.status === "active")
                                    .map(p => (
                                      <option key={p.id} value={p.id}>{p.name}</option>
                                    ))
                                  }
                                </select>
                              </div>

                              {/* Priority dropdown */}
                              <div>
                                <label style={{ fontSize: 10, fontWeight: 600, color: "var(--text-3)", display: "block", marginBottom: 3, textTransform: "uppercase", letterSpacing: "0.02em" }}>Priorita</label>
                                <select
                                  value={t.priority || ""}
                                  onChange={(e) => updateSuggestedTask(t.id, { priority: e.target.value ? e.target.value : null })}
                                  style={{
                                    width: "100%",
                                    padding: "5px 8px",
                                    borderRadius: 6,
                                    fontSize: 12,
                                    border: "1px solid var(--border)",
                                    background: "var(--input)",
                                    color: "var(--text-2)",
                                    outline: "none",
                                    cursor: "pointer"
                                  }}
                                >
                                  <option value="">Žádná</option>
                                  <option value="low">Nízká 🟢</option>
                                  <option value="medium">Střední 🟡</option>
                                  <option value="high">Vysoká 🔴</option>
                                </select>
                              </div>
                            </div>

                            {/* Due Date row */}
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginTop: 2 }}>
                              <span style={{ fontSize: 11.5, color: "var(--text-3)" }}>Termín splnění:</span>
                              <input
                                type="date"
                                value={t.dueDate || ""}
                                onChange={(e) => updateSuggestedTask(t.id, { dueDate: e.target.value })}
                                style={{
                                  padding: "4px 8px",
                                  borderRadius: 6,
                                  border: "1px solid var(--border)",
                                  background: "var(--input)",
                                  color: "var(--text)",
                                  fontSize: 12,
                                  outline: "none",
                                  cursor: "pointer"
                                }}
                              />
                            </div>

                            {/* Duplicate Warning & Choices */}
                            {hasDuplicate && (
                              <div
                                style={{
                                  background: dk ? "rgba(245, 158, 11, 0.1)" : "rgba(245, 158, 11, 0.05)",
                                  border: `1px solid ${dk ? "rgba(245, 158, 11, 0.22)" : "rgba(245, 158, 11, 0.15)"}`,
                                  borderRadius: 10,
                                  padding: "10px",
                                  marginTop: 4,
                                  display: "flex",
                                  flexDirection: "column",
                                  gap: 6
                                }}
                              >
                                <div style={{ display: "flex", alignItems: "center", gap: 6, color: dk ? "#fbbf24" : "#b45309", fontSize: 11.5, fontWeight: 600 }}>
                                  <Icon name="alert-triangle" size={13} color="currentColor" />
                                  <span>Nalezen podobný otevřený úkol:</span>
                                </div>
                                <div style={{ fontSize: 11, color: "var(--text-2)", paddingLeft: 19, fontStyle: "italic", marginBottom: 2 }}>
                                  "{t.duplicateOfTaskTitle}"
                                </div>

                                <div style={{ display: "flex", gap: 4, background: "var(--border)", padding: 2, borderRadius: 8 }}>
                                  <button
                                    type="button"
                                    onClick={() => updateSuggestedTask(t.id, { action: "merge" })}
                                    style={{
                                      flex: 1,
                                      padding: "5px 4px",
                                      borderRadius: 6,
                                      fontSize: 10.5,
                                      fontWeight: 700,
                                      border: "none",
                                      background: t.action === "merge" ? "var(--surface)" : "transparent",
                                      color: t.action === "merge" ? (dk ? "#fbbf24" : "#b45309") : "var(--text-3)",
                                      cursor: "pointer",
                                      transition: "all .12s",
                                      display: "flex",
                                      alignItems: "center",
                                      justifyContent: "center",
                                      gap: 3
                                    }}
                                  >
                                    <Icon name="git-merge" size={10} color="currentColor" />
                                    Sloučit
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => updateSuggestedTask(t.id, { action: "create" })}
                                    style={{
                                      flex: 1,
                                      padding: "5px 4px",
                                      borderRadius: 6,
                                      fontSize: 10.5,
                                      fontWeight: 700,
                                      border: "none",
                                      background: t.action === "create" ? "var(--surface)" : "transparent",
                                      color: t.action === "create" ? "var(--accent)" : "var(--text-3)",
                                      cursor: "pointer",
                                      transition: "all .12s",
                                      display: "flex",
                                      alignItems: "center",
                                      justifyContent: "center",
                                      gap: 3
                                    }}
                                  >
                                    <Icon name="plus" size={10} color="currentColor" />
                                    Nový
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => updateSuggestedTask(t.id, { action: "skip" })}
                                    style={{
                                      flex: 1,
                                      padding: "5px 4px",
                                      borderRadius: 6,
                                      fontSize: 10.5,
                                      fontWeight: 700,
                                      border: "none",
                                      background: t.action === "skip" ? "var(--surface)" : "transparent",
                                      color: t.action === "skip" ? "var(--text-3)" : "var(--text-3)",
                                      cursor: "pointer",
                                      transition: "all .12s",
                                      display: "flex",
                                      alignItems: "center",
                                      justifyContent: "center",
                                      gap: 3
                                    }}
                                  >
                                    <Icon name="x" size={10} color="currentColor" />
                                    Přeskočit
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              /* ================= STANDARD MANUAL INPUTS ================= */
              <>
                {workspacePilot && space.features.templates && space.templates.length > 0 && <div style={{display:"grid",gap:7}}>
                  <button type="button" className="btn btn--secondary" aria-expanded={templateOpen} onClick={()=>setTemplateOpen(v=>!v)}><Icon name="clipboard" size={15}/> Použít šablonu <Icon name={templateOpen?"chevron-up":"chevron-down"} size={14}/></button>
                  {templateOpen && <div style={{display:"grid",gap:5,padding:8,borderRadius:12,border:"1px solid var(--border-soft)",background:"var(--surface)"}}>{space.templates.map(template=><button type="button" key={template.id} className="btn" style={{display:"flex",justifyContent:"space-between",gap:8,textAlign:"left",padding:"10px 12px"}} onClick={()=>applyTaskTemplate(template)}><span>{template.title}</span><small>{template.steps.length} podúkolů</small></button>)}</div>}
                </div>}
                {/* Task Title Input */}
                <div style={{ display: "flex", flexDirection: "column" }}>
                  <input
                    name="task-title" autoComplete="off"
                    autoFocus={!isMobile}
                    value={modalTitle}
                    onChange={(e) => setModalTitle(e.target.value)}
                    placeholder="Co je třeba udělat?"
                    style={{
                      fontSize: isMobile ? 16 : 17,
                      fontWeight: 600,
                      padding: isMobile ? "11px 12px" : "12px 14px",
                      borderRadius: 10,
                      border: "1.5px solid var(--border)",
                      background: "var(--input)",
                      color: "var(--text)",
                      width: "100%",
                      outline: "none",
                      boxShadow: dk ? "inset 0 1px 2px rgba(0,0,0,0.2)" : "inset 0 1px 2px rgba(0,0,0,0.03)",
                      transition: "border-color .15s"
                    }}
                    onFocus={(e) => e.target.style.borderColor = "var(--accent)"}
                    onBlur={(e) => e.target.style.borderColor = "var(--border)"}
                  />
                </div>

                {/* AI Draft Section */}
                {!allowed(space, "draft", projectId) && <small>Návrhy AI jsou vypnuté v předvolbách prostoru.</small>}
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <button
                    type="button"
                    disabled={!showAiDraft && !allowed(space, "draft", projectId)}
                    onClick={() => setShowAiDraft(!showAiDraft)}
                    style={{
                      background: showAiDraft ? "var(--accent-soft)" : "transparent",
                      border: `1.5px dashed ${showAiDraft ? "var(--accent)" : "var(--border)"}`,
                      borderRadius: 10,
                      padding: "10px 14px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 8,
                      color: showAiDraft ? "var(--accent)" : "var(--text-2)",
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: "pointer",
                      width: "100%",
                      transition: "all 0.15s ease",
                      outline: "none",
                    }}
                  >
                    <Icon name="zap" size={14} color="currentColor" strokeWidth={2} />
                    {showAiDraft ? "Zavřít AI návrh" : "Návrh pomocí AI ✨"}
                  </button>

                  {showAiDraft && (
                    <div
                      style={{
                        background: "var(--bg-2)",
                        border: "1px solid var(--border)",
                        borderRadius: 12,
                        padding: "14px",
                        display: "flex",
                        flexDirection: "column",
                        gap: 12,
                        animation: "fadeIn .2s ease-out",
                        boxShadow: "inset 0 1px 2px rgba(0,0,0,0.02)"
                      }}
                    >
                      <SectionLabel>
                        Napište, co je potřeba udělat (AI navrhne parametry)
                      </SectionLabel>

                      <textarea
                        name="ai-task-input" autoComplete="off"
                        value={aiInputText}
                        onChange={(e) => setAiInputText(e.target.value)}
                        placeholder="Napiš zadání nebo vlož celý e-mail… AI navrhne projekt, tagy, prioritu, termín, lidi, čekání i podúkoly."
                        rows={3}
                        style={{
                          fontSize: 13,
                          padding: "10px 12px",
                          borderRadius: 8,
                          border: "1.5px solid var(--border)",
                          background: "var(--input)",
                          color: "var(--text)",
                          width: "100%",
                          outline: "none",
                          resize: "vertical",
                          fontFamily: "inherit",
                          boxShadow: dk ? "inset 0 1px 2px rgba(0,0,0,0.2)" : "inset 0 1px 2px rgba(0,0,0,0.03)",
                          transition: "border-color .15s"
                        }}
                        onFocus={(e) => e.target.style.borderColor = "var(--accent)"}
                        onBlur={(e) => e.target.style.borderColor = "var(--border)"}
                      />

                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                        {/* Length toggler */}
                        <div style={{ display: "flex", gap: 4, background: "var(--border)", padding: 3, borderRadius: 8 }}>
                          <button
                            type="button"
                            onClick={() => setAiLength("short")}
                            style={{
                              padding: "5px 12px",
                              borderRadius: 6,
                              fontSize: 11.5,
                              fontWeight: 600,
                              border: "none",
                              background: aiLength === "short" ? "var(--surface)" : "transparent",
                              color: aiLength === "short" ? "var(--text)" : "var(--text-3)",
                              cursor: "pointer",
                              transition: "all .12s"
                            }}
                          >
                            Kratší
                          </button>
                          <button
                            type="button"
                            onClick={() => setAiLength("long")}
                            style={{
                              padding: "5px 12px",
                              borderRadius: 6,
                              fontSize: 11.5,
                              fontWeight: 600,
                              border: "none",
                              background: aiLength === "long" ? "var(--surface)" : "transparent",
                              color: aiLength === "long" ? "var(--text)" : "var(--text-3)",
                              cursor: "pointer",
                              transition: "all .12s"
                            }}
                          >
                            Delší
                          </button>
                        </div>

                        {/* Generate button */}
                        <button
                          type="button"
                          onClick={handleGenerateAiDraft}
                          disabled={aiLoading || !allowed(space, "draft", projectId)}
                          style={{
                            padding: "8px 16px",
                            borderRadius: 8,
                            fontSize: 12.5,
                            fontWeight: 700,
                            border: "none",
                            background: "var(--accent)",
                            color: "#fff",
                            cursor: aiLoading ? "not-allowed" : "pointer",
                            boxShadow: "0 4px 10px var(--accent-glow)",
                            display: "flex",
                            alignItems: "center",
                            gap: 6,
                            opacity: aiLoading ? 0.7 : 1,
                            transition: "all .15s"
                          }}
                        >
                          {aiLoading ? (
                            <>
                              <div className="spinner" style={{ width: 12, height: 12, border: "2px solid rgba(255,255,255,0.3)", borderTopColor: "#fff", borderRadius: "50%", animation: "spin 0.6s linear infinite" }} />
                              Navrhuji...
                            </>
                          ) : (
                            <>
                              <Icon name="zap" size={12} color="currentColor" strokeWidth={2.5} />
                              Generovat
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Description Input */}
                <div style={{ display: "flex", flexDirection: "column" }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                    <SectionLabel>
                      Popis úkolu (volitelný)
                    </SectionLabel>
                    {!description && (
                      <button
                        type="button"
                        onClick={() => setDescription(" ")}
                        style={{ background: "none", border: "none", color: "var(--accent)", fontSize: 11, fontWeight: 600, cursor: "pointer" }}
                      >
                        + Přidat popis
                      </button>
                    )}
                  </div>
                  {(description || description === " ") && (
                    <textarea
                      name="task-description" autoComplete="off"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Zadej podrobnosti k úkolu..."
                      rows={description.split('\n').length > 5 ? 6 : 3}
                      style={{
                        fontSize: 13,
                        padding: "10px 12px",
                        borderRadius: 10,
                        border: "1.5px solid var(--border)",
                        background: "var(--input)",
                        color: "var(--text)",
                        width: "100%",
                        outline: "none",
                        resize: "vertical",
                        fontFamily: "inherit",
                        boxShadow: dk ? "inset 0 1px 2px rgba(0,0,0,0.2)" : "inset 0 1px 2px rgba(0,0,0,0.03)",
                        transition: "border-color .15s"
                      }}
                      onFocus={(e) => e.target.style.borderColor = "var(--accent)"}
                      onBlur={(e) => e.target.style.borderColor = "var(--border)"}
                    />
                  )}
                </div>

                {/* Subtasks Input + 1-click AI breakdown */}
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                    <SectionLabel>
                      Podúkoly (volitelné){draftSubtasks.length > 0 ? ` · ${draftSubtasks.length}` : ""}
                    </SectionLabel>
                    <button
                      type="button"
                      onClick={handleAiSubtasks}
                      disabled={!modalTitle.trim() || aiSubtasksLoading || !allowed(space, "steps", projectId)}
                      title={allowed(space, "steps", projectId) ? undefined : "Vypnuto v předvolbách prostoru"}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        background: "none",
                        border: "none",
                        color: !modalTitle.trim() || aiSubtasksLoading ? "var(--text-3)" : "var(--accent)",
                        fontSize: 11,
                        fontWeight: 600,
                        cursor: !modalTitle.trim() || aiSubtasksLoading ? "default" : "pointer",
                      }}
                    >
                      <Icon name="sparkles" size={12} color="currentColor" />
                      {aiSubtasksLoading ? "Navrhuji..." : "AI rozpad na podúkoly"}
                    </button>
                  </div>

                  {draftSubtasks.length > 0 && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                      {draftSubtasks.map((sub) => (
                        <div
                          key={sub.id}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 8,
                            padding: "6px 10px",
                            borderRadius: 8,
                            border: "1px solid var(--border)",
                            background: "var(--input)",
                            fontSize: 12.5,
                            color: "var(--text)",
                          }}
                        >
                          <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>{sub.text}</span>
                          <button
                            type="button"
                            onClick={() => handleRemoveDraftSubtask(sub.id)}
                            title="Odebrat podúkol"
                            style={{
                              background: "none",
                              border: "none",
                              color: "var(--text-3)",
                              fontSize: 14,
                              lineHeight: 1,
                              cursor: "pointer",
                              padding: "0 4px",
                            }}
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <div style={{ display: "flex", gap: 6 }}>
                    <input
                      type="text"
                      value={newSubtaskText}
                      onChange={(e) => setNewSubtaskText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddDraftSubtask();
                        }
                      }}
                      placeholder="Přidat podúkol ručně (Enter)..."
                      style={{
                        flex: 1,
                        fontSize: 12.5,
                        padding: "7px 10px",
                        borderRadius: 8,
                        border: "1px solid var(--border)",
                        background: "var(--input)",
                        color: "var(--text)",
                        outline: "none",
                      }}
                    />
                    <button
                      type="button"
                      onClick={handleAddDraftSubtask}
                      disabled={!newSubtaskText.trim()}
                      style={{
                        padding: "7px 11px",
                        borderRadius: 8,
                        border: "1px solid var(--border)",
                        background: "var(--input)",
                        color: newSubtaskText.trim() ? "var(--text)" : "var(--text-3)",
                        fontSize: 12.5,
                        fontWeight: 600,
                        cursor: newSubtaskText.trim() ? "pointer" : "default",
                      }}
                    >
                      +
                    </button>
                  </div>
                </div>

                {/* SECTION 1: Základní nastavení (Status, Priorita) */}
                <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: isMobile ? 12 : 20 }}>
                  {/* Status Section */}
                  <div>
                    <SectionLabel style={{ marginBottom: 6 }}>
                      Status
                    </SectionLabel>
                    <div style={{
                      display: isMobile ? "grid" : "flex",
                      gridTemplateColumns: isMobile ? "repeat(2, minmax(0, 1fr))" : undefined,
                      flexDirection: isMobile ? undefined : "column",
                      flexWrap: isMobile ? undefined : "wrap",
                      gap: isMobile ? 6 : 4
                    }}>
                      {Object.entries(STATUSES).map(([k, v]) => {
                        const isActive = status === k;
                        return (
                          <button
                            key={k}
                            onClick={() => setStatus(k)}
                            style={{
                              padding: isMobile ? "8px 10px" : "8px 12px",
                              borderRadius: 8,
                              fontSize: 12.5,
                              fontWeight: 600,
                              border: `1.5px solid ${isActive ? v.color : "var(--border)"}`,
                              background: isActive ? v.bg : "transparent",
                              color: isActive ? v.color : "var(--text-2)",
                              display: "flex",
                              alignItems: "center",
                              gap: 6,
                              cursor: "pointer",
                              textAlign: "left",
                              transition: "all .12s",
                              justifyContent: isMobile ? "center" : undefined,
                              flex: isMobile ? undefined : undefined,
                              minHeight: 40,
                            }}
                          >
                            <Icon name={v.icon} size={13} color="currentColor" strokeWidth={2} />
                            {v.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Priority Section */}
                  <div>
                    <SectionLabel style={{ marginBottom: 6 }}>
                      Priorita
                    </SectionLabel>
                    <div style={{
                      display: isMobile ? "grid" : "flex",
                      gridTemplateColumns: isMobile ? "repeat(2, minmax(0, 1fr))" : undefined,
                      flexDirection: isMobile ? undefined : "column",
                      gap: isMobile ? 6 : 4
                    }}>
                      {/* Option: Žádná priorita */}
                      <button
                        onClick={() => setPriority(null)}
                        style={{
                          padding: isMobile ? "8px 8px" : "8px 12px",
                          borderRadius: 8,
                          fontSize: 12.5,
                          fontWeight: 600,
                          border: `1.5px solid ${priority === null ? "var(--text-3)" : "var(--border)"}`,
                          background: priority === null ? (dk ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.04)") : "transparent",
                          color: priority === null ? "var(--text)" : "var(--text-2)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: isMobile ? "center" : undefined,
                          gap: 8,
                          cursor: "pointer",
                          textAlign: "left",
                          transition: "all .12s"
                        }}
                      >
                        <Icon name="circle" size={13} color="currentColor" strokeWidth={1.5} opacity={0.3} />
                        Žádná priorita
                      </button>

                      {Object.entries(PRIORITIES).map(([k, v]) => {
                        const isActive = priority === k;
                        return (
                          <button
                            key={k}
                            onClick={() => setPriority(k)}
                            style={{
                              padding: isMobile ? "8px 8px" : "8px 12px",
                              borderRadius: 8,
                              fontSize: 12.5,
                              fontWeight: 600,
                              border: `1.5px solid ${isActive ? v.color : "var(--border)"}`,
                              background: isActive ? v.bg : "transparent",
                              color: isActive ? v.color : "var(--text-2)",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: isMobile ? "center" : undefined,
                              gap: 8,
                              cursor: "pointer",
                              textAlign: "left",
                              transition: "all .12s"
                            }}
                          >
                            <Icon name={v.icon} size={13} color="currentColor" strokeWidth={2.5} />
                            {v.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* SECTION 2: Projekt & Termín */}
                <div style={{ borderTop: "1px solid var(--border)", paddingTop: 16, display: "flex", flexDirection: "column", gap: 14 }}>
                  {/* Project Line */}
                  <div>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                      <SectionLabel>
                        Projekt
                      </SectionLabel>
                      {!newProjOpen && (
                        <button
                          onClick={() => setNewProjOpen(true)}
                          style={{ background: "none", border: "none", color: "var(--accent)", fontSize: 11, fontWeight: 600, display: "flex", alignItems: "center", gap: 4, cursor: "pointer" }}
                        >
                          <Icon name="plus" size={10} color="currentColor" strokeWidth={2.5} /> Nový projekt
                        </button>
                      )}
                    </div>

                    {/* Inline New Project Form inside modal */}
                    {newProjOpen ? (
                      <form
                        onSubmit={handleCreateProject}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          background: "var(--bg-2)",
                          border: "1px solid var(--border)",
                          padding: "6px 10px",
                          borderRadius: 8,
                          marginBottom: 8,
                          animation: "fadeIn .15s ease-out"
                        }}
                      >
                        <input
                          name="new-project-name" autoComplete="off"
                          autoFocus
                          placeholder="Název nového projektu…"
                          value={newProjName}
                          onChange={(e) => setNewProjName(e.target.value)}
                          style={{
                            flex: 1,
                            background: "none",
                            border: "none",
                            outline: "none",
                            fontSize: 12.5,
                            color: "var(--text)"
                          }}
                        />
                        <input
                          type="color"
                          value={newProjColor}
                          onChange={(e) => setNewProjColor(e.target.value)}
                          style={{
                            width: 22,
                            height: 22,
                            border: "none",
                            padding: 0,
                            borderRadius: 4,
                            background: "none",
                            cursor: "pointer"
                          }}
                        />
                        <button type="submit" style={{ padding: "4px 10px", borderRadius: 5, border: "none", background: "var(--accent)", color: "#fff", fontSize: 11, fontWeight: 600, cursor: "pointer" }}>
                          Vytvořit
                        </button>
                        <button type="button" onClick={() => setNewProjOpen(false)} style={{ padding: "4px 8px", borderRadius: 5, border: "1px solid var(--border)", background: "transparent", color: "var(--text-2)", fontSize: 11, cursor: "pointer" }}>
                          Zrušit
                        </button>
                      </form>
                    ) : null}

                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                      {quickProjects.map((p) => {
                        const isActive = projectId === p.id;
                        return (
                          <button
                            key={p.id ?? "inbox"}
                            onClick={() => setProjectId(p.id)}
                            style={{
                              padding: "5px 12px",
                              borderRadius: 8,
                              fontSize: 12,
                              fontWeight: 500,
                              border: `1.5px solid ${isActive ? "var(--accent)" : "var(--border)"}`,
                              background: isActive ? "var(--accent-soft)" : "transparent",
                              color: isActive ? "var(--accent)" : "var(--text-2)",
                              cursor: "pointer",
                              transition: "all .12s"
                            }}
                          >
                            {p.name}
                          </button>
                        );
                      })}

                      {workspacePilot && projectId && <button type="button" className="btn" onClick={()=>setProjectId(null)}>Bez projektu</button>}
                      {/* Dropdown for remaining projects */}
                      {projects.filter((p) => p.status === "active").length > 3 && (
                        <select
                          value={projectId || ""}
                          onChange={(e) => {
                            const val = e.target.value;
                            setProjectId(val === "" ? null : val);
                          }}
                          style={{
                            padding: "4px 10px",
                            borderRadius: 8,
                            fontSize: 12,
                            fontWeight: 500,
                            border: `1.5px solid ${!quickProjects.map(x=>x.id).includes(projectId) ? "var(--accent)" : "var(--border)"}`,
                            background: !quickProjects.map(x=>x.id).includes(projectId) ? "var(--accent-soft)" : "var(--input)",
                            color: !quickProjects.map(x=>x.id).includes(projectId) ? "var(--accent)" : "var(--text-2)",
                            outline: "none",
                            cursor: "pointer"
                          }}
                        >
                          <option value="">Ostatní projekty...</option>
                          {projects
                            .filter((p) => p.status === "active" && !quickProjects.map((x) => x.id).includes(p.id))
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                        </select>
                      )}
                    </div>
                  </div>

                  {workspacePilot && (assignee || reminder) && (
                    <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
                      {assignee && <button type="button" className="btn" onClick={()=>setAssignee(null)}>Řeší {assignee===userId?"já":workspaceMembers.find(m=>m.userId===assignee)?.displayName || "člen týmu"} ×</button>}
                      {reminder && <button type="button" className="btn" onClick={()=>{setAutoReminder(false);setRemindAt(null)}}>Připomenout {new Date(reminder).toLocaleString("cs-CZ",{day:"numeric",month:"numeric",hour:"2-digit",minute:"2-digit"})} ×</button>}
                    </div>
                  )}
                  {/* Termín / Due Date */}
                  <div>
                    <SectionLabel style={{ marginBottom: 6 }}>
                      Termín
                    </SectionLabel>
                    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                      <input
                        type="date"
                        value={dueDate}
                        onChange={(e) => setDueDate(e.target.value)}
                        onClick={openNativeDatePicker}
                        onFocus={openNativeDatePicker}
                        style={{
                          padding: "6px 12px",
                          borderRadius: 8,
                          border: `1.5px solid ${dueDate ? "var(--accent)" : "var(--border)"}`,
                          background: dueDate ? "var(--accent-soft)" : "var(--input)",
                          color: dueDate ? "var(--accent)" : "var(--text)",
                          fontSize: 12,
                          outline: "none",
                          fontWeight: 500,
                          cursor: "pointer"
                        }}
                      />
                      <button
                        onClick={() => setRelativeDate(0)}
                        style={{ padding: "6px 12px", borderRadius: 8, fontSize: 12, border: "1.5px solid var(--border)", background: "transparent", color: "var(--text-2)", cursor: "pointer", transition: "background .12s" }}
                        onMouseEnter={(e) => e.currentTarget.style.background = dk ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.04)"}
                        onMouseLeave={(e) => e.currentTarget.style.background = "transparent"}
                      >
                        Dnes
                      </button>
                      <button
                        onClick={() => setRelativeDate(1)}
                        style={{ padding: "6px 12px", borderRadius: 8, fontSize: 12, border: "1.5px solid var(--border)", background: "transparent", color: "var(--text-2)", cursor: "pointer", transition: "background .12s" }}
                        onMouseEnter={(e) => e.currentTarget.style.background = dk ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.04)"}
                        onMouseLeave={(e) => e.currentTarget.style.background = "transparent"}
                      >
                        Zítra
                      </button>
                      {dueDate && (
                        <button
                          onClick={() => setDueDate("")}
                          style={{ padding: "6px 12px", borderRadius: 8, fontSize: 12, border: "none", background: "transparent", color: "#ef4444", cursor: "pointer" }}
                        >
                          Smazat
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Tagy / Tags */}
                  <div>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                      <SectionLabel>
                        Tagy
                      </SectionLabel>
                      {!newTagOpen && (
                        <button
                          onClick={() => setNewTagOpen(true)}
                          style={{ background: "none", border: "none", color: "var(--accent)", fontSize: 11, fontWeight: 600, display: "flex", alignItems: "center", gap: 4, cursor: "pointer" }}
                        >
                          <Icon name="plus" size={10} color="currentColor" strokeWidth={2.5} /> Nový tag
                        </button>
                      )}
                    </div>

                    {/* Inline New Tag Form inside modal */}
                    {newTagOpen ? (
                      <form
                        onSubmit={handleCreateTag}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          background: "var(--bg-2)",
                          border: "1px solid var(--border)",
                          padding: "6px 10px",
                          borderRadius: 8,
                          marginBottom: 8,
                          animation: "fadeIn .15s ease-out"
                        }}
                      >
                        <input
                          name="new-tag-name" autoComplete="off"
                          autoFocus
                          placeholder="Název nového tagu…"
                          value={newTagName}
                          onChange={(e) => setNewTagName(e.target.value)}
                          style={{
                            flex: 1,
                            background: "none",
                            border: "none",
                            outline: "none",
                            fontSize: 12.5,
                            color: "var(--text)"
                          }}
                        />
                        <input
                          type="color"
                          value={newTagColor}
                          onChange={(e) => setNewTagColor(e.target.value)}
                          style={{
                            width: 22,
                            height: 22,
                            border: "none",
                            padding: 0,
                            borderRadius: 4,
                            background: "none",
                            cursor: "pointer"
                          }}
                        />
                        <button type="submit" style={{ padding: "4px 10px", borderRadius: 5, border: "none", background: "var(--accent)", color: "#fff", fontSize: 11, fontWeight: 600, cursor: "pointer" }}>
                          Vytvořit
                        </button>
                        <button type="button" onClick={() => setNewTagOpen(false)} style={{ padding: "4px 8px", borderRadius: 5, border: "1px solid var(--border)", background: "transparent", color: "var(--text-2)", fontSize: 11, cursor: "pointer" }}>
                          Zrušit
                        </button>
                      </form>
                    ) : null}

                    <div style={{ display: "flex", gap: 5, flexWrap: "wrap", alignItems: "center" }}>
                      {quickTags.map((tg) => {
                        const active = tagIds.includes(tg.id);
                        return (
                          <button
                            key={tg.id}
                            onClick={() => toggleTag(tg.id)}
                            style={{
                              padding: "4px 10px",
                              borderRadius: 8,
                              fontSize: 12,
                              fontWeight: 600,
                              border: `1.5px solid ${active ? tg.color : "var(--border)"}`,
                              background: active ? tg.color + "18" : "transparent",
                              color: active ? tg.color : "var(--text-2)",
                              cursor: "pointer",
                              transition: "all .12s"
                            }}
                          >
                            {tg.name}
                          </button>
                        );
                      })}

                      {/* Dropdown for remaining tags */}
                      {tags.length > 4 && (
                        <select
                          value=""
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val) toggleTag(val);
                          }}
                          style={{
                            padding: "4px 10px",
                            borderRadius: 8,
                            fontSize: 12,
                            fontWeight: 500,
                            border: `1.5px solid ${tagIds.some(id => !quickTags.map(x=>x.id).includes(id)) ? "var(--accent)" : "var(--border)"}`,
                            background: tagIds.some(id => !quickTags.map(x=>x.id).includes(id)) ? "var(--accent-soft)" : "var(--input)",
                            color: tagIds.some(id => !quickTags.map(x=>x.id).includes(id)) ? "var(--accent)" : "var(--text-2)",
                            outline: "none",
                            cursor: "pointer"
                          }}
                        >
                          <option value="">Ostatní tagy...</option>
                          {tags
                            .filter((tg) => !quickTags.map((x) => x.id).includes(tg.id))
                            .map((tg) => (
                              <option key={tg.id} value={tg.id} style={{ color: tg.color }}>
                                {tagIds.includes(tg.id) ? `✓ ${tg.name}` : tg.name}
                              </option>
                            ))}
                        </select>
                      )}
                    </div>
                  </div>
                </div>
              </>
            )}

            {/* MODAL FOOTER ACTIONS */}
            <div
              style={{
                display: "flex",
                flexDirection: isMobile ? "column" : "row",
                alignItems: isMobile ? "stretch" : "center",
                justifyContent: "space-between",
                borderTop: "1px solid var(--border)",
                paddingTop: 16,
                marginTop: 6,
                gap: isMobile ? 10 : 0,
              }}
            >
              {aiSuggestedTasks ? (
                /* Footer actions for AI suggested review mode */
                <>
                  {/* Primary submit action on mobile (gradient indigo-purple) */}
                  <button
                    onClick={handleSaveMultipleAiTasks}
                    className="btn-press"
                    style={{
                      padding: "13px 22px",
                      borderRadius: 12,
                      fontSize: 14,
                      fontWeight: 700,
                      border: "none",
                      background: "linear-gradient(135deg, var(--accent), #7c3aed)",
                      color: "#fff",
                      cursor: "pointer",
                      boxShadow: "0 4px 14px rgba(124, 58, 237, 0.4)",
                      display: isMobile ? "block" : "none",
                      width: "100%",
                    }}
                  >
                    Uložit úkoly ✨
                  </button>

                  <button
                    onClick={() => { setAiSuggestedTasks(null); setAiExplanation(""); }}
                    style={{
                      padding: "8px 16px",
                      borderRadius: 10,
                      fontSize: 12.5,
                      fontWeight: 600,
                      border: "1.5px solid var(--border)",
                      background: "transparent",
                      color: "var(--text-2)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 6,
                      cursor: "pointer",
                      transition: "all .12s",
                      width: isMobile ? "100%" : undefined,
                    }}
                  >
                    <Icon name="arrow-left" size={13} color="currentColor" strokeWidth={2.5} />
                    Zrušit návrh
                  </button>

                  {!isMobile && (
                    <button
                      onClick={handleSaveMultipleAiTasks}
                      className="btn-press"
                      style={{
                        padding: "10px 22px",
                        borderRadius: 10,
                        fontSize: 13,
                        fontWeight: 600,
                        border: "none",
                        background: "linear-gradient(135deg, var(--accent), #7c3aed)",
                        color: "#fff",
                        cursor: "pointer",
                        boxShadow: "0 4px 14px rgba(124, 58, 237, 0.3)",
                        transition: "all .15s"
                      }}
                      onMouseEnter={(e) => e.currentTarget.style.transform = "translateY(-1px)"}
                      onMouseLeave={(e) => e.currentTarget.style.transform = "translateY(0)"}
                    >
                      Uložit úkoly ✨
                    </button>
                  )}
                </>
              ) : (
                /* Footer actions for standard mode */
                <>
                  <button
                    onClick={() => handleCreate(false)}
                    className="btn-press"
                    style={{
                      padding: "13px 22px",
                      borderRadius: 12,
                      fontSize: 14,
                      fontWeight: 700,
                      border: "none",
                      background: "var(--accent)",
                      color: "#fff",
                      cursor: "pointer",
                      boxShadow: "0 4px 14px var(--accent-glow)",
                      display: isMobile ? "block" : "none",
                      width: "100%",
                    }}
                  >
                    Založit úkol
                  </button>

                  <button
                    onClick={() => handleCreate(true)}
                    style={{
                      padding: "8px 16px",
                      borderRadius: 10,
                      fontSize: 12.5,
                      fontWeight: 600,
                      border: "1.5px solid var(--border)",
                      background: "transparent",
                      color: "var(--text-2)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: isMobile ? "center" : undefined,
                      gap: 6,
                      cursor: "pointer",
                      transition: "all .12s",
                      width: isMobile ? "100%" : undefined,
                    }}
                  >
                    Další možnosti
                    <Icon name="arrow-right" size={13} color="currentColor" strokeWidth={2.5} />
                  </button>

                  {!isMobile && (
                    <div style={{ display: "flex", gap: 10 }}>
                      <button
                        onClick={() => setModalOpen(false)}
                        style={{
                          padding: "8px 16px",
                          borderRadius: 10,
                          fontSize: 12.5,
                          fontWeight: 600,
                          border: "none",
                          background: "transparent",
                          color: "var(--text-3)",
                          cursor: "pointer",
                          transition: "color .12s"
                        }}
                      >
                        Zrušit
                      </button>
                      <button
                        onClick={() => handleCreate(false)}
                        className="btn-press"
                        style={{
                          padding: "10px 22px",
                          borderRadius: 10,
                          fontSize: 13,
                          fontWeight: 600,
                          border: "none",
                          background: "var(--accent)",
                          color: "#fff",
                          cursor: "pointer",
                          boxShadow: "0 4px 14px var(--accent-glow)",
                          transition: "all .15s"
                        }}
                        onMouseEnter={(e) => e.currentTarget.style.transform = "translateY(-1px)"}
                        onMouseLeave={(e) => e.currentTarget.style.transform = "translateY(0)"}
                      >
                        Založit úkol
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      , document.getElementById("root") || document.body)}
    </>
  );
}
