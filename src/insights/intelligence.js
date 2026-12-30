import { getPragueDateKey } from "../services/taskStatsService.js";
import { normalize } from "../components/quickadd/suggestions.js";
import { czechStem } from "../components/quickadd/czechHistory.js";
import { meetingItems } from "./meeting.js";
import { stripNotePlainText } from "../services/noteRelationsService.js";
import { postponements } from "../pages/plan/scheduleAdvice.js";

// Czech concept families complement exact phrases and inflected forms.
const families = [
  /^(faktur|vyuctov|platb|uhrad|zaplac|zaplat)/,
  /^(porad|schuz|jednan|meeting|zapis)/,
  /^(programat|vyvoj|developer|kodovan)/,
  /^(oprava|opravit|chyba|chyby|chybou|bug|zavad|defekt)/,
  /^(rozpoc|nabidk|nacen|kalkulac)/,
  /^(odesl|zaslat|poslat|posil)/,
  /^(urgenc|urgov|pripomen|upom)/,
  /^(grafik|design|vizual)/,
  /^(klient|zakaznik|odberatel)/,
  /^(schval|odsouhlas|potvrzen)/,
];
export function concepts(text) {
  return new Set(
    normalize(text)
      .split(" ")
      .filter(
        (t) =>
          t.length >= 3 &&
          !/^(pro|jak|kdo|mam|vse|jsou|kde|kdy|pres|najdi|ukaz|ukoly|podle|ktere|vsechny|moje|zpravu|priprav|udelat)$/.test(
            t,
          ),
      )
      .map((t) => {
        const index = families.findIndex((f) => f.test(t));
        return index < 0 ? czechStem(t) : "#" + index;
      }),
  );
}
export function relevance(row, q) {
  const terms = concepts(q),
    title = concepts(row.title),
    content = concepts(row.text);
  let score = 0;
  for (const t of terms) score += title.has(t) ? 4 : content.has(t) ? 1 : 0;
  const phrase = normalize(q);
  return score + (phrase && normalize(row.text).includes(phrase) ? 10 : 0);
}
export function ranked(rows, q) {
  return rows
    .map((row) => ({ row, score: relevance(row, q) }))
    .filter((x) => x.score)
    .sort(
      (a, b) =>
        b.score - a.score ||
        (a.row.status === "done") - (b.row.status === "done") ||
        b.row.updated - a.row.updated,
    )
    .map((x) => x.row);
}

