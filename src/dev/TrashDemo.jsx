import { useState } from "react";
import { useUiPreferences } from "../context/useUiPreferences.js";
import TrashStudio from "../pages/trash/TrashStudio.jsx";
import { trashTypes } from "../services/trashService.js";
import Button from "../components/ui/Button.jsx";
const timestamp = Date.now();
const seed = () => ({
  tasks: [
    "Připravit varianty úvodní stránky",
    "Vybrat fotografie pro kampaň",
    "Zkontrolovat typografii",
    "Odeslat podklady",
  ].map((title, i) => ({
    id: "t" + i,
    title,
    projectId: i === 1 ? "p1" : null,
    status: "deleted",
    updatedAt: timestamp - i * 86400000,
    description: "Úkol z pracovního prostoru Studio Forma.",
  })),
  projects: [
    {
      id: "p1",
      name: "Letní kampaň",
      status: "deleted",
      updatedAt: timestamp - 86400000,
    },
  ],
  notes: [
    "Zápis z konzultace s Evou",
    "Nápady na hlavní slogan",
    "Přehled variant",
  ].map((title, i) => ({
    id: "n" + i,
    title,
    status: "deleted",
    primaryProjectId: i === 1 ? "p1" : null,
    updatedAt: timestamp - i * 86400000,
    content: "Podklady k dalšímu zpracování.",
  })),
});
export default function TrashDemo() {
  const [model, set] = useState(seed);
  const [active, setActive] = useState({ tasks: [], projects: [], notes: [] });
  const { uiSettings, dk, setDk } = useUiPreferences("demo", {
    key: "zentero.dev.appearance",
    pilot: true,
  });
  const app = {
    userId: "demo",
    activeWorkspaceId: "local-trash",
    uiSettings,
    trash: model,
    projects: active.projects,
    workspaces: [{ id: "local-trash", name: "Studio Forma" }],
    canEditContent: true,
    async commitTrash({ type, id, action }) {
      const item = (action === "undo" ? active[type] : model[type]).find(
        (t) => t.id === id,
      );
      if (!item) throw Error("Chybí položka");
      if (action === "restore") {
        set((old) => ({
          ...old,
          [type]: old[type].filter((t) => t.id !== id),
        }));
        setActive((old) => ({
          ...old,
          [type]: [
            ...old[type],
            { ...item, status: trashTypes[type].restored },
          ],
        }));
      } else if (action === "undo") {
        setActive((old) => ({
          ...old,
          [type]: old[type].filter((t) => t.id !== id),
        }));
        set((old) => ({ ...old, [type]: [...old[type], item] }));
      } else
        set((old) => ({
          ...old,
          [type]: old[type].filter((t) => t.id !== id),
        }));
      return { ok: true, restoredAt: new Date().toISOString() };
    },
  };
  return (
    <main
      style={{
        height: "100dvh",
        overflow: "auto",
        background: "var(--bg)",
        padding: "16px 14px 80px",
      }}
    >
      <div
        style={{
          maxWidth: 1120,
          margin: "0 auto 12px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <strong>Zentero · Ukázka</strong>
        <Button variant="secondary" onClick={() => setDk(!dk)}>
          {dk ? "Světlý" : "Tmavý"}
        </Button>
        <Button variant="ghost" onClick={() => location.reload()}>
          Obnovit ukázku
        </Button>
      </div>
      <TrashStudio app={app} />
    </main>
  );
}
