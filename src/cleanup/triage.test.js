import { describe, expect, it } from "vitest";
import { mapTriage, missingLabel, triageCandidates, triagePayload } from "./triage.js";

const projects = [{ id: "p1", name: "Web Forma" }, { id: "p2", name: "Starý", status: "deleted" }];
const tags = [{ id: "g1", name: "IT" }, { id: "g2", name: "urgent" }];
const tasks = [
  { id: "a", title: "Faktura", status: "todo" },
  { id: "b", title: "Hotovo", status: "done" },
  { id: "c", title: "Má vše", status: "todo", projectId: "p1", priority: "low" },
  { id: "d", title: "Bez priority", status: "todo", projectId: "p1", tagIds: ["g1"], dueDate: "2026-12-20" },
];

describe("AI třídění", () => {
  it("kandidáti jsou otevřené úkoly bez projektu nebo priority", () => {
    expect(triageCandidates(tasks).map((t) => t.id)).toEqual(["a", "d"]);
    expect(missingLabel(tasks[0])).toBe("chybí projekt a priorita");
    expect(missingLabel(tasks[3])).toBe("chybí priorita");
  });

  it("AI nevidí smazané projekty", () => {
    const body = triagePayload(triageCandidates(tasks), { projects, tags, todayDate: "2026-12-18" });
    expect(body.availableProjects).toEqual(["Web Forma"]);
    expect(body.tasks).toHaveLength(2);
  });

  it("doplní jen chybějící údaje a existující projekty a štítky", () => {
    const cand = triageCandidates(tasks);
    const out = mapTriage([
      { id: "a", suggestedProject: "web forma", priority: "HIGH", dueDate: "2026-12-24", suggestedTags: ["it", "neexistuje", "IT"], reason: "Platba" },
      { id: "d", suggestedProject: "Starý", priority: "medium", dueDate: "2027-01-01", suggestedTags: ["IT", "urgent"] },
      { id: "x", priority: "high" },
      { id: "a", priority: "low" },
    ], cand, { projects, tags });
    expect(out).toHaveLength(2);
    expect(out[0].patch).toEqual({ projectId: "p1", priority: "high", dueDate: "2026-12-24", tagIds: ["g1"] });
    expect(out[1].patch).toEqual({ priority: "medium", tagIds: ["g1", "g2"] });
    expect(mapTriage({}, cand, { projects, tags })).toBeNull();
  });
});
