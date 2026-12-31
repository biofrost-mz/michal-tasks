import {useGraph} from "../../insights/Dependencies.jsx";
import {useFinishCheck} from "../../work/Flow.jsx";
import { useAppearance } from "../../sync/useAppearance.js";
import { usePrefsReload } from "../../sync/usePreferenceSync.js";
import { useState, useRef, useEffect, useLayoutEffect, useMemo } from "react";
import { useTagAssignment } from "../../hooks/useTagAssignment.js";
import {
  useSpaceSettings,
  quickPreset,
} from "../../context/workspacePreferences.js";
import { keyForTags, readTags } from "../../context/tagStudio.js";
import { uuid4 } from "../../utils.js";
import { useToast } from "../../components/Toast.jsx";
import { usePlan } from "../plan/usePlan.js";
import { assign, available, nextFreeDay } from "../plan/model.js";
import { theme } from "../projects/projectTheme.js";
import { colors } from "../projects/ProjectArt.jsx";
import { noteCover } from "../notes/Cover.jsx";
import { notesKey, readNotePrefs } from "../notes/model.js";
import {
  preferences,
  preferenceKey,
  taskRows,
  noteRows,
  planChanges,
  taskPatch,
} from "./adapter.js";
import { day, fmt } from "./model.js";

export function useDashboard(app, close) {
  const {
    userId,
    activeWorkspaceId: space,
    workspaceMembers: members,
    canEditContent: can,
  } = app;
  const graph=useGraph(app);
  const checkFinish=useFinishCheck(app,graph);
  const toast = useToast();
  const key = preferenceKey(userId, space),
    tagKey = keyForTags(userId, space);
  const readPrefs = () =>
    preferences(
      key,
      members
        ?.find((m) => m.userId === userId)
        ?.displayName?.trim()
        .split(/\s/)[0] || "",
    );
  const [prefs, setPrefs] = useState(readPrefs);
  usePrefsReload(key, () => setPrefs(readPrefs()));
  const [error, warn] = useState(""),
    [busy, setBusy] = useState(false);
  const lock = useRef(false),
    live = useRef(false);
  useLayoutEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(prefs));
    } catch {
      warn("Prohlížeč nepovolil uložení vzhledu.");
    }
  }, [prefs, key]);
  const schedule = usePlan(app);
  const { value: settings } = useSpaceSettings(userId, space);
  const prepare = useTagAssignment(userId, space, app.tags, members);
  const today = day();
  const { meta } = useAppearance(tagKey, readTags, app.tagDefaults, "zentero:tag-preferences");
  const coverPrefs = useAppearance(notesKey(userId, space), readNotePrefs);
  const customTags = useMemo(() => {
    return app.tags.map((t) => ({
      ...t,
      color: t.color || "#64748b",
      icon: meta[t.id]?.icon || "tag",
      archived: meta[t.id]?.archived,
    }));
  }, [meta, app.tags]);
  const projects = useMemo(
    () =>
      app.projects
        .filter((p) => p.status !== "deleted")
        .map((p) => ({
          ...p,
          art: theme(p),
          color: p.color || colors[theme(p)],
          desc: p.description,
        })),
    [app.projects],
  );
  const notes = useMemo(() => {
    return noteRows(app.notes, space).map((n) => ({
      ...n,
      cover: noteCover(n, coverPrefs),
    }));
  }, [app.notes, space, coverPrefs]);
  const allRows = useMemo(
    () =>
      taskRows(
        app.tasks,
        app.tags,
        schedule.plan.dates,
        prefs.skipped,
        today,
        space,
      ),
    [app.tasks, app.tags, schedule.plan.dates, prefs.skipped, today, space],
  );
  const archivedRows = allRows.filter(t=>prefs.archivedOverview[t.id] && ["doing","todo"].includes(t.status) && !t.planDay && !t.starred && !t.due);
  const hidden = new Set(archivedRows.map(t=>t.id));
  const tasks = allRows.filter(t=>!hidden.has(t.id));
  function archive(id,hide){
    setPrefs(old=>{
      const archivedOverview={...old.archivedOverview};
      if(hide)archivedOverview[id]=true;
      else delete archivedOverview[id];
      return {...old,archivedOverview};
    })
  }
  const activeProjectIds = new Set(app.projects.filter((project) => project.status === "active").map((project) => project.id));
  const plannedTasks = tasks.filter((task) => !task.p || activeProjectIds.has(task.p));
  const nextDayFor = (task) => schedule.ready ? nextFreeDay(schedule.plan, plannedTasks, task, today) : null;
  const data = {
    ...prefs,
    graph,archivedRows,
    tasks,
    projects,
    notes,
    customTags,
    can,
    planReady: schedule.ready,
    dark: app.dk,
    capacity: available(
      today,
      schedule.plan.capacity,
      schedule.plan.exceptions,
      schedule.plan.weekdays,
    ),
    detail: (id, section) => {
      close();
      app.setTaskDetail(id, section);
    },
  };
  function patch(v) {
    if (v.newTag || v.newProject || v.newNote)
      return run(async () => {
        if (v.newTag) {
          const item = {
            id: uuid4(),
            name: v.newTag.name,
            color: v.newTag.color,
          };
          if (userId) {
            const result = await app.commitTags({
              type: "create",
              items: [item],
            });
            if (!result?.ok) return false;
          } else item.id = app.addTag(item)?.id;
          if (!item.id) return false;
          const saved = readTags(tagKey, app.tagDefaults);
          try {
            localStorage.setItem(
              tagKey,
              JSON.stringify({
                ...saved,
                meta: { ...saved.meta, [item.id]: { icon: v.newTag.icon } },
              }),
            );
          } catch {
            warn("Ikona štítku se neuložila.");
          }
          return item;
        }
        if (v.newProject) {
          const p = app.addProject({
            ...v.newProject,
            description: v.newProject.desc,
          });
          return p && (!p.persistPromise || (await p.persistPromise).ok)
            ? p
            : null;
        }
        const { title, body, p } = v.newNote;
        const block = document.createElement("div");
        block.textContent = body;
        const n = app.addNote({
          title,
          content: block.innerHTML.replaceAll("\n", "<br>"),
          primaryProjectId: p || null,
        });
        return (await n?.persistPromise)?.ok;
      });
    setPrefs((old) => ({ ...old, ...v }));
  }
  async function run(fn) {
    if (!live.current || !can || lock.current || schedule.busy) return false;
    lock.current = true;
    setBusy(true);
    warn("");
    try {
      const result = await fn();
      if (!result)
        warn("Změnu se nepodařilo uložit. Zkontroluj připojení a oprávnění.");
      return result;
    } catch (e) {
      warn(e.message || "Změnu se nepodařilo uložit.");
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function write(t, old) {
    if (!live.current) return false;
    let fields = taskPatch(t, old, app.tags);
    if (fields.tagIds?.length) {
      const tags = await prepare(
        fields,
        app.tasks.find((x) => x.id === old?.id)?.tagIds,
      );
      if (!tags || !live.current) return false;
      fields = tags;
    }
    if (old) {
      if (!Object.keys(fields).length) return true;
      const result = await app.updateTask(old.id, fields, { silent: true });
      return result?.ok;
    }
    const added = app.addTask(fields, { silent: true, recover: true });
    const result = await added?.persistPromise;
    if (result?.data?.tagsPersisted === false)
      toast("Úkol je uložený bez některých štítků.", "error");
    return result?.ok;
  }
  const commit = (items) =>
    run(async () => {
      if (!schedule.ready)
        throw Error("Osobní plán není dostupný. Zkus znovu načíst data.");
      const { changes, skipped } = planChanges(items, tasks, today);
      let saved = false;
      const finish = () => {
        patch({ skipped });
        close();
        saved = true;
      };
      if (changes.length)
        await schedule.apply(assign(schedule.plan, changes), finish);
      else finish();
      return saved;
    });
  const backlog = task=>run(async()=>{
    const id=task.id
    const slot=schedule.plan.dates[id]
    if(!schedule.ready||slot?.locked)return false
    const transition=(from,to)=>app.updateTask(id,current=>current.status===from?{status:to}:{},{silent:true})
    const updatePlan=(from,to)=>schedule.apply(plan=>{
      if(JSON.stringify(plan.dates[id])!==JSON.stringify(from))throw Error("Plán se mezitím změnil.")
      return assign(plan,[{id,...to}])
    })
    if(slot&&!await updatePlan(slot,undefined))return false
    const move=task.status==="doing"
    if(move&&!(await transition("doing","todo"))?.ok){
      if(slot&&!await updatePlan(undefined,slot))throw Error("Stav se nezměnil. Den obnov ručně v Plánu.")
      return false
    }
    toast({title:"Vráceno do zásobníku",action:{label:"Vrátit",run:async()=>{
      if(!live.current)return {ok:false}
      if(slot&&!await updatePlan(undefined,slot))return {ok:false}
      if(move&&!(await transition("todo","doing"))?.ok){
        if(slot)await updatePlan(slot,undefined)
        return {ok:false}
      }
      return {ok:true}
    }}},"success")
    return true
  })
  const moveTask = (id, destination) => run(async () => {
    const task = tasks.find((item) => item.id === id);
    if (!task || task.status === "done" || !schedule.ready) return false;
    let date = null;
    const saved = await schedule.apply((plan) => {
      if (plan.dates[id]?.locked) throw Error("Den úkolu je zamčený.");
      date = destination === "today" ? today
        : destination === "next" ? nextFreeDay(plan, plannedTasks, task, today)
        : null;
      if (destination === "next" && !date) throw Error("Žádný den s volnou kapacitou.");
      // Preserve time and order if another view has already moved the task.
      if ((plan.dates[id]?.date ?? null) === date) return plan;
      return assign(plan, [{ id, date }]);
    });
    if (!saved || !live.current) return false;
    setPrefs((old) => {
      const skipped = { ...old.skipped };
      if (date) delete skipped[id];
      else skipped[id] = today;
      return { ...old, skipped };
    });
    close();
    toast(date ? `Přesunuto na ${fmt(date)}` : "Přesunuto do zásobníku", "success");
    return true;
  });
  const update = async (t, part) => {
    if(part.status==="done"&&t.status!=="done"&&!await checkFinish(t))return false;
    return run(async () => {
      if (!(await write(part, t))) return false;
      close();
      return true;
    });
  };
  function defaults(t) {
    const preset = quickPreset(
      settings,
      { userId, projects, members: members || [] },
      {
        projectId: t.p || null,
        priority: t.priority === "none" ? null : t.priority,
        dueDate: t.due,
        remindAt: t.remindAt,
      },
      {},
      null,
    );
    return {
      ...t,
      p: preset.projectId || 0,
      due: preset.dueDate || "",
      priority: preset.priority || "none",
      assigneeUserId: preset.assigneeUserId,
      remindAt: preset.remindAt,
    };
  }
  const batch = (items) =>
    run(async () => {
      let count = 0;
      const byId = new Map(tasks.map((t) => [t.id, t]));
      for (const t of items) {
        const old = byId.get(t.id);
        if (old === t) continue;
        if (!(await write(t, old))) {
          if (count) {
            close();
            toast(
              "Uloženo " +
                count +
                " změn. Zbytek zkontroluj před dalším pokusem.",
              "error",
            );
            return true;
          }
          return false;
        }
        count++;
      }
      close();
      toast("Uloženo · " + count, "success");
      return true;
    });
  const remove = (id) =>
    run(async () => {
      const result = await app.deleteTask(id);
      if (result?.ok) close();
      return result?.ok;
    });
  return {
    data,
    patch,
    defaults,
    settings,
    remove,
    update,
    commit,
    moveTask, archive, backlog,
    nextDayFor,
    plannedTasks,
    batch,
    busy: busy || schedule.busy,
    schedule,
    error: error || schedule.error,
    warn,
  };
}
