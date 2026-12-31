import {
  getRelatedNotes,
  stripNotePlainText,
} from "../services/noteRelationsService.js";
import {
  getPragueDateKey,
  shiftDateKey,
} from "../services/taskStatsService.js";
import { waitingPatch } from "../utils/taskDetailFields.js";
import { reviewDay } from "../communication/replies.js";
import { checkOn } from "../communication/review.js";
import { czechStem } from "../components/quickadd/czechHistory.js";

const fold = (text) =>
  String(text || "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const words = (text) =>
  new Set(
    fold(text)
      .split(" ")
      .filter((w) => w.length >= 4)
      .map(czechStem),
  );
const stamp = (x) => +new Date(x) || 0;
export function context(task, notes = []) {
  const linked = getRelatedNotes(notes, {
    taskId: task.id,
    workspaceId: task.workspaceId,
  }).sort((a, b) => stamp(b.updatedAt) - stamp(a.updatedAt));
  const phase = (task.phases || [])
    .filter((p) => p.text)
    .sort((a, b) => stamp(b.date) - stamp(a.date))[0];
  const note = linked[0];
  const step = task.subtasks?.find((s) => !s.done);
  return {
    note,
    phase,
    step,
    last: Math.max(
      stamp(note?.updatedAt),
      stamp(phase?.date),
      stamp(task.updatedAt),
      stamp(task.createdAt),
    ),
  };
}

export function waitingHints(task, entries, today) {
  const valid =
    task.waitingContext?.summary === task.waitingFor
      ? task.waitingContext
      : null;
  const replies = (task.phases || [])
    .filter((p) => p.reply)
    .sort((a, b) => stamp(b.date) - stamp(a.date));
  const latest = replies[0]?.reply;
  const linked = entries.filter(
    (e) =>
      e.workspace_id === task.workspaceId &&
      !e.archived &&
      e.tasks?.includes(task.id),
  );
  const contacts = linked.map((e) => ({ ...e, linked: true }));
  const related = entries.filter(
    (e) =>
      e.workspace_id === task.workspaceId &&
      !e.archived &&
      !linked.includes(e) &&
      ((task.projectId && e.projects?.includes(task.projectId)) ||
        linked.some((l) => l.company_id === e.id)),
  );
  const names = [
    ...new Set(
      [...contacts, ...related]
        .map((c) => c.name)
        .concat(latest?.who || [], task.collaborators || [])
        .filter(Boolean),
    ),
  ];
  const previous = (task.phases || []).filter(
    (p) => p.reply || p.text?.startsWith("Odeslání follow-upu"),
  ).length;
  const promised = valid?.promised || null;
  return {
    names,
    reason:
      valid?.reason ||
      replies[0]?.text?.split(" · ").at(-1)?.slice(0, 200) ||
      task.subtasks?.find((s) => !s.done)?.text ||
      task.title,
    check: valid?.checkOn || reviewDay(promised, today, previous),
    promised,
  };
}
export function waitFields(task, people, reason, check) {
  const patch = waitingPatch(people, reason);
  if (patch.waitingContext) {
    const old =
      task.waitingContext?.summary === task.waitingFor
        ? task.waitingContext
        : null;
    patch.waitingContext = {
      ...old,
      ...patch.waitingContext,
      checkOn: check || null,
    };
  }
  return { ...patch, status: "waiting" };
}

export function suggestions(task, tasks, notes) {
  const { note } = context(task, notes);
  const existing = new Set((task.subtasks || []).map((s) => fold(s.text)));
  const list = [];
  const add = (raw, source) => {
    const text = raw?.trim().replace(/^(?:[-*•]|\d+[.)])\s*(?:\[ \]\s*)?/, "");
    if (
      !text ||
      text.length < 4 ||
      text.length > 160 ||
      existing.has(fold(text)) ||
      fold(text) === fold(task.title)
    )
      return;
    existing.add(fold(text));
    list.push({ text, source });
  };
  for (const [text, source] of [
    [task.description, "Popis"],
    [note?.content, "Poznámka"],
  ]) {
    for (const line of String(text || "")
      .replace(/<li[^>]*>/gi, "\n- ")
      .replace(/<\/(?:p|li|div)>|<br\s*\/?>/gi, "\n")
      .split("\n")) {
      const clean = stripNotePlainText(line);
      if (
        /^(?:[-*•]|\d+[.)])\s+(?!\[[xX]\])|^(?:zavolat|napsat|poslat|odeslat|připravit|zkontrolovat|ověřit|domluvit|doplnit|schválit|vytvořit|objednat|upravit)\s/i.test(
          clean,
        )
      )
        add(clean, source);
    }
  }
  const terms = words(task.title);
  const similar = tasks
    .filter(
      (t) =>
        t.status === "done" &&
        t.workspaceId === task.workspaceId &&
        t.id !== task.id &&
        t.subtasks?.length &&
        t.projectId === task.projectId,
    )
    .map((t) => ({
      t,
      match: [...words(t.title)].filter((w) => terms.has(w)).length,
    }))
    .filter(({ match, t }) => match >= 2 || fold(t.title) === fold(task.title))
    .sort(
      (a, b) =>
        b.match - a.match || stamp(b.t.completedAt) - stamp(a.t.completedAt),
    )[0];
  if (similar)
    for (const step of similar.t.subtasks)
      add(step.text, "Hotovo · " + similar.t.title);
  const title = fold(task.title);
  const defaults = /zavolat|schuzk|porad|jednan/.test(title)
    ? [
        "Sepsat otázky k projednání",
        "Potvrdit účast a podklady",
        "Zapsat dohody a odpovědnosti",
      ]
    : /nabid|rozpoc|cenik/.test(title)
      ? [
          "Ověřit rozsah a vstupy",
          "Zkontrolovat ceny a podmínky",
          "Odeslat návrh ke schválení",
        ]
      : /web|upravit|oprav|nasad|aplikac/.test(title)
        ? [
            "Ověřit výchozí stav",
            "Připravit změnu k revizi",
            "Otestovat výsledek na telefonu i počítači",
          ]
        : /poslat|odeslat|mail|napsat/.test(title)
          ? [
              "Připravit návrh zprávy",
              "Ověřit příjemce a přílohy",
              "Odeslat zprávu",
            ]
          : [
              "Upřesnit očekávaný výsledek",
              "Připravit potřebné podklady",
              "Ověřit a předat výsledek",
            ];
  for (const step of defaults) add(step, "Podle zadání");
  return list.slice(0, 5);
}

