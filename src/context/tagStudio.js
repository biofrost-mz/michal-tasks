import { uuid4 } from "../utils.js";
export const foldTag = (s) =>
  s
    .trim()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("cs")
    .replace(/\s+/g, " ");
export const keyForTags = (user, space) =>
  "zentero.tags.v1:" +
  encodeURIComponent(user) +
  ":" +
  encodeURIComponent(space);
export const rules = {
  none: "Bez pravidla",
  text: "Slova v názvu",
  waiting: "Čekám",
  late: "Po termínu",
  today: "Dnes",
  star: "Důležité",
  high: "Vysoká priorita",
};
export const validColor = (c) => /^#[0-9a-f]{6}$/i.test(c);
export const defaults = {
  meta: {},
  groups: [],
  combos: [],
  sort: "group",
  cards: {},
  order: [],
};
export function readTags(key, initial = defaults) {
  try {
    const obj = JSON.parse(localStorage.getItem(key));
    if (!obj) return initial;
    const named = (x) =>
      x && typeof x.name === "string" && typeof x.id === "string";
    const strings = (x) =>
      Array.isArray(x) && x.every((s) => typeof s === "string");
    const meta = {};
    for (const [id, m] of Object.entries(obj.meta || {})) {
      if (
        m &&
        Object.values(m).every(
          (v) => typeof v === "string" || typeof v === "boolean",
        )
      )
        meta[id] = m;
    }
    return {
      meta,
      order: strings(obj.order) ? obj.order : [],
      sort: ["group", "name", "count", "manual"].includes(obj.sort)
        ? obj.sort
        : "group",
      groups: Array.isArray(obj.groups) ? obj.groups.filter(named) : [],
      combos: Array.isArray(obj.combos)
        ? obj.combos.filter(
            (c) => named(c) && strings(c.include) && strings(c.exclude),
          )
        : [],
      cards: obj.cards || {},
    };
  } catch {
    return initial;
  }
}
export function matchesRule(meta, task, today) {
  if (!meta || meta.archived || task.status === "done") return false;
  switch (meta.rule) {
    case "text":
      return (
        !!meta.words?.trim() &&
        foldTag(task.title).includes(foldTag(meta.words))
      );
    case "waiting":
      return task.status === "waiting";
    case "today":
      return task.dueDate === today;
    case "late":
      return !!task.dueDate && task.dueDate < today;
    case "star":
      return !!task.starred;
    case "high":
      return task.priority === "high";
    default:
      return false;
  }
}
export function buildIndex(tags, tasks, prefs, today) {
  const rows = tags.map((tag) => {
    const meta = prefs.meta[tag.id] || {};
    return {
      ...tag,
      color: validColor(tag.color) ? tag.color : "#64748b",
      meta,
      archived: !!(meta.archived || (meta.until && meta.until < today)),
      tasks: [],
    };
  });
  const byId = new Map(rows.map((t) => [t.id, t]));
  const smart = rows.filter(
    (t) => !t.archived && t.meta.rule && t.meta.rule !== "none",
  );
  for (const task of tasks) {
    if (task.status === "deleted") continue;
    const hits = new Set(task.tagIds || []);
    for (const t of smart) if (matchesRule(t.meta, task, today)) hits.add(t.id);
    const linked = { ...task, hits: [...hits].filter((id) => byId.has(id)) };
    for (const id of linked.hits) byId.get(id).tasks.push(linked);
  }
  return rows.sort(
    (a, b) =>
      b.tasks.length - a.tasks.length || a.name.localeCompare(b.name, "cs"),
  );
}
export function combination(rows, c) {
  const valid = new Map(rows.filter((r) => !r.archived).map((r) => [r.id, r]));
  if (
    !c.include.length ||
    [...c.include, ...c.exclude].some((id) => !valid.has(id)) ||
    c.include.some((id) => c.exclude.includes(id))
  )
    return null;
  const tasks = new Map();
  for (const id of c.include)
    for (const task of valid.get(id).tasks) {
      const has = (key) => task.hits.includes(key);
      if (
        task.status !== "done" &&
        (c.any || c.include.every(has)) &&
        !c.exclude.some(has)
      )
        tasks.set(task.id, task);
    }
  return [...tasks.values()];
}
export function sections(rows, prefs, query, filter) {
  const found = rows.filter(
    (t) =>
      t.archived === (filter === "archive") &&
      (filter !== "unused" || !t.tasks.length) &&
      foldTag(t.name + " " + (t.meta.description || "")).includes(
        foldTag(query),
      ),
  );
  if (prefs.sort === "name")
    found.sort((a, b) => a.name.localeCompare(b.name, "cs"));
  if (prefs.sort === "manual") {
    const order = new Map(prefs.order.map((id, i) => [id, i]));
    found.sort(
      (a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity),
    );
  }
  if (prefs.sort !== "group") return [{ id: "list", items: found }];
  const groups = [
    { id: "fav", name: "Oblíbené" },
    ...prefs.groups,
    { id: "none", name: "Bez skupiny" },
  ].map((g) => ({ ...g, items: [] }));
  for (const row of found) {
    const group =
      groups.find((g) => g.id === (row.meta.pin ? "fav" : row.meta.group)) ||
      groups.at(-1);
    group.items.push(row);
  }
  return groups.filter((g) => g.items.length);
}
export function duplicate(tags, name, id) {
  return tags.some((t) => t.id !== id && foldTag(t.name) === foldTag(name));
}
export function expiredMeta(meta) {
  return { ...meta, archived: false, until: "" };
}

