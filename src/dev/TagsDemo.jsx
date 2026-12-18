import { uuid4 } from "../utils.js";
import { useState } from "react";
import { Moon, Sun, RotateCcw } from "lucide-react";
import { useUiPreferences } from "../context/useUiPreferences.js";
import TagStudio from "../pages/tags/TagStudio.jsx";
import { keyForTags, defaults } from "../context/tagStudio.js";
import { sample, tasks, projects } from "./tagSample.js";
import { Button } from "../components/ui/index.js";
import { DesignRoot } from "../design/DesignRoot.jsx";
const key = "zentero.dev.tags";
const userId = "demo",
  activeWorkspaceId = "local-tags";
const tagDefaults = {
  ...defaults,
  groups: ["Druh práce", "Spolupráce", "Inspirace a nápady", "Kontext"].map(
    (name, i) => ({ name, id: String(i) }),
  ),
  meta: Object.fromEntries(
    [
      "design",
      "web",
      "people",
      "text",
      "meeting",
      "idea",
      "folder",
      "camera",
      "heart",
      "research",
      "timer",
      "design",
    ].map((icon, i) => [
      i,
      {
        icon,
        group: String([0, 0, 1, 0, 1, 2, 0, 2, 3, 2, 0, 4][i]),
        pin: i === 0 || i === 10,
      },
    ]),
  ),
};
function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved?.tags && saved.tasks) return saved;
  } catch {
    /* Volatile demo. */
  }
  return {
    tags: [
      ...sample,
      { id: "10", name: "Rychlovka", color: "#22c55e" },
      { id: "11", name: "Grafika", color: "#a855f7" },
    ],
    tasks: tasks.map((t, i) => ({
      id: String(i),
      title: t.name,
      status: ["todo", "doing", "waiting", "done"][t.status],
      projectId: String(projects.indexOf(t.project)),
      tagIds: [
        ...t.ids,
        ...([1, 4, 8, 11, 15].includes(i) ? ["10"] : []),
        ...([0, 5].includes(i) ? ["11"] : []),
      ],
      dueDate: i === 2 ? "2025-01-01" : null,
    })),
  };
}
export default function TagsDemo() {
  const [model, set] = useState(load);
  const { uiSettings, dk, setDk } = useUiPreferences("demo", {
    key: "zentero.dev.appearance",
    pilot: true,
  });
  const app = {
    ...model,
    demo: true,
    loaded: true,
    userId,
    activeWorkspaceId,
    canEditContent: true,
    tagDefaults,
    uiSettings,
    projects: projects.map((name, i) => ({ name, id: String(i) })),
    async commitTags({ id, type, taskId, attach, items, targetId, snapshot }) {
      const next = { ...model };
      let result;
      if (["deleteRecoverable", "merge"].includes(type)) {
        const source = model.tags.find((t) => t.id === id);
        result = {
          ...source,
          workspaceId: activeWorkspaceId,
          taskIds: model.tasks
            .filter((t) => t.tagIds.includes(id))
            .map((t) => t.id),
        };
        next.tags = model.tags.filter((t) => t.id !== id);
        next.tasks = model.tasks.map((t) => ({
          ...t,
          tagIds: t.tagIds.includes(id)
            ? [
                ...new Set([
                  ...t.tagIds.filter((x) => x !== id),
                  ...(type === "merge" ? [targetId] : []),
                ]),
              ]
            : t.tagIds,
        }));
      }
      if (type === "recover") {
        result = snapshot;
        next.tags = [
          ...model.tags,
          { id, name: snapshot.name, color: snapshot.color },
        ];
        next.tasks = model.tasks.map((t) => ({
          ...t,
          tagIds: snapshot.taskIds.includes(t.id)
            ? [...new Set([...t.tagIds, id])]
            : t.tagIds,
        }));
      }
      if (type === "create") next.tags = model.tags.concat(items);
      if (type === "edit")
        next.tags = model.tags.map((t) => (t.id === id ? items[0] : t));
      if (type === "delete") next.tags = model.tags.filter((t) => t.id !== id);
      if (type === "delete" || type === "link")
        next.tasks = model.tasks.map((t) =>
          type === "link" && t.id !== taskId
            ? t
            : {
                ...t,
                tagIds: attach
                  ? [...t.tagIds, id]
                  : t.tagIds.filter((x) => x !== id),
              },
        );
      localStorage.setItem(key, JSON.stringify(next));
      set(next);
      return result || { ok: true };
    },
    async updateTask(id,patch){
      set(old=>{
        const next={...old,tasks:old.tasks.map(t=>t.id===id?{...t,...(typeof patch==="function"?patch(t):patch)}:t)};
        localStorage.setItem(key,JSON.stringify(next));return next;
      });
      return {ok:true};
    },
    addTask(task){
      const item={id:uuid4(),status:"todo",...task};
      set(old=>{const next={...old,tasks:[...old.tasks,item]};localStorage.setItem(key,JSON.stringify(next));return next});
      return {...item,persistPromise:Promise.resolve({ok:true,data:{tagsPersisted:true}})};
    },
  };
  return (
    <main
      style={{ height: "100dvh", overflow: "auto", background: "var(--bg)" }}
    >
      <DesignRoot settings={uiSettings}>
        <div
          style={{
            margin: "auto",
            maxWidth: 1040,
            display: "flex",
            alignItems: "center",
            padding: "16px 16px 0",
            gap: 6,
          }}
        >
          <strong style={{ marginRight: "auto" }}>Zentero · Ukázka</strong>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              localStorage.removeItem(key);
              localStorage.removeItem(keyForTags(userId, activeWorkspaceId));
              location.reload();
            }}
          >
            <RotateCcw size={15} />
            Obnovit
          </Button>
          <Button
            aria-label="Přepnout režim"
            variant="secondary"
            onClick={() => setDk(!dk)}
          >
            {dk ? <Sun size={18} /> : <Moon size={18} />}
          </Button>
        </div>
      </DesignRoot>
      <TagStudio app={app} />
    </main>
  );
}
