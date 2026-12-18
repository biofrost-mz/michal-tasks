import { useState, useCallback, useEffect } from "react";
import TeamSettings from "../pages/TeamSettings.jsx";
import { useUiPreferences } from "../context/useUiPreferences.js";
import { Select } from "../design/Controls.jsx";
import { DesignRoot } from "../design/DesignRoot.jsx";
import { roles, teamKey } from "../context/team.js";
import { localDay } from "../context/workCalendar.js";
import { uuid4 } from "../utils.js";
const day = 86400000;
const projects = [
  "Web studia",
  "Vizuální identita",
  "Kavárna Vlnka",
  "Kampaň 2027",
];
function seed(now = Date.now()) {
  const members = [
    ["Michal Zich", "owner", "michal", 424],
    ["Eva Malá", "admin", "eva", 295],
    ["Jan Šíma", "member", "jan", 286],
    ["Nina Veselá", "member", "nina", 180],
    ["Petr Horský", "member", "petr", 123],
    ["Klára Novotná", "member", "klara", 64],
    ["Daniel Černý", "viewer", "daniel", 9],
  ].map(([name, role, id, d], art) => ({
    id,
    name,
    role,
    email: id + "@studioforma.example",
    joined: now - day * d,
    art,
  }));
  const tasks = [
    ["Zkontrolovat rozpočet", "michal", 2, 4, 30],
    ["Připravit nabídku na leden", "michal", 3, 1, 60],
    ["Připravit návrh úvodní stránky", "eva", 0, 0, 90],
    ["Vybrat titulní fotografii", "eva", 0, 1, 20],
    ["Schválit podobu menu", "eva", 2, -2, 15],
    ["Dokončit barevnou paletu", "eva", 1, 3, 45],
    ["Odeslat manuál klientovi", "eva", 1, 5, 10],
    ["Zkontrolovat mobilní verzi", "jan", 0, 1, 30],
    ["Upravit navigaci", "jan", 0, 6, 40],
    ["Napsat text newsletteru", "nina", 3, 2, 45],
    ["Ověřit otevírací dobu", "nina", 2, 0, 10],
    ["Připravit harmonogram", "nina", 3, 7, 30],
    ["Exportovat loga", "petr", 1, -1, 15],
  ].map(([name, owner, project, d, mins]) => ({
    name,
    owner,
    project,
    due: now + d * day,
    mins,
  }));
  const invites = [
    ["Foto pro web", "member", 0.25],
    ["Klient · Vlnka", "viewer", 5],
    ["Externí korektura", "member", -2],
  ].map(([label, role, d], i) => ({
    id: "link" + i,
    label,
    role,
    expires: now + day * d,
    by: "Michal Zich",
  }));
  return { members, tasks, invites, pins: {} };
}

const space = "preview-team";
const storageKey = "zentero.dev.team";
function initial() {
  const sample = seed();
  return {
    members: sample.members.map((m) => ({
      userId: m.id,
      role: m.role,
      displayName: m.name,
      email: m.email,
      joinedAt: m.joined,
      art: m.art,
    })),
    tasks: sample.tasks.map((t, i) => ({
      id: "task" + i,
      title: t.name,
      workspaceId: space,
      assigneeUserId: t.owner,
      status: "todo",
      projectId: String(t.project),
      dueDate: localDay(t.due, "Europe/Prague"),
    })),
    invites: sample.invites.map((i) => ({
      id: i.id,
      role: i.role,
      workspace_id: space,
      invited_by: "michal",
      created_at: new Date(i.expires - 7 * day).toISOString(),
      expires_at: new Date(i.expires).toISOString(),
      sampleName: i.label,
    })),
  };
}
function load() {
  try {
    return JSON.parse(localStorage.getItem(storageKey)) || initial();
  } catch {
    return initial();
  }
}
export default function TeamDemo() {
  const [model, set] = useState(load);
  const [who, view] = useState("michal");
  const { uiSettings } = useUiPreferences("demo", {
    key: "zentero.dev.appearance",
    pilot: true,
  });
  const fetchWorkspaceInvites = useCallback(
    async () => model.invites,
    [model.invites],
  );
  const actor = model.members.find((m) => m.userId === who) || model.members[0];
  function save(fn) {
    set((prev) => fn(prev));
  }
  const app = {
    demo: true,
    userId: actor.userId,
    workspaceRole: actor.role,
    uiSettings,
    workspaceMembers: model.members,
    activeWorkspaceId: space,
    tasks: model.tasks,
    projects: projects.map((name, i) => ({ id: String(i), name })),
    updateTask: async (id, fn) => {
      save((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) => (t.id === id ? { ...t, ...fn(t) } : t)),
      }));
      return { ok: true };
    },
    checkOpenAssignments: async () => {},
    updateMemberRole: async (id, role) =>
      save((prev) => ({
        ...prev,
        members: prev.members.map((m) =>
          m.userId === id ? { ...m, role } : m,
        ),
      })),
    removeMember: async (id) =>
      save((prev) => ({
        ...prev,
        members: prev.members.filter((m) => m.userId !== id),
      })),
    fetchWorkspaceInvites,
    generateInviteLink: async (role) => {
      const id = uuid4();
      const invite = {
        id,
        role,
        workspace_id: space,
        invited_by: actor.userId,
        created_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + 7 * day).toISOString(),
      };
      save((prev) => ({ ...prev, invites: [invite, ...prev.invites] }));
      return "https://zentero.invalid/?invite=" + uuid4();
    },
    revokeInvite: async (id) =>
      save((prev) => ({
        ...prev,
        invites: prev.invites.filter((i) => i.id !== id),
      })),
  };
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(model));
    } catch {
      /* Demo remains available in memory. */
    }
  }, [model]);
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
        <DesignRoot settings={uiSettings}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              fontSize: 13,
              marginBottom: 20,
            }}
          >
            <a style={{ color: "var(--zt-text)" }} href="/?workspace-demo=1">
              ← Prostor
            </a>
            <div style={{ width: "min(225px, 62vw)" }}>
              <Select
                aria-label="Pohled člena"
                value={actor.userId}
                onChange={view}
                options={model.members.map((m) => ({
                  value: m.userId,
                  label: roles[m.role][0] + " · " + m.displayName.split(" ")[0],
                }))}
              />
            </div>
          </div>
        </DesignRoot>
        <TeamSettings app={app} />
        <div
          style={{
            marginTop: 16,
            display: "flex",
            justifyContent: "space-between",
            fontSize: 12,
            gap: 12,
            color: "var(--text-2)",
          }}
        >
          <span>Testovací tým · místně</span>
          <button
            style={{
              color: "var(--text)",
              background: "none",
              border: 0,
              cursor: "pointer",
            }}
            onClick={() => {
              for (const m of seed().members)
                localStorage.removeItem(teamKey(m.id, space));
              localStorage.removeItem(storageKey);
              location.reload();
            }}
          >
            Obnovit ukázku
          </button>
        </div>
      </div>
    </main>
  );
}