export function conflictingTags(rows, prefs, tagId, task) {
  const group = prefs.meta[tagId]?.group;
  if (!group || !prefs.groups.find((g) => g.id === group)?.exclusive) return [];
  return rows.filter(
    (t) =>
      t.id !== tagId && t.meta.group === group && task.tagIds.includes(t.id),
  );
}
export function actionPatch(
  meta,
  task,
  members,
  now = Date.now(),
  makeId = uuid4,
) {
  switch (meta.action) {
    case "priority":
      return ["low", "medium", "high"].includes(meta.actionValue)
        ? { priority: meta.actionValue }
        : null;
    case "assignee":
      return members.some(
        (m) => m.userId === meta.actionValue && m.role !== "viewer",
      )
        ? { assigneeUserId: meta.actionValue }
        : null;
    case "steps": {
      const existing = task.subtasks || [];
      const names = [
        ...new Set(
          String(meta.actionValue || "")
            .split("\n")
            .map((t) => t.trim())
            .filter(Boolean),
        ),
      ].filter(
        (t) =>
          !existing.some(
            (s) => foldTag(s.text || s.title || "") === foldTag(t),
          ),
      );
      return names.length
        ? {
            subtasks: [
              ...existing,
              ...names.map((text) => ({ id: makeId(), text, done: false })),
            ],
          }
        : null;
    }
    case "remind": {
      const days = Number(meta.actionValue);
      return Number.isInteger(days) && days > 0 && days <= 365
        ? { remindAt: new Date(now + days * 86400000).toISOString() }
        : null;
    }
    default:
      return null;
  }
}
export function expirationChanges(rows, today) {
  return rows.flatMap((t) =>
    t.tasks
      .filter(
        (task) =>
          task.tagIds.includes(t.id) &&
          ((t.meta.detach && t.meta.until && t.meta.until < today) ||
            (t.meta.finish && task.status === "done")),
      )
      .map((task) => ({
        type: "link",
        id: t.id,
        taskId: task.id,
        attach: false,
      })),
  );
}

export function personalLinks(meta) {
  try {
    const values = JSON.parse(meta?.links || "[]");
    return Array.isArray(values)
      ? values.filter(
          (v) =>
            v &&
            ["projects", "notes", "quickTodos", "workspaceMembers"].includes(
              v.type,
            ) &&
            typeof v.id === "string",
        )
      : [];
  } catch {
    return [];
  }
}
export function similarTags(rows) {
  const pairs = [];
  for (let i = 0; i < rows.length; i++)
    for (let j = i + 1; j < rows.length; j++) {
      const a = rows[i],
        b = rows[j];
      if (a.archived || b.archived) continue;
      const left = foldTag(a.name).replace(/\s*[-–—]\s*/g,"-"),
        right = foldTag(b.name).replace(/\s*[-–—]\s*/g,"-");
      const compact = name => name.replace(/[^\p{L}\p{N}]/gu,"");
      const spelling = compact(left).length >= 3 && compact(left) === compact(right);
      const both = a.tasks.filter((t) =>
        b.tasks.some((x) => x.id === t.id),
      ).length;
      if (
        spelling || (Math.min(left.length, right.length) >= 3 &&
          (left.includes(right) || right.includes(left))) ||
        (both >= 2 && both / Math.min(a.tasks.length, b.tasks.length) >= 0.75)
      )
        pairs.push({ a, b, both });
    }
  return pairs.sort((a, b) => b.both - a.both).slice(0, 6);
}

export function planTagAssignments(prefs,tags,task,previousIds=[],members=[]){
 const selected=[...new Set(task.tagIds||[])];
 const added=selected.filter(id=>!previousIds.includes(id));
 const active=tags.filter(t=>selected.includes(t.id)).map(t=>({...t,meta:prefs.meta[t.id]||{}}));
 for(const id of added){
  const conflicts=conflictingTags(active,prefs,id,{tagIds:selected});
  if(conflicts.length)return {error:"Výlučná skupina: odeber "+conflicts.map(t=>t.name).join(", ")+".",patch:{},actions:[]};
 }
 const patch={},actions=[];
 const now=Date.now();
 for(const id of added){
   const meta=prefs.meta[id]||{};
   const next=actionPatch(meta,{...task,...patch},members,now);
   if(!next)continue;
   for(const [field,value] of Object.entries(next)){
     if(field!=="subtasks"&&Object.hasOwn(patch,field)&&patch[field]!==value)
       return {error:"Vybrané štítky mají konfliktní akce. Vyber jeden z nich.",patch:{},actions:[]};
     patch[field]=value;
   }
   const name=tags.find(t=>t.id===id)?.name||"Štítek";
   const detail=next.priority?"priorita "+({low:"nízká",medium:"střední",high:"vysoká"}[next.priority]):next.assigneeUserId?"řešitel "+(members.find(m=>m.userId===next.assigneeUserId)?.displayName||"vybraný člen"):next.remindAt?"připomínka "+new Date(next.remindAt).toLocaleString("cs-CZ"):"doplnění podúkolů";
   actions.push(name+" – "+detail);
 }
 return {patch,actions,error:""};
}
