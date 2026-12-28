import { invokeAiTaskAssist } from "../services/aiService.js";
import { parseAiJsonResult } from "../utils/aiErrors.js";
import { useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { uuid4 } from "../utils.js";
import { saveDirectory } from "../services/directoryService.js";
import { meetingItems } from "./meeting.js";
import { ChoiceFields, useChoices, savedChoice } from "./ChoiceFields.jsx";

const labels = {
  email: "Upravit e-mail kontaktu",
  new: "Nový úkol",
  waitNew: "Nový čekající úkol",
  done: "Dokončit úkol",
  waiting: "Přepnout na Čekám",
  phase: "Přidat do průběhu",
};
function Point({ row, app, model, project }) {
  const { kind, target, who, line } = row;
  const [state, set] = useState(""),
    [contact, pick] = useState(null);
  const [form, change] = useState({
    title: row.title || "",
    description: "",
    projectId: project || null,
    tagIds: [],
    waitingFor: kind === "waitNew" ? row.waitingFor : "",
  });
  const create = kind === "new" || kind === "waitNew";
  const patch = (k, v) => change((old) => ({ ...old, [k]: v }));
  async function apply() {
    set("busy");
    try {
      if (kind === "email") {
        await saveDirectory(app.activeWorkspaceId, who, {
          ...who,
          email: row.email,
        });
        window.dispatchEvent(new Event("zentero:directory-updated"));
      } else if (create) {
        const task = app.addTask(
          {
            ...form,
            title: form.title.trim(),
            status: kind === "new" ? "todo" : "waiting",
          },
          { recover: true, silent: true },
        );
        const result = await task?.persistPromise;
        if (!task || !result?.ok) throw Error();
        if (result.data?.queued) {
          set("queued");
          return;
        }
        try {
          await savedChoice(
            app,
            task.id,
            form.title,
            contact,
            model.space.suggestions !== false,
          );
        } catch {
          set("partial");
          return;
        }
      } else {
        const phase = { id: uuid4(), date: Date.now(), text: line };
        const result = await app.updateTask(target.id, (t) =>
          t.status !== target.status
            ? null
            : {
                phases: [...(t.phases || []), phase],
                ...(kind === "done"
                  ? { status: "done" }
                  : kind === "waiting"
                    ? { status: "waiting", waitingFor: row.waitingFor }
                    : {}),
              },
        );
        if (!result?.ok) throw Error();
      }
      set("ok");
    } catch {
      set("error");
    }
  }
  if (state === "skip") return null;
  return (
    <section className="zi-panel">
      <strong>
        {row.ai ? "AI · " : ""}
        {labels[kind]}
        {target
          ? " · " + target.title
          : kind === "email"
            ? " · " + who.name
            : ""}
      </strong>
      <small>{line}</small>
      {kind === "email" && who.email && <small>Dosud · {who.email}</small>}
      {["ok", "partial", "queued"].includes(state) ? (
        <small role="status">
          {state === "ok"
            ? "✓ Uloženo"
            : state === "queued"
              ? "Čeká na synchronizaci. Vazbu ověř v detailu."
              : "Úkol uložen. Kontakt připoj v detailu."}
        </small>
      ) : (
        <>
          {create && (
            <fieldset
              style={{ border: 0, minWidth: 0, padding: 0 }}
              disabled={state === "busy"}
            >
              <textarea
                aria-label="Název nového úkolu"
                value={form.title}
                onChange={(e) => patch("title", e.target.value)}
              />
              <ChoiceFields
                model={model}
                form={form}
                change={patch}
                contact={contact}
                pickContact={pick}
              />
              {form.projectId && (
                <button onClick={() => patch("projectId", null)}>
                  × {app.projects.find((p) => p.id === form.projectId)?.name}
                </button>
              )}
              {form.tagIds.map((id) => (
                <button
                  key={id}
                  onClick={() =>
                    patch(
                      "tagIds",
                      form.tagIds.filter((t) => t !== id),
                    )
                  }
                >
                  × {app.tags.find((t) => t.id === id)?.name}
                </button>
              ))}
            </fieldset>
          )}
          {state === "error" && (
            <small role="alert">
              Změnu se nepodařilo uložit. Zkontroluj aktuální údaje.
            </small>
          )}
          <div className="zi-line">
            <button
              disabled={
                state === "busy" ||
                !app.canEditContent ||
                (create && !form.title.trim())
              }
              onClick={apply}
            >
              Potvrdit
            </button>
            <button disabled={state === "busy"} onClick={() => set("skip")}>
              Přeskočit
            </button>
          </div>
        </>
      )}
    </section>
  );
}
export default function MeetingReview({ getNote, project, enabled }) {
  const app = useApp(),
    model = useChoices(app);
  const [rows, show] = useState(null);
  const [busy, wait] = useState(false),
    [error, warn] = useState("");
  if (!app.canEditContent) return null;
  async function review(useAI) {
    warn("");
    const note = getNote();
    const extract = (text) =>
      meetingItems(text, app.tasks, model.directory?.entries || [], project);
    const points = extract(note.content);
    if (useAI) {
      wait(true);
      try {
        const { data, error } = await invokeAiTaskAssist({
          action: "note_extract_tasks",
          note,
        });
        if (error || data?.error) throw Error();
        const raw = parseAiJsonResult(data.result);
        if (!Array.isArray(raw)) throw Error();
        for (const title of raw
          .filter((t) => typeof t === "string" && t.trim())
          .slice(0, 20)) {
          const [point] = extract("Úkol: " + title.trim());
          if (
            !point ||
            point.target ||
            point.kind === "email" ||
            points.some(
              (p) => p.title?.toLowerCase() === title.trim().toLowerCase(),
            )
          )
            continue;
          points.push({ ...point, ai: true });
        }
      } catch {
        warn("AI návrhy nejsou dostupné. Zobrazuji místní rozbor.");
      } finally {
        wait(false);
      }
    }
    show(points);
  }
  return (
    <div className="zi-panel">
      <button
        onClick={() => (rows ? show(null) : review(false))}
        disabled={busy}
      >
        {rows ? "Zavřít návrhy" : "Zpracovat zápis ze schůzky"}
      </button>
      {enabled && !rows && (
        <div>
          <button disabled={busy} onClick={() => review(true)}>
            {busy ? "Hledám další úkoly…" : "Zpracovat i s AI"}
          </button>
          <small>
            AI vyhledá další úkoly v prvních 4 000 znacích. Stav a kontakty
            kontroluje místní rozbor.
          </small>
        </div>
      )}
      {error && <small role="alert">{error}</small>}
      {model.directory?.error && <small>Adresář se nepodařilo načíst.</small>}
      {rows && (
        <small>
          {rows.length
            ? "Potvrď jednotlivé změny ze zápisu."
            : "Zkus samostatné řádky, třeba „Úkol: Připravit nabídku“ nebo „Hotovo: Připravit nabídku“."}
        </small>
      )}
      {rows?.map((row, i) => (
        <Point key={i} row={row} app={app} model={model} project={project} />
      ))}
    </div>
  );
}
