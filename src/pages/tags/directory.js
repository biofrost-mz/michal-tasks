import { stripNotePlainText } from "../../services/noteRelationsService.js";
import { getPragueDateKey } from "../../services/taskStatsService.js";
import { STATUSES } from "../../constants.js";
import { foldTag } from "../../context/tagStudio.js";

const normalize = (text) =>
  foldTag(text || "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
// Suggest a supplier only for a recurring label spanning several IT projects.
// The user reviews the proposed type and all links before saving.
export function developerCandidate(tag, tags) {
  const it = tags.find((t) => normalize(t.name) === "it");
  if (!it || !tag || tag.id === it.id || /^web\b/.test(normalize(tag.name)))
    return false;
  const matches = tag.tasks.filter((t) => t.tagIds?.includes(it.id));
  return (
    matches.length >= 3 &&
    matches.length >= tag.tasks.length * 0.75 &&
    new Set(matches.map((t) => t.projectId).filter(Boolean)).size >= 2
  );
}
export const kinds = { company: "Firma", person: "Osoba", team: "Tým" };

export function fromTag(tag, tasks, tags = []) {
  const pilot = developerCandidate(tag, tags);
  return {
    kind: pilot ? "company" : "person",
    name: tag?.name || "",
    role_label: pilot ? "Dodavatel vývoje" : "",
    email: "",
    company_id: null,
    aliases: tag?.name.endsWith("ka")
      ? ["ky", "ce", "ku", "kou"].map((s) => tag.name.slice(0, -2) + s)
      : [],
    tasks: tag
      ? tasks.filter((t) => t.tagIds?.includes(tag.id)).map((t) => t.id)
      : [],
    notes: [],
  };
}

export function linkedItems(entry, app) {
  const here = (item) =>
    item.status !== "deleted" &&
    (!item.workspaceId || item.workspaceId === app.activeWorkspaceId);
  const projects = (app.projects || []).filter(here);
  const tasks = app.tasks.filter(here);
  const notes = (app.notes || []).filter(here);
  const selected = tasks.filter((t) => entry.tasks.includes(t.id));
  const linkedNotes = notes.filter(
    (n) =>
      entry.notes.includes(n.id) ||
      [n.primaryTaskId, ...(n.extraTaskIds || [])].some((id) =>
        entry.tasks.includes(id),
      ),
  );
  return {
    tasks, notes, selected, linkedNotes,
    projects: projects.filter(
      (p) =>
        selected.some((t) => t.projectId === p.id) ||
        linkedNotes.some(
          (n) =>
            n.primaryProjectId === p.id || n.extraProjectIds?.includes(p.id),
        ),
    ),
  };
}

export function connections(entry, app) {
  const { tasks, notes, selected, linkedNotes, projects } = linkedItems(entry, app);
  const terms = [entry.name, ...entry.aliases]
    .map(normalize)
    .filter((term) => term.length >= 3);
  const mention = (text) =>
    terms.some((term) =>
      (" " + normalize(text) + " ").includes(" " + term + " "),
    );
  const tags = app.tags.filter((t) => terms.includes(normalize(t.name)));
  const reason = (t) => {
    if (tags.some((tag) => t.tagIds?.includes(tag.id))) return "Štítek";
    if (
      mention(
        [
          t.waitingFor,
          ...(t.waitingContext?.people || []),
          ...(t.collaborators || []),
        ].join(" "),
      )
    )
      return "Lidé a čekání";
    if (
      mention(
        [t.title, t.description, ...(t.subtasks || []).map((s) => s.text)].join(
          " ",
        ),
      )
    )
      return "Zmínka v úkolu";
  };
  return {
    tasks,
    notes,
    selected,
    linkedNotes,
    reason,
    mentions: tasks.filter((t) => !entry.tasks.includes(t.id) && reason(t)),
    noteHints: notes.filter(
      (n) => !linkedNotes.includes(n) && mention(n.title + " " + n.content),
    ),
    projects,
    active: selected.filter((t) => t.status !== "done"),
    done: selected.filter((t) => t.status === "done"),
  };
}

export function agenda(entry, ctx, contacts, events = []) {
  const subjects = new Map(ctx.selected.map(t=>[t.id,t.title]));
  const changes = events.filter(e=>subjects.has(e.task_id) && Object.hasOwn(STATUSES,e.new_value))
    .slice(0,6).map(e=>[getPragueDateKey(e.occurred_at)?.split("-").reverse().join(". "),
      subjects.get(e.task_id), STATUSES[e.new_value].label].filter(Boolean).join(" · "));
  const questions = new Set();
  for (const text of [
    ...ctx.active.flatMap(t=>[t.title,t.description,t.waitingFor,...(t.subtasks||[]).filter(s=>!s.done).map(s=>s.text)]),
    ...ctx.linkedNotes.map(n=>n.content),
  ]) {
    for (const match of stripNotePlainText(text).matchAll(/[^.!?]+\?/gu)) {
      if (match[0].trim().length>4) questions.add(match[0].trim().slice(-240));
    }
  }
  const lines = [entry.name, entry.role_label];
  for (const [label, items] of [
    ["Kontakty", contacts.map((c) => c.name)],
    [
      "Čekáme na odpověď",
      ctx.active
        .filter((t) => t.status === "waiting")
        .map((t) => t.title + (t.waitingFor ? " · " + t.waitingFor : "")),
    ],
    [
      "K projednání",
      ctx.active
        .filter((t) => t.status !== "waiting")
        .map((t) =>
          [
            ctx.projects.find((p) => p.id === t.projectId)?.name,
            t.title,
            t.dueDate,
          ]
            .filter(Boolean)
            .join(" · "),
        ),
    ],
    ["Otázky k ověření", [...questions].slice(0,8)],
    ["Poslední změny stavu", changes],
    ["Podklady", ctx.linkedNotes.map(n => [n.title || "Poznámka bez názvu",
      stripNotePlainText(n.content).slice(0,180)].filter(Boolean).join(" · "))],
  ])
    if (items.length) lines.push("", label, ...items.map((s) => "• " + s));
  return lines.join("\n");
}
