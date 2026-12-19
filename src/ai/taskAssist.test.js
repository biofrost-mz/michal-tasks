import { describe, expect, it } from "vitest";
import { buildRequest, normalizeResult, planApply } from "./taskAssist.js";

const tags = [{ id: "g1", name: "Klient" }];
const projects = [{ id: "p1", name: "Web Forma" }, { id: "p2", name: "Starý", status: "deleted" }];
const task = { id: "t", title: "faktura", description: "Původní", tagIds: [], subtasks: [{ id: "s", text: "Zkontrolovat", done: false }], priority: "low", estimateMinutes: null };

describe("AI pomocník úkolu", () => {
  it("požadavek: smazané projekty AI nevidí, ostatní akce jdou do ai-task-assist", () => {
    expect(buildRequest("optimize", task, { tags, projects }).body.availableProjects).toEqual(["Web Forma"]);
    const r = buildRequest("tags", task, { tags, workspaceId: "ws" });
    expect(r.fn).toBe("ai-task-assist");
    expect(r.body).toMatchObject({ action: "tags", availableTags: ["Klient"], workspaceId: "ws" });
  });

  it("odpověď: neznámou prioritu a prázdné výsledky odmítne, duplicity a # odstraní", () => {
    expect(normalizeResult("priority", { priority: "urgent" })).toBeNull();
    expect(normalizeResult("priority", { priority: "HIGH", reason: "Termín" })).toEqual({ priority: "high", reason: "Termín" });
    expect(normalizeResult("tags", ["#Klient", "klient", "", "IT"])).toEqual(["klient", "it"]);
    expect(normalizeResult("subtasks", [])).toBeNull();
    expect(normalizeResult("optimize", { timeEstimate: "3 roky" })).toBeNull();
    expect(normalizeResult("description", "  ")).toBeNull();
  });

  it("vylepšení: existující projekt a štítek, odhad jen když chybí, bez duplicitních podúkolů", () => {
    const r = normalizeResult("optimize", { optimizedTitle: "Zaplatit fakturu", suggestedProject: "web forma", suggestedTags: ["Klient", "Nový"], timeEstimate: "30 min", subtasks: ["zkontrolovat", "Odeslat"] });
    const plan = planApply("optimize", r, task, { tags, projects });
    expect(plan.updates.title).toBe("Zaplatit fakturu");
    expect(plan.updates.projectId).toBe("p1");
    expect(plan.updates.tagIds).toEqual(["g1"]);
    expect(plan.updates.estimateMinutes).toBe(30);
    expect(plan.updates.subtasks.map((s) => s.text)).toEqual(["Zkontrolovat", "Odeslat"]);
    expect(plan.skipped).toEqual(["štítek „Nový“ neexistuje", "1× podúkol už existuje"]);
    expect(planApply("optimize", r, { ...task, estimateMinutes: 90 }, { tags, projects }).updates.estimateMinutes).toBeUndefined();
    expect(planApply("optimize", { ...r, project: "Starý" }, task, { tags, projects }).updates.projectId).toBeUndefined();
  });

  it("štítky: chybějící vrátí k založení, popis nahradí nebo připojí", () => {
    expect(planApply("tags", ["klient", "nový"], task, { tags })).toMatchObject({ updates: { tagIds: ["g1"] }, newTags: ["nový"] });
    expect(planApply("description", "Nový text", task).updates.description).toBe("Nový text");
    expect(planApply("description", "Nový text", task, { descriptionMode: "append" }).updates.description).toBe("Původní\n\nNový text");
    expect(planApply("priority", { priority: "low" }, task).updates).toEqual({});
  });
});