export function importance(task, graph, today, { tasks = [], moves = 0 } = {}) {
  const due = task.dueDate || task.due;
  const reasons = [];
  const blocked = graph?.blocked.has(task.id);
  let weight = 0;
  function add(value, why) {
    weight += value;
    reasons.push(why);
  }
  if (due && due <= today) add(5, due < today ? "Po termínu" : "Termín dnes");
  else if (due && due <= shiftDateKey(today, 3)) add(3, "Blíží se termín");
  const after = (graph?.after.get(task.id) || []).filter(
    (t) => t.status !== "done" && t.status !== "deleted",
  );
  if (after.length)
    add(
      after.some((t) => t.dueDate && t.dueDate <= shiftDateKey(today, 1))
        ? 5
        : 3,
      "Navazuje další práce",
    );
  const check = checkOn(task);
  if (check && check <= today) add(3, "Čas ověřit odpověď");
  if (moves >= 2) add(2, "Opakovaně odloženo v Plánu");
  if (task.projectId) {
    const others = tasks.filter(
      (t) =>
        t.workspaceId === task.workspaceId &&
        t.projectId === task.projectId &&
        t.id !== task.id &&
        t.status !== "deleted",
    );
    if (others.length && others.every((t) => t.status === "done"))
      add(2, "Poslední otevřený úkol projektu");
  }
  if (task.starred) add(3, "Označeno jako Top");
  const last = getPragueDateKey(task.updatedAt || task.createdAt);
  if (last && last <= shiftDateKey(today, -14) && task.status === "doing")
    add(1, "Dlouho bez změny");
  if (blocked) reasons.unshift("Nejdřív vyřeš předpoklady");
  return {
    reasons,
    weight,
    level:
      weight >= 5
        ? "Vysoká"
        : weight >= 2
          ? "Střední"
          : weight
            ? "K revizi"
            : "Běžná",
  };
}
export function undoFields(before, after, current) {
  return Object.keys(after).every(
    (key) =>
      JSON.stringify(current[key] ?? null) ===
      JSON.stringify(after[key] ?? null),
  )
    ? Object.fromEntries(
        Object.keys(after).map((key) => [key, before[key] ?? null]),
      )
    : {};
}
export function sameWait(a, b) {
  return ["status", "waitingFor", "waitingContext"].every(
    (k) => JSON.stringify(a[k] ?? null) === JSON.stringify(b[k] ?? null),
  );
}
