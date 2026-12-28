import { normalize } from "../components/quickadd/suggestions.js";
import { czechStem } from "../components/quickadd/czechHistory.js";
import {
  getPragueDateKey,
  shiftDateKey,
} from "../services/taskStatsService.js";

const fillers = new Set(
  "na co od koho se mi to v ve kolem o pro s jsme najdi hledam ukaz zobraz posledni naposledy resili ohledne tykajici ulohy ukoly ukol ktere jake".split(
    " ",
  ),
);
const words = (text) =>
  normalize(text)
    .split(" ")
    .filter((w) => w && !fillers.has(w))
    .map(czechStem);
export function naturalSearch(
  raw,
  scope,
  items,
  app,
  entries,
  today = getPragueDateKey(Date.now()),
) {
  const q = normalize(raw);
  if (
    !["all", "project", "task", "note", "person"].includes(scope) ||
    /^[#>@]/.test(raw)
  )
    return null;
  const waiting = /\b(cekam|cekame|cekajici)\b/.test(q);
  const done = /\b(hotove|dokoncene|splnene)\b/.test(q);
  const stale =
    q.includes("projekt") && /dlouho|neposun|stoj[i]|neaktiv/.test(q);
  const recent = /naposledy|resili|posledni/.test(q);
  if (!(waiting || done || stale || recent || /^(najdi|ukaz|zobraz) /.test(q)))
    return null;
  const terms = words(
    q.replace(/\b(cekam|cekame|cekajici|hotove|dokoncene|splnene)\b/g, " "),
  );
  const has = (text) => {
    const tokens = words(text);
    return terms.every((w) => tokens.includes(w));
  };
  const contacts = entries.filter(
    (e) => terms.length && [e.name, ...e.aliases].some(has),
  );
  const tasks = new Map(
    app.tasks.filter((t) => t.status !== "deleted").map((t) => [t.id, t]),
  );
  const notes = new Map((app.notes || []).map((n) => [n.id, n]));
  const last = (t) => getPragueDateKey(t?.updatedAt || t?.createdAt) || "";
  const label = stale
    ? "Bez změny úkolů 14 dní"
    : waiting
      ? "Čekám na odpověď"
      : done
        ? "Dokončené úkoly"
        : recent
          ? "Naposledy upravené"
          : "Související výsledky";
  const list = items.filter((i) => {
    if (stale) {
      if (
        i.kind !== "project" ||
        !app.projects.some((p) => p.id === i.id && p.status === "active")
      )
        return false;
      const rows = [...tasks.values()].filter((t) => t.projectId === i.id);
      return (
        rows.some((t) => t.status !== "done") &&
        rows.every((t) => last(t) && last(t) <= shiftDateKey(today, -14))
      );
    }
    const t = i.kind === "task" ? tasks.get(i.id) : null;
    if (waiting && t?.status !== "waiting") return false;
    if (done && t?.status !== "done") return false;
    if (!t && i.kind !== "note" && i.kind !== "project") return false;
    return (
      has(
        [
          i.title,
          i.extra,
          i.meta,
          t?.waitingFor,
          t?.description,
          ...(t?.phases || []).map((p) => p.text),
        ].join(" "),
      ) ||
      contacts.some((e) =>
        t
          ? e.tasks.includes(i.id)
          : i.kind === "note" && e.notes.includes(i.id),
      )
    );
  });
  if (!waiting && !done && !stale)
    for (const e of contacts)
      list.push({
        kind: "person",
        id: e.id,
        title: e.name,
        meta: e.role_label || "Adresář",
        directory: true,
      });
  const date = (i) =>
    last(i.kind === "task" ? tasks.get(i.id) : notes.get(i.id));
  list.sort((a, b) => date(b).localeCompare(date(a)));
  const counts = {
    all: list.length,
    task: 0,
    project: 0,
    note: 0,
    person: 0,
    quick: 0,
    tag: 0,
    command: 0,
  };
  for (const item of list) counts[item.kind]++;
  const found = list.filter((i) => scope === "all" || scope === i.kind);
  return {
    counts,
    groups: found.length
      ? [
          {
            kind: "context",
            label,
            total: found.length,
            items: found.slice(0, 50),
          },
        ]
      : [],
  };
}
