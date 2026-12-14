import { describe, expect, it } from "vitest";
import {
  getNoteProjectIds,
  getNoteTaskIds,
  getRelatedNotes,
  isNoteLinkedToProject,
  isNoteLinkedToTask,
  isNoteUnlinked,
  prepareProjectChatNotes,
} from "./noteRelationsService.js";

describe("noteRelationsService (Sprint 02C / Z07)", () => {
  const sampleNotes = [
    {
      id: "n-primary",
      title: "Primární k projektu P1",
      content: "<p>Obsah primární</p>",
      primaryProjectId: "p1",
      extraProjectIds: [],
      primaryTaskId: "t1",
      extraTaskIds: [],
      workspaceId: "ws-1",
      status: "draft",
      archived: false,
      pinned: false,
      updatedAt: 1000,
    },
    {
      id: "n-secondary",
      title: "Sekundární k P1 i T1",
      content: "<p>Obsah sekundární</p>",
      primaryProjectId: "p2",
      extraProjectIds: ["p1", "p1"],
      primaryTaskId: "t2",
      extraTaskIds: ["t1"],
      workspaceId: "ws-1",
      status: "active",
      archived: false,
      pinned: true,
      updatedAt: 2000,
    },
    {
      id: "n-both-same",
      title: "Primární i sekundární stejný cíl",
      content: "<p>Duplicitní vazba</p>",
      primaryProjectId: "p1",
      extraProjectIds: ["p1"],
      primaryTaskId: "t1",
      extraTaskIds: ["t1"],
      workspaceId: "ws-1",
      status: "draft",
      archived: false,
      pinned: false,
      updatedAt: 1500,
    },
    {
      id: "n-archived",
      title: "Archivovaná",
      content: "<p>Archiv</p>",
      primaryProjectId: "p1",
      extraProjectIds: [],
      workspaceId: "ws-1",
      status: "draft",
      archived: true,
      updatedAt: 3000,
    },
    {
      id: "n-deleted",
      title: "Smazaná",
      content: "<p>Koš</p>",
      primaryProjectId: "p1",
      extraProjectIds: [],
      workspaceId: "ws-1",
      status: "deleted",
      archived: false,
      updatedAt: 4000,
    },
    {
      id: "n-other-ws",
      title: "Cizí workspace",
      content: "<p>Tajná poznámka z ws-2</p>",
      primaryProjectId: "p1",
      extraProjectIds: ["p1"],
      primaryTaskId: "t1",
      workspaceId: "ws-2",
      status: "draft",
      archived: false,
      updatedAt: 5000,
    },
  ];

  it("vrací primární i sekundární poznámky k projektu a deduplikuje vícenásobné vazby", () => {
    const res = getRelatedNotes(sampleNotes, { projectId: "p1", workspaceId: "ws-1" });
    expect(res.map((n) => n.id)).toEqual(["n-primary", "n-secondary", "n-both-same"]);

    // Stejná poznámka na dvou místech vstupu se vrátí jen jednou
    const duplicatedInput = [sampleNotes[0], sampleNotes[0], sampleNotes[1]];
    const deduped = getRelatedNotes(duplicatedInput, { projectId: "p1", workspaceId: "ws-1" });
    expect(deduped.map((n) => n.id)).toEqual(["n-primary", "n-secondary"]);
  });

  it("vrací primární i sekundární poznámky k úkolu a reaguje na odpojení vazby", () => {
    const forTask = getRelatedNotes(sampleNotes, { taskId: "t1", workspaceId: "ws-1" });
    expect(forTask.map((n) => n.id)).toEqual(["n-primary", "n-secondary", "n-both-same"]);

    const updatedNotes = sampleNotes.map((n) => (
      n.id === "n-secondary" ? { ...n, extraTaskIds: [], extraProjectIds: [] } : n
    ));
    const afterUnlink = getRelatedNotes(updatedNotes, { taskId: "t1", workspaceId: "ws-1" });
    expect(afterUnlink.map((n) => n.id)).toEqual(["n-primary", "n-both-same"]);
    expect(isNoteLinkedToProject(updatedNotes[1], "p1")).toBe(false);
    expect(isNoteLinkedToTask(updatedNotes[1], "t1")).toBe(false);
  });

  it("filtruje smazané, respektuje archivaci i izolaci workspace", () => {
    const activeOnly = getRelatedNotes(sampleNotes, { projectId: "p1", workspaceId: "ws-1" });
    expect(activeOnly.some((n) => n.id === "n-deleted" || n.id === "n-archived" || n.id === "n-other-ws")).toBe(false);

    const withArchived = getRelatedNotes(sampleNotes, {
      projectId: "p1",
      workspaceId: "ws-1",
      includeArchived: true,
    });
    expect(withArchived.some((n) => n.id === "n-archived")).toBe(true);
    expect(withArchived.some((n) => n.id === "n-deleted" || n.id === "n-other-ws")).toBe(false);
  });

  it("správně určuje volné poznámky bez vazeb (primary + extra)", () => {
    expect(getNoteProjectIds(sampleNotes[1])).toEqual(["p2", "p1"]);
    expect(getNoteTaskIds(sampleNotes[1])).toEqual(["t2", "t1"]);
    expect(isNoteUnlinked({ id: "u1", primaryProjectId: null, extraProjectIds: ["p2"] })).toBe(false);
    expect(isNoteUnlinked({ id: "u2", primaryTaskId: null, extraTaskIds: ["t9"] })).toBe(false);
    expect(isNoteUnlinked({ id: "u3", primaryProjectId: null, extraProjectIds: [], primaryTaskId: null, extraTaskIds: [] })).toBe(true);
  });

  it("prepareProjectChatNotes omezí payload pro AI chat (počet poznámek, čistý text, max znaků, pořadí)", () => {
    const many = Array.from({ length: 30 }, (_, idx) => ({
      id: `n-${idx}`,
      title: `Poznámka ${idx}`,
      content: `<p>${"x".repeat(800)}</p>`,
      primaryProjectId: idx % 2 === 0 ? "p1" : null,
      extraProjectIds: idx % 2 === 1 ? ["p1"] : [],
      workspaceId: "ws-1",
      status: "draft",
      archived: false,
      pinned: idx === 5,
      updatedAt: idx,
    }));

    const prepared = prepareProjectChatNotes(many, { projectId: "p1", workspaceId: "ws-1" });
    expect(prepared).toHaveLength(20);
    expect(prepared[0].title).toBe("Poznámka 5");
    expect(prepared[0].content.length).toBe(500);
    expect(prepared[0].content).not.toContain("<p>");
  });
});
