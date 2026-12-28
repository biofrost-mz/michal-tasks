import { lazy, Suspense, useState } from "react";
import {
  Sparkles,
  ChevronDown,
  Copy,
  FileText,
  ListChecks,
  Users,
  Layers,
} from "lucide-react";
import { useApp } from "../context/AppContext.jsx";
import { useSpaceSettings } from "../context/workspacePreferences.js";
import { invokeAiTaskAssist } from "../services/aiService.js";
import { useContacts } from "../pages/tags/useContacts.js";
import { useGraph } from "./Dependencies.jsx";
import { contextSources, packContext, contextLimit } from "./context.js";
import "./context.css";

const Assistant = lazy(() => import("./AssistantDialog.jsx"));
const icons = {
  task: ListChecks,
  project: Layers,
  contact: Users,
  note: FileText,
};
export default function ContextPanel({ kind, id }) {
  const app = useApp();
  const { value, unreadable } = useSpaceSettings(
    app.userId,
    app.activeWorkspaceId,
  );
  const [open, toggle] = useState(false);
  if (
    !app.canEditContent ||
    !app.userId ||
    !app.activeWorkspaceId ||
    app.demo ||
    unreadable ||
    !value.features.ai
  )
    return null;
  return (
    <section className="zc-context">
      <button
        className="zc-head"
        type="button"
        aria-expanded={open}
        onClick={() => toggle(!open)}
      >
        <Sparkles size={17} />
        Podklady pro AI
        <ChevronDown size={16} />
      </button>
      {open && (
        <Picker
          key={[app.userId, app.activeWorkspaceId, kind, id].join("/")}
          app={app}
          settings={value}
          kind={kind}
          id={id}
        />
      )}
    </section>
  );
}
function Picker({ app, settings, kind, id }) {
  const directory = useContacts(app.activeWorkspaceId, true);
  const graph = useGraph(app);
  const [chat, launch] = useState(false),
    [turns, save] = useState([]);
  const [picked, set] = useState(null),
    [busy, wait] = useState(false),
    [answer, show] = useState(null),
    [notice, say] = useState("");
  const rows = contextSources(
    app,
    settings,
    kind,
    id,
    directory?.entries || [],
    graph,
  );
  const keys = picked ?? rows.slice(0, 1).map((r) => r.key);
  const content = packContext(rows, keys);
  const count = rows.filter((r) => keys.includes(r.key)).length;
  const valid = !!content && content.length <= contextLimit;
  const result = answer?.content === content ? answer.text : "";
  if (!directory || !graph.loaded)
    return <p role="status">Načítám souvislosti…</p>;
  if (!rows.length)
    return <p>Pro tento záznam nejsou dostupné podklady podle nastavení AI.</p>;
  async function summarize() {
    if (!valid || busy) return;
    wait(true);
    say("");
    show(null);
    try {
      const { data, error } = await invokeAiTaskAssist({
        action: "note_summary",
        note: { title: "Vybrané podklady", content },
      });
      if (error || typeof data?.result !== "string" || !data.result.trim())
        throw Error();
      show({ content, text: data.result.trim() });
    } catch {
      say("Shrnutí se nepodařilo získat. Zkus to znovu.");
    } finally {
      wait(false);
    }
  }
  function select(next) {
    set(next);
    say("");
    show(null);
  }
  return (
    <div className="zc-body">
      <button type="button" className="zc-primary" onClick={() => launch(true)}>
        <Sparkles size={16} />
        Otevřít v Asistentovi
      </button>
      {chat && (
        <Suspense fallback={null}>
          <Assistant
            key={JSON.stringify(settings.ai.excluded)}
            app={app}
            settings={settings}
            initialFocus={kind + "/" + id}
            turns={turns}
            save={save}
            close={() => launch(false)}
          />
        </Suspense>
      )}
      <small>
        AI dostane jen zaškrtnuté řádky. Vyber podklady pro krátké shrnutí a
        další krok.
      </small>
      {(directory.error || graph.error) && (
        <p role="status">Některé vazby se nepodařilo načíst.</p>
      )}
      <div className="zc-list">
        {rows.map((row) => {
          const Mark = icons[row.type];
          return (
            <label key={row.key}>
              <input
                type="checkbox"
                disabled={busy}
                checked={keys.includes(row.key)}
                onChange={(e) =>
                  select(
                    e.target.checked
                      ? [...keys, row.key]
                      : keys.filter((k) => k !== row.key),
                  )
                }
              />
              <Mark size={16} />
              <span>{row.text}</span>
            </label>
          );
        })}
      </div>
      <small>
        Vybráno {count} z {rows.length} · {content.length} / {contextLimit}{" "}
        znaků
      </small>
      {content.length > contextLimit && (
        <p role="alert">
          Odeber některé podklady, aby se do shrnutí vešly celé.
        </p>
      )}
      <button
        type="button"
        className="zc-primary"
        disabled={busy || !valid}
        onClick={summarize}
      >
        {busy ? "Připravuji…" : "Shrnout výběr"}
      </button>
      {result && (
        <div className="zc-answer" role="status">
          <strong>Shrnutí AI</strong>
          <p>{result}</p>
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(result);
                say("Zkopírováno");
              } catch {
                say("Vyber a zkopíruj text ručně.");
              }
            }}
          >
            <Copy size={15} /> Kopírovat
          </button>
        </div>
      )}
      {notice && <p role="status">{notice}</p>}
    </div>
  );
}
