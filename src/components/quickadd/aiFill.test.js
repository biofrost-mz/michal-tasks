import { expect, it } from "vitest";
import { fillFromDraft } from "./aiFill.js";

const blank = { title: "Poslat nabídku", projectId: null, dueDate: "", priority: null, tagIds: [], description: "", subtasks: [], status: "todo", waitingFor: null, collaborators: [] };
const draft = { title: "Odeslat nabídku klientovi", projectId: "p1", dueDate: "2026-12-23", priority: "high", tagIds: ["g1"], description: "Cena a termín.", subtasks: [{ id: "s", text: "Spočítat cenu", done: false }], status: "todo", waitingFor: null, collaborators: [] };

it("doplní jen prázdná pole a název nechá být", () => {
  const { patch, before } = fillFromDraft({ ...blank, priority: "low" }, draft);
  expect(patch).toEqual({ projectId: "p1", dueDate: "2026-12-23", tagIds: ["g1"], description: "Cena a termín.", subtasks: draft.subtasks });
  expect(before).toEqual({ projectId: null, dueDate: "", tagIds: [], description: "", subtasks: [] });
});
it("prázdný název doplní z textu", () => {
  expect(fillFromDraft({ ...blank, title: " " }, draft).patch.title).toBe("Odeslat nabídku klientovi");
});
it("čekání přenese jen k novému úkolu a včetně stavu", () => {
  const waiting = { ...draft, status: "waiting", waitingFor: "Účetní" };
  expect(fillFromDraft(blank, waiting).patch).toMatchObject({ status: "waiting", waitingFor: "Účetní" });
  expect(fillFromDraft({ ...blank, status: "doing" }, waiting).patch).not.toHaveProperty("waitingFor");
});
it("prázdný návrh nic neoznačí", () => {
  expect(fillFromDraft(blank, { title: "Poslat nabídku", status: "todo" })).toEqual({ patch: {}, before: {} });
});