// The allowlist is always built before following any edge.
export function relationships(rows, entries, graph) {
  const links = new Map(rows.map((r) => [r.key, new Map()]));
  function join(a, b, why, reverse = why) {
    if (links.has(a) && links.has(b) && a !== b) {
      links.get(a).set(b, why);
      links.get(b).set(a, reverse);
    }
  }
  for (const r of rows) {
    for (const p of r.projects || [])
      join(r.key, "project/" + p, "Projekt", "V projektu");
    for (const t of r.tasks || [])
      join(r.key, "task/" + t, "Úkol ze zápisu", "Související zápis");
    if (r.type === "task")
      for (const prior of graph.before.get(r.id) || [])
        join(r.key, "task/" + prior.id, "Předchází", "Navazuje");
  }
  for (const e of entries) {
    for (const id of e.tasks || [])
      join("contact/" + e.id, "task/" + id, "Propojený úkol", "Kontakt");
    for (const id of e.notes || [])
      join("contact/" + e.id, "note/" + id, "Poznámka kontaktu", "Kontakt");
  }
  return links;
}
export function relatedRows(chosen, links, map) {
  const seen = new Set(chosen.map((r) => r.key)),
    out = [];
  for (const root of chosen)
    for (const [key, reason] of links.get(root.key) || []) {
      if (!seen.has(key) && map.has(key)) {
        seen.add(key);
        out.push({ row: map.get(key), reason: reason + " · " + root.title });
      }
    }
  return out;
}
export function noteText(content) {
  return String(content || "")
    .replace(/<br\s*\/?>|<\/(?:p|div|li|h[1-6])>/gi, "\n")
    .split("\n")
    .map(stripNotePlainText)
    .join("\n");
}
export function commitments(notes, tasks) {
  const seen = new Set(),
    out = [];
  for (const n of notes) {
    const project = n.projects?.length === 1 ? n.projects[0] : null;
    for (const point of meetingItems(noteText(n.content), tasks, [], project)) {
      if (!["new", "waitNew"].includes(point.kind)) continue;
      const key = normalize(point.title);
      if (
        !key ||
        seen.has(key) ||
        tasks.some((t) => normalize(t.title) === key)
      )
        continue;
      seen.add(key);
      out.push({ ...point, project, source: n.title });
    }
  }
  return out;
}
export function signals(rows, events, now = Date.now()) {
  const tasks = rows.filter((r) => r.type === "task" && r.status !== "done");
  const moves = postponements(events),
    out = [];
  const add = (kind, title, reason, query, group) => {
    if (group.length)
      out.push({
        kind,
        title,
        example: reason,
        query,
        count: group.length,
        keys: group.map((r) => r.key),
      });
  };
  const old = (r, days) => r.updated > 0 && now - r.updated >= days * 86400000;
  add(
    "delayed",
    "Opakované odklady",
    "Alespoň 2 odklady v posledních 50 změnách Plánu",
    "Navrhni menší kroky pro odkládané úkoly.",
    tasks.filter((t) => moves.get(t.id) >= 2),
  );
  add(
    "remind",
    "Připravit urgenci",
    "Nastal den kontroly nebo čekáš alespoň týden",
    "Napiš zdvořilou urgenci k vybraným úkolům.",
    tasks.filter((t) => t.status === "waiting" && (t.checkOn ? t.checkOn <= getPragueDateKey(now) : old(t, 7))),
  );
  add(
    "ready",
    "Odblokované úkoly",
    "Předpoklady jsou hotové",
    "Jak začít s odblokovanými úkoly?",
    tasks.filter((t) => t.unlocked),
  );
  const names = new Map();
  for (const t of tasks) {
    const k = [...concepts(t.title)].sort().join(" ");
    if (!k.includes(" ")) continue;
    if (!names.has(k)) names.set(k, []);
    names.get(k).push(t);
  }
  add(
    "similar",
    "Možné duplicity",
    "Shodné klíčové pojmy v názvu",
    "Porovnej úkoly a navrhni, co lze sloučit. Nic nemaž.",
    [...names.values()].filter((g) => g.length > 1).flat(),
  );
  const active = new Set(
    rows.filter((r) => !old(r, 14)).flatMap((r) => r.projects || []),
  );
  add(
    "idle",
    "Projekty bez pohybu",
    "14 dní bez změny projektu, úkolu či zápisu",
    "Navrhni další krok pro tyto projekty.",
    rows.filter((r) => r.type === "project" && old(r, 14) && !active.has(r.id)),
  );
  add(
    "notes",
    "Závazky ze zápisů",
    "Poznámky obsahují možné další kroky",
    "Vytvoř úkoly z poznámek a připrav zprávu.",
    rows.filter((r) => r.hasActions),
  );
  return out;
}
export function memoryRows(facts, map) {
  return facts
    .filter((f) => !f.anchor || map.has(f.anchor))
    .map((f) => ({
      type: "memory",
      id: f.id,
      key: "memory/" + f.id,
      title: f.text,
      text:
        "Paměť · " + (f.anchor ? map.get(f.anchor).title + " · " : "") + f.text,
      anchor: f.anchor,
    }));
}

