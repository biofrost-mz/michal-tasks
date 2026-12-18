import { useState } from "react";
import SpaceSettings from "../pages/SpaceSettings.jsx";
import { useUiPreferences } from "../context/useUiPreferences.js";
import { keyFor, defaults } from "../context/workspacePreferences.js";
import { uuid4 } from "../utils.js";

const projects = [
  "Web studia",
  "Kavárna Vlnka",
  "Vizuální identita",
  "Zentero",
].map((name, i) => ({ name, id: "project-" + i, status: "active" }));
const members = [
  "Michal Zich",
  "Eva Malá",
  "Jan Šíma",
  "Nina Veselá",
  "Petr Horský",
].map((displayName, i) => ({ displayName, userId: "demo-" + i }));
const seed = ["Schůzka s klientem", "Kontrola webu", "Předání návrhu"].map(
  (title, i) => ({
    ...defaults.task,
    id: "template-" + i,
    title,
    priority: "medium",
    days: "1",
    assignee: "me",
    projectId: projects[i].id,
    steps: [
      ["Připravit agendu", "Poslat pozvánku", "Zapsat závěry"],
      ["Ověřit odkazy", "Otestovat formulář", "Projít mobilní verzi"],
      ["Exportovat podklady", "Odeslat ke schválení"],
    ][i],
  }),
);
const space = "preview";
const userId = members[0].userId;
const key = keyFor(userId, space);
function init() {
  try {
    if (localStorage.getItem(key) === null)
      localStorage.setItem(
        key,
        JSON.stringify({
          ...defaults,
          templates: seed,
          task: {
            ...defaults.task,
            projectId: projects[0].id,
            priority: "medium",
            assignee: "me",
            days: "1",
          },
        }),
      );
    return localStorage.getItem(key + ":name") || "Studio Forma";
  } catch {
    return "Studio Forma";
  }
}
export default function SpaceDemo() {
  const [name, rename] = useState(init);
  const [tasks, set] = useState(() =>
    seed.map((t) => ({
      title: t.title,
      projectId: t.projectId,
      status: "todo",
    })),
  );
  const { uiSettings } = useUiPreferences("demo", {
    key: "zentero.dev.appearance",
    pilot: true,
  });
  const app = {
    demo: true,
    uiSettings,
    projects,
    tasks,
    notes: [{ title: "Zápis z konzultace", primaryProjectId: projects[0].id }],
    tags: [{ name: "Design" }],
    quickTodos: [{ text: "Zavolat" }],
    userId,
    workspaceRole: "owner",
    canEditContent: true,
    activeWorkspaceId: space,
    workspaces: [{ name, id: space }],
    workspaceMembers: members,
    renameWorkspace: async (n) => {
      localStorage.setItem(key + ":name", n);
      rename(n);
    },
    addTask: (task) => {
      set((prev) => [...prev, { ...task, id: uuid4(), status: "todo" }]);
      return { persistPromise: Promise.resolve({ ok: true }) };
    },
  };
  return (
    <main
      style={{ height: "100dvh", overflow: "auto", background: "var(--bg)" }}
    >
      <div
        style={{
          maxWidth: 1080,
          margin: "auto",
          padding: "16px clamp(12px,3vw,26px) 40px",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            fontSize: 13,
            color: "var(--text-2)",
            marginBottom: 16,
          }}
        >
          <a href="/?profile-demo=1" style={{ color: "var(--text)" }}>
            ← Můj profil
          </a>
          Testovací prostor
        </div>
        <SpaceSettings app={app} endpoint="https://zentero.example/inbox" />
      </div>
    </main>
  );
}
