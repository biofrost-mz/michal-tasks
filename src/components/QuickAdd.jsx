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
import { invokeAiFunction } from '../services/aiService.js'
import { startOfToday, uuid4 } from '../utils.js'
import { formatDateKey } from '../locale.js'
import { parseSmartTaskInput, naturalDateLabel } from '../utils/naturalDate.js'
import { parseAiJsonResult } from '../utils/aiErrors.js'

export default function QuickAdd({ defaultProjectId = null, defaultDueDate = null }) {
  const { addTask, projects, tags, addProject, addTag, setTaskDetail, isMobile, tasks, updateTask, activeWorkspaceId, userId, workspaceMembers, uiSettings } = useApp();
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
    const tsk=addTask(planned,{recover:true});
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
        <NewTaskDialog m={{
          uiSettings, isMobile, space, projects, tags, userId, workspaceMembers: workspaceMembers || [],
          close: () => setModalOpen(false),
          modalTitle, setModalTitle, templateOpen, setTemplateOpen, applyTaskTemplate,
          status, setStatus, priority, setPriority, projectId, setProjectId,
          dueDate, setDueDate, setRelativeDate, openNativeDatePicker,
          assignee, setAssignee, reminder, setAutoReminder, setRemindAt,
          tagIds, toggleTag, quickProjects, quickTags,
          description, setDescription,
          draftSubtasks, newSubtaskText, setNewSubtaskText, addSubtask: handleAddDraftSubtask, removeSubtask: handleRemoveDraftSubtask,
          aiSubtasks: handleAiSubtasks, aiSubtasksLoading,
          showAiDraft, setShowAiDraft, aiInputText, setAiInputText, aiLength, setAiLength, aiLoading, generateAiDraft: handleGenerateAiDraft,
          aiSuggestedTasks, aiExplanation, updateSuggestedTask, saveSuggestions: handleSaveMultipleAiTasks,
          cancelSuggestions: () => { setAiSuggestedTasks(null); setAiExplanation(""); },
          newProjOpen, setNewProjOpen, newProjName, setNewProjName, newProjColor, setNewProjColor, createProject: handleCreateProject,
          newTagOpen, setNewTagOpen, newTagName, setNewTagName, newTagColor, setNewTagColor, createTag: handleCreateTag,
          create: handleCreate,
        }} />
      , document.getElementById("root") || document.body)}
    </>
  );
}