// Stable passage keys keep citations restorable without storing the source text.
export function passages(rows, notes, events) {
  const out = [],
    byTask = new Map();
  for (const event of events) {
    const labels = {
      done: "Hotovo",
      doing: "Dělám",
      waiting: "Čekám",
      todo: "K řešení",
    };
    const time = Date.parse(event.occurred_at);
    if (!Number.isFinite(time) || !Object.hasOwn(labels, event.new_value))
      continue;
    const lines = byTask.get(event.task_id) || [];
    if (lines.length < 5)
      lines.push(
        new Date(time).toLocaleDateString("cs-CZ", {
          timeZone: "Europe/Prague",
        }) +
          " · " +
          labels[event.new_value],
      );
    byTask.set(event.task_id, lines);
  }
  for (const r of rows) {
    if (r.type === "task" && byTask.has(r.id)) {
      out.push({
        type: "event",
        id: r.id,
        key: "event/" + r.id,
        title: r.title,
        anchor: r.key,
        text:
          "Historie stavu · " + r.title + " · " + byTask.get(r.id).join(" / "),
      });
    }
    if (r.type !== "note") continue;
    const text = stripNotePlainText(notes.get(r.id)?.content);
    for (let start = 330; start < text.length - 30; start += 330) {
      out.push({
        type: "passage",
        anchor: r.key,
        id: r.id,
        key: "passage/" + r.id + "/" + start,
        title: r.title,
        text: "Výňatek · " + r.title + " · …" + text.slice(start, start + 360),
      });
    }
  }
  return out;
}

// Infer candidates from repeated, visible evidence only. Saving is opt-in.
export function patterns(rows, entries, tasks, tags) {
  const allowed = new Map(rows.map((r) => [r.key, r]));
  const byId = new Map(
    tasks.filter((t) => allowed.has("task/" + t.id)).map((t) => [t.id, t]),
  );
  const labels = new Map(tags.map((t) => [t.id, t.name]));
  const result = [];
  for (const e of entries) {
    const anchor = "contact/" + e.id;
    if (!allowed.has(anchor)) continue;
    const linked = [...new Set(e.tasks || [])]
      .map((id) => byId.get(id))
      .filter(Boolean);
    if (linked.length < 2) continue;
    const counts = new Map();
    function count(label) {
      counts.set(label, (counts.get(label) || 0) + 1);
    }
    for (const task of linked) {
      const project = allowed.get("project/" + task.projectId);
      if (project) count("projekt " + project.title);
      if (task.priority === "high") count("vysoká priorita");
      for (const tag of new Set(task.tagIds || []))
        if (labels.get(tag)) count("štítek #" + labels.get(tag));
    }
    for (const [label, n] of counts)
      if (n >= 2 && n >= linked.length * 0.6)
        result.push({
          anchor,
          text:
            e.name +
            " · " +
            label +
            " (" +
            n +
            " z " +
            linked.length +
            " úkolů)",
          evidence: n,
        });
  }
  return result.sort((a, b) => b.evidence - a.evidence).slice(0, 6);
}

export function workflowSources(query, rows, entries) {
  const q = normalize(query);
  const hasName = (name, text) =>
    name && (" " + text + " ").includes(" " + normalize(name) + " ");
  const recipients = entries.filter((e) =>
    [e.name, ...(e.aliases || [])].some((n) => hasName(n, q)),
  );
  const contacts = rows.filter(
    (r) => r.type === "contact" && recipients.some((e) => e.id === r.id),
  );
  const projects = rows.filter(
    (r) => r.type === "project" && hasName(r.title, q),
  );
  let notes = rows.filter((r) => r.type === "note");
  if (projects.length)
    notes = notes.filter((r) =>
      projects.some((p) => r.projects.includes(p.id)),
    );
  if (recipients.length)
    notes = notes.filter((r) =>
      recipients.some(
        (e) =>
          e.notes?.includes(r.id) ||
          [e.name, ...(e.aliases || [])].some((n) =>
            hasName(n, normalize(r.text)),
          ),
      ),
    );
  if (/schuz|porad|meeting/.test(q))
    notes = notes.filter((r) =>
      /schuz|porad|meeting|jednan|zapis/.test(normalize(r.text)),
    );
  notes.sort((a, b) => b.updated - a.updated);
  if (/posledni|nejnovejsi/.test(q)) notes = notes.slice(0, 1);
  else notes = notes.filter((r) => r.hasActions);
  return [...notes, ...contacts, ...projects];
}
