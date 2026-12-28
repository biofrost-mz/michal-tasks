import { normalize } from "../components/quickadd/suggestions.js";

export function meetingItems(text, tasks, entries, project) {
  const plans = [];
  const lines = new Set(
    text
      .split(/[\n;]+|(?<=[.!?])\s+/u)
      .map((l) => l.trim().replace(/^[-•*]\s*/, ""))
      .filter(Boolean),
  );
  for (const line of lines) {
    const value = normalize(line);
    const email = line.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i)?.[0];
    const contacts = entries.filter((e) =>
      [e.name, ...e.aliases].some((n) =>
        (" " + value + " ").includes(" " + normalize(n) + " "),
      ),
    );
    const who = contacts.length === 1 ? contacts[0] : null;
    if (email && who && who.email !== email) {
      plans.push({ kind: "email", line, who, email });
      continue;
    }
    const matches = tasks.filter(
      (t) =>
        t.status !== "deleted" &&
        normalize(t.title).length >= 4 &&
        (" " + value + " ").includes(" " + normalize(t.title) + " "),
    );
    const exact = matches.filter((t) => t.projectId === project);
    const target =
      exact.length === 1 ? exact[0] : matches.length === 1 ? matches[0] : null;
    const complete =
      /\b(hotovo|dokonceno|splneno|vyreseno|hotove)\b/.test(value) &&
      !/\b(ne|neni|nebylo|jeste|zatim)\b/.test(value) &&
      !line.includes("?");
    const waiting = /\b(cekam|cekame|ceka se)\b/.test(value);
    const kind = target
      ? complete
        ? "done"
        : waiting
          ? "waiting"
          : "phase"
      : waiting
        ? "waitNew"
        : "new";
    if (
      (complete && !target) ||
      target?.status === "done" ||
      (!target && matches.length > 1)
    )
      continue;
    if (
      !target &&
      !waiting &&
      !/^(ukol|todo|zajistit|dodat|zavolat|napsat|poslat|pripravit|zkontrolovat|opravit|overit|domluvit|aktualizovat|vytvorit|kontaktovat|upravit|odeslat|naplanovat|proverit)\b/.test(
        value,
      )
    )
      continue;
    plans.push({
      kind,
      line,
      who,
      target,
      title: line.replace(/^(úkol|todo)\s*[:–-]\s*/i, ""),
      waitingFor: who?.name || line,
    });
  }
  return plans;
}
