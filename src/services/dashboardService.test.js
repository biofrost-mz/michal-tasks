import { describe, expect, it } from "vitest";
import { buildTaskSuggestionReason, partitionDashboardTasks } from "./dashboardService.js";

describe("dashboardService (Sprint 02C / Z09)", () => {
  it("rozdělí aktivní úkoly vzájemně výlučně v pořadí overdue -> doing -> waiting -> todo bez duplicit", () => {
    const activeTasks = [
      { id: "t-ov-todo", status: "todo", statusClass: "todo", overdue: true, starred: true },
      { id: "t-ov-wait", status: "waiting", statusClass: "wait", overdue: true, starred: false },
      { id: "t-ov-doing", status: "doing", statusClass: "doing", overdue: true, starred: true },
      { id: "t-doing", status: "doing", statusClass: "doing", overdue: false, starred: false },
      { id: "t-wait", status: "waiting", statusClass: "wait", overdue: false, starred: false },
      { id: "t-todo", status: "todo", statusClass: "todo", overdue: false, starred: true },
    ];

    const sections = partitionDashboardTasks(activeTasks);

    expect(sections.overdue.map((t) => t.id)).toEqual(["t-ov-todo", "t-ov-wait", "t-ov-doing"]);
    expect(sections.doing.map((t) => t.id)).toEqual(["t-doing"]);
    expect(sections.waiting.map((t) => t.id)).toEqual(["t-wait"]);
    expect(sections.todo.map((t) => t.id)).toEqual(["t-todo"]);

    // Každý aktivní úkol se objeví v hlavních stavových sekcích právě jednou
    const allSectionIds = [
      ...sections.overdue,
      ...sections.doing,
      ...sections.waiting,
      ...sections.todo,
    ].map((t) => t.id);
    expect(allSectionIds).toHaveLength(activeTasks.length);
    expect(new Set(allSectionIds).size).toBe(activeTasks.length);

    // V sekci Po termínu zůstává zachovaný skutečný stav úkolu
    expect(sections.overdue.find((t) => t.id === "t-ov-wait")?.status).toBe("waiting");
    expect(sections.overdue.find((t) => t.id === "t-ov-doing")?.statusClass).toBe("doing");

    // Samostatný kontext Top úkolů (starred) může úkoly nadále obsahovat bez ovlivnění dělení sekcí
    const starred = activeTasks.filter((t) => t.starred);
    expect(starred.map((t) => t.id)).toEqual(["t-ov-todo", "t-ov-doing", "t-todo"]);
  });

  it("buildTaskSuggestionReason nikdy netvrdí neexistující podúkoly ani závislosti/blokování", () => {
    const overdueNoSubtasks = buildTaskSuggestionReason({
      id: "1",
      overdue: true,
      status: "todo",
      hasSubtasks: 0,
      doneSubtasks: 0,
    });
    expect(overdueNoSubtasks).not.toMatch(/subtask|podúkol/i);
    expect(overdueNoSubtasks).toContain("Po termínu");

    const overdueWithSubtasks = buildTaskSuggestionReason({
      id: "2",
      overdue: true,
      status: "doing",
      hasSubtasks: 4,
      doneSubtasks: 1,
    });
    expect(overdueWithSubtasks).toBe("Po termínu · zbývá 3 z 4 podúkolů");

    const highPriorityNoDeps = buildTaskSuggestionReason({
      id: "3",
      overdue: false,
      priority: "high",
      status: "todo",
      hasSubtasks: 0,
      due: "Zítra",
    });
    expect(highPriorityNoDeps).not.toMatch(/blokuje|navazuj|závisl/i);
    expect(highPriorityNoDeps).toBe("Vysoká priorita · termín Zítra");

    const waitingWithPerson = buildTaskSuggestionReason({
      id: "4",
      overdue: false,
      status: "waiting",
      waitingFor: "Malone",
    });
    expect(waitingWithPerson).toBe("Čeká na: Malone");

    const doingWithoutSubtasks = buildTaskSuggestionReason({
      id: "5",
      overdue: false,
      status: "doing",
      hasSubtasks: 0,
    });
    expect(doingWithoutSubtasks).toBe("Rozpracovaný úkol");
    expect(doingWithoutSubtasks).not.toMatch(/nejblíže dokončení|podúkol/i);
  });
});
