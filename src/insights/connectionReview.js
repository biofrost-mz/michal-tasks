import { normalize } from "../components/quickadd/suggestions.js";
import { historyTerms } from "../components/quickadd/czechHistory.js";

const actions = new Map([
  ["pripravit", 1],
  ["vytvorit", 1],
  ["sepsat", 1],
  ["navrhnout", 1],
  ["zkontrolovat", 2],
  ["overit", 2],
  ["schvalit", 3],
  ["poslat", 4],
  ["odeslat", 4],
  ["zverejnit", 4],
  ["publikovat", 4],
  ["nasadit", 4],
]);
const ignored = new Set("novy nova nove dalsi pro podle ukol".split(" "));

function info(row) {
  const title = normalize(row.title);
  const words = title.split(" ");
  const stage = actions.get(words[0]);
  const terms = historyTerms(
    title,
    (w) => w.length >= 3 && !ignored.has(w) && !actions.has(w),
  ).stems;
  return {
    row,
    title,
    stage,
    terms,
    numbers: title.match(/\d+/g)?.join(",") || "",
  };
}

// Jen položky povolené v aktuálním kontextu Asistenta. Žádné automatické zápisy.
export function connectionReview(
  rows,
  entries,
  graph,
  space,
  recurring = new Set(),
) {
  if (!space) return [];
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const results = new Map();
  function add(kind, a, b, reason, score) {
    const id = [kind, a.key, b.key].join("|");
    if (!results.has(id)) results.set(id, { id, kind, a, b, reason, score });
  }
  const index = new Map();
  const open = rows.filter(
    (r) =>
      r.type === "task" &&
      !["done", "deleted"].includes(r.status) &&
      !recurring.has(r.id),
  );
  for (const task of open) {
    const current = info(task);
    if (!current.terms.size || current.title.length < 6) continue;
    const project = task.projects[0] || "";
    const candidates = new Set();
    for (const key of ["=" + current.title, ...current.terms]) {
      const bucket = project + "/" + key;
      if (!index.has(bucket)) index.set(bucket, []);
      const prev = index.get(bucket);
      for (const item of prev.slice(-40)) candidates.add(item);
      prev.push(current);
    }
    for (const other of candidates) {
      if (other.numbers !== current.numbers) continue;
      const exact = other.title === current.title;
      const shared = [...current.terms].filter((w) =>
        other.terms.has(w),
      ).length;
      const sameObject =
        shared >= 2 &&
        shared / Math.max(current.terms.size, other.terms.size) >= 0.75;
      const name = byKey.get("project/" + project)?.title;
      const context = name ? " · " + name : "";
      if (
        exact ||
        (sameObject &&
          current.stage &&
          current.stage === other.stage &&
          (current.title.split(" ")[0] === other.title.split(" ")[0] ||
            [current.title, other.title].every((t) =>
              /^(poslat|odeslat) /.test(t),
            )))
      ) {
        if (task.due && other.row.due && task.due !== other.row.due) continue;
        add(
          "duplicate",
          other.row,
          task,
          (exact ? "Stejný název" : "Podobná činnost i předmět") + context,
          exact ? 100 : 80,
        );
      } else if (
        project &&
        sameObject &&
        current.stage &&
        other.stage &&
        current.stage !== other.stage &&
        graph.loaded &&
        !graph.error
      ) {
        const [prior, next] =
          current.stage < other.stage ? [task, other.row] : [other.row, task];
        if (
          (prior.due && next.due && prior.due > next.due) ||
          graph.excluded(next.id).has(prior.id)
        )
          continue;
        add(
          "sequence",
          prior,
          next,
          "Podle názvů by druhý úkol mohl počkat na první" + context,
          85,
        );
      }
    }
  }

  const notes = rows.filter((r) => r.type === "note");
  const aliases = new Map();
  const contacts = entries.filter(
    (e) => e.workspace_id === space && byKey.has("contact/" + e.id),
  );
  for (const e of contacts) {
    for (const value of [e.name, ...(e.aliases || [])]) {
      const key = normalize(value);
      if (key.length < 4 || (e.kind === "person" && !key.includes(" ")))
        continue;
      if (!aliases.has(key)) aliases.set(key, new Set());
      aliases.get(key).add(e.id);
    }
  }
  for (const e of contacts) {
    const contact = byKey.get("contact/" + e.id);
    const evidence = new Map();
    for (const key of [
      ...e.tasks.map((id) => "task/" + id),
      ...e.notes.map((id) => "note/" + id),
    ]) {
      const item = byKey.get(key);
      for (const pid of item?.projects || []) {
        const p = byKey.get("project/" + pid);
        if (!p) continue;
        if (!evidence.has(p)) evidence.set(p, new Set());
        evidence.get(p).add(item);
      }
    }
    for (const [project, items] of evidence) {
      if (items.size < 2) continue;
      const suggestion = "Potvrzené vazby na položky projektu · " + items.size;
      add(
        "project",
        contact,
        project,
        suggestion,
        55 + Math.min(items.size, 10),
      );
    }
    const names = [e.name, ...(e.aliases || [])]
      .map(normalize)
      .filter((n) => aliases.get(n)?.size === 1);
    for (const n of notes) {
      if (e.notes.includes(n.id)) continue;
      const text = " " + normalize(n.title + " " + n.text) + " ";
      const mentioned = names.some((name) => text.includes(" " + name + " "));
      const linked = n.tasks.some(
        (id) => byKey.has("task/" + id) && e.tasks.includes(id),
      );
      if (mentioned || linked)
        add(
          "note",
          contact,
          n,
          mentioned
            ? "Zmínka v poznámce"
            : "Poznámka odkazuje na úkol kontaktu",
          mentioned ? 90 : 75,
        );
    }
  }
  const sorted = [...results.values()].sort(
    (a, b) => b.score - a.score || a.id.localeCompare(b.id),
  );
  return ["duplicate", "sequence", "note", "project"].flatMap((kind) =>
    sorted.filter((r) => r.kind === kind).slice(0, 3),
  );
}
