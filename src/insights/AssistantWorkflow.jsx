import { useState } from "react";
import { normalize } from "../components/quickadd/suggestions.js";
import { commitments } from "./intelligence.js";

export function AssistantWorkflow({
  app,
  notes,
  projects,
  tasks,
  contact,
  scopeProject,
}) {
  const [batch, set] = useState(null),
    [busy, wait] = useState(false),
    [notice, say] = useState(""),
    [custom, write] = useState(null);
  const proposed =
    batch ??
    commitments(notes, tasks).map((p) => ({
      ...p,
      project: p.project || scopeProject || "",
    }));
  const selected = proposed.filter((p) => !p.skip);
  if (!proposed.length)
    return (
      <small>
        V zápisu jsem nenašel nové závazky. Zkus „Úkol: Připravit nabídku“ na
        samostatném řádku.
      </small>
    );
  function edit(i, patch) {
    set(proposed.map((p, j) => (i === j ? { ...p, ...patch } : p)));
    if (custom !== null)
      say("Upravenou zprávu jsem zachoval. Zkontroluj ji podle změn úkolů.");
  }
  const draft =
    custom ??
    [
      "Dobrý den,",
      "",
      "posílám přehled dalších kroků" +
        (contact ? " pro " + contact.title : "") +
        " podle zápisu:",
      ...selected.map((p) => "• " + p.title),
      "",
      "Můžete prosím potvrdit, že jsme na nic nezapomněli?",
      "Děkuji.",
    ].join("\n");
  async function apply() {
    if (busy || !app.canEditContent) return;
    const names = selected
      .filter((p) => !p.saved)
      .map((p) => normalize(p.title));
    if (
      names.some((n) => !n) ||
      new Set(names).size !== names.length ||
      tasks.some((t) => names.includes(normalize(t.title)))
    ) {
      say(
        "Některý název je prázdný nebo už existuje. Před uložením ho oprav nebo vynech.",
      );
      return;
    }
    wait(true);
    say("");
    const next = proposed.map((p) => ({ ...p }));
    set(next.map((p) => ({ ...p })));
    const known = new Set(tasks.map((t) => normalize(t.title)));
    try {
      for (const p of next) {
        if (p.skip || p.saved) continue;
        const title = p.title.trim();
        if (
          !title ||
          known.has(normalize(title)) ||
          (p.project && !projects.some((r) => r.id === p.project))
        ) {
          say(
            "Zkontroluj názvy, duplicity a projekty. Uložené kroky zůstávají hotové.",
          );
          break;
        }
        const task = app.addTask(
          {
            title,
            projectId: p.project || null,
            status: p.kind === "waitNew" ? "waiting" : "todo",
            waitingFor: p.kind === "waitNew" ? p.waitingFor : "",
            description: "Ze zápisu „" + p.source + "“",
            tagIds: [],
          },
          { recover: true, silent: true },
        );
        const result = await task?.persistPromise;
        if (!result?.ok) throw Error();
        p.saved = result.data?.queued ? "Čeká na synchronizaci" : "Uloženo";
        known.add(normalize(title));
      }
    } catch {
      say("Ukládání se zastavilo. Ověř úkoly před dalším pokusem.");
    } finally {
      set(next);
      wait(false);
    }
  }
  return (
    <section className="za-extra">
      <strong>1 · Zkontroluj nové úkoly</strong>
      <small>
        Z celého textu vybraných poznámek. Při úpravě výběru se návrh přepočítá.
      </small>
      {proposed.map((p, i) => (
        <fieldset key={i} disabled={busy || !!p.saved}>
          <label>
            <input
              type="checkbox"
              checked={!p.skip}
              onChange={(e) => edit(i, { skip: !e.target.checked })}
            />
            {p.saved || p.source} {p.kind === "waitNew" && "· Čekám"}
          </label>
          <input
            aria-label={"Název úkolu " + (i + 1)}
            className="za-filter"
            value={p.title}
            onChange={(e) => edit(i, { title: e.target.value })}
          />
          <select
            aria-label={"Projekt úkolu " + (i + 1)}
            value={p.project}
            onChange={(e) => edit(i, { project: e.target.value })}
          >
            <option value="">Bez projektu</option>
            {projects.map((r) => (
              <option value={r.id} key={r.key}>
                {r.title}
              </option>
            ))}
          </select>
        </fieldset>
      ))}
      <button
        type="button"
        className="za-confirm"
        disabled={
          busy ||
          !selected.some((p) => !p.saved) ||
          selected.some((p) => !p.title.trim())
        }
        onClick={apply}
      >
        Potvrdit vytvoření · {selected.filter((p) => !p.saved).length}
      </button>
      {notice && <small role="status">{notice}</small>}
      <strong>2 · Návrh zprávy</strong>
      <textarea
        rows={6}
        aria-label="Návrh zprávy"
        value={draft}
        onChange={(e) => write(e.target.value)}
      />
      {custom !== null && (
        <button
          type="button"
          onClick={() => {
            write(null);
            say("");
          }}
        >
          Obnovit zprávu podle úkolů
        </button>
      )}
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(draft);
            say("Zkopírováno. Zpráva nebyla odeslána.");
          } catch {
            say("Vyber a zkopíruj text ručně.");
          }
        }}
      >
        Zkopírovat zprávu
      </button>
    </section>
  );
}
