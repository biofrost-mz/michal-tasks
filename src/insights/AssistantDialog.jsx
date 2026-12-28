import { normalize } from "../components/quickadd/suggestions.js";
import { useState, useMemo, useRef, useEffect } from "react";
import {
  Sparkles,
  Send,
  RotateCcw,
  Clock3,
  Layers,
  Link2,
  ChevronRight,
} from "lucide-react";
import { DesignRoot } from "../design/DesignRoot.jsx";
import { Dialog } from "../design/Controls.jsx";
import { invokeProjectChat } from "../services/aiService.js";
import { useContacts } from "../pages/tags/useContacts.js";
import { DirectoryBrowser } from "../pages/tags/Directory.jsx";
import { useGraph } from "./Dependencies.jsx";
import { contextLimit, contextSources } from "./context.js";
import { suggestSources, numbered, assistantRequest } from "./assistant.js";
import AssistantPlan from "./AssistantPlan.jsx";
import SavedChats from "./SavedChats.jsx";
import { planTargets } from "./assistantPlan.js";
import "./assistant.css";

function CopyAnswer({ answer }) {
  const [label, set] = useState("Kopírovat bez odkazů");
  return (
    <button
      type="button"
      className="za-link"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(
            answer.replace(/ *\[\d+\]/g, "").trim(),
          );
          set("Zkopírováno");
        } catch {
          set("Kopírování selhalo. Vyber text ručně.");
        }
      }}
    >
      {label}
    </button>
  );
}

const presets = [
  [Clock3, "Na co čekám?"],
  [Link2, "Co je blokované?"],
  [Layers, "Co je po termínu?"],
  [Clock3, "Rozlož všechny úkoly po termínu na příští týden"],
  [Send, "Připrav zprávu o tom, na co čekám."],
];
export default function Assistant({ app, settings, close, turns, save }) {
  const directory = useContacts(app.activeWorkspaceId, true);
  const graph = useGraph(app);
  const [contact, visit] = useState(null);
  const [query, type] = useState(""),
    [selection, pick] = useState(null),
    [busy, wait] = useState(false),
    [error, tell] = useState("");
  const input = useRef(null),
    active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const rows = useMemo(
    () =>
      contextSources(
        app,
        settings,
        "workspace",
        null,
        directory?.entries || [],
        graph,
      ),
    [app, settings, directory, graph],
  );
  const map = new Map(rows.map((r) => [r.key, r]));
  const ready = !!directory && graph.loaded;
  const history =
    ready &&
    turns.every((t) => t.rows.every((r) => map.get(r.key)?.text === r.text))
      ? turns
      : [];
  const targets = planTargets(query);
  const [includeHistory, include] = useState(true);
  const suggested = suggestSources(
    rows,
    query,
    directory?.entries || [],
    includeHistory ? history.at(-1)?.rows : [],
  );
  const chosen = selection
    ? selection.map((k) => map.get(k)).filter(Boolean)
    : suggested;
  const [filter, search] = useState("");

  const variants = filter.trim()
    ? rows
        .filter((r) => normalize(r.text).includes(normalize(filter)))
        .slice(0, 30)
    : suggested;
  const options = [...new Set([...chosen, ...variants])];
  const size = numbered(chosen).length;
  function change(q) {
    type(q);
    pick(null);
    search("");
    tell("");
  }
  function open(r) {
    if (r.type === "contact") {
      visit(r.id);
      return;
    }
    close();
    if (r.type === "task") app.setTaskDetail(r.id);
    if (r.type === "project") app.openProject(r.id);
    if (r.type === "note") app.openNote(r.id);
  }
  async function send() {
    if (
      busy ||
      !ready ||
      !query.trim() ||
      !chosen.length ||
      size > contextLimit
    )
      return;
    wait(true);
    tell("");
    try {
      const { data, error } = await invokeProjectChat(
        assistantRequest(query, chosen, includeHistory ? history : []),
      );
      if (error || !data?.reply?.trim()) throw error || Error();
      if (!active.current) return;
      save(
        [
          ...history,
          { question: query.trim(), rows: chosen, answer: data.reply.trim() },
        ].slice(-8),
      );
      change("");
    } catch (e) {
      tell(
        e?.context?.status === 429
          ? "Limit AI je vyčerpaný. Zkus to později."
          : "Odpověď se nepodařilo načíst. Zkus otázku odeslat znovu.",
      );
    } finally {
      if (active.current) wait(false);
    }
  }
  function renderTurn(t) {
    return (
      <>
        <p className="za-q">{t.question}</p>
        <div className="za-reply">
          {t.answer.split(/(\[\d+\])/).map((part, i) => {
            const n = Number(part.slice(1, -1));
            if (i % 2)
              return t.rows[n - 1] ? (
                <button
                  type="button"
                  className="za-cite"
                  key={i}
                  title={t.rows[n - 1].title}
                  onClick={() => open(t.rows[n - 1])}
                >
                  {part}
                </button>
              ) : null;
            return (
              <span key={i}>
                {part.replace(/^###? +/gm, "").replace(/\*\*(.*?)\*\*/g, "$1")}
              </span>
            );
          })}
        </div>
        <CopyAnswer answer={t.answer} />
        <details>
          <summary>Podklady k odpovědi · {t.rows.length}</summary>
          {t.rows.map((r, i) => (
            <button
              type="button"
              className="za-link"
              key={r.key}
              onClick={() => open(r)}
            >
              [{i + 1}] {r.title}
              <ChevronRight size={15} />
            </button>
          ))}
        </details>
      </>
    );
  }
  return (
    <DesignRoot settings={app.uiSettings} className="za-root">
      {contact ? (
        <DirectoryBrowser
          app={app}
          initialId={contact}
          close={() => visit(null)}
        />
      ) : (
        <Dialog
          open
          title="Zentero Asistent"
          icon={Sparkles}
          onClose={close}
          className="za-window"
        >
          <div className="za-body">
            {!ready ? (
              <p role="status">Načítám podklady…</p>
            ) : (
              <>
                <SavedChats
                  app={app}
                  history={history}
                  map={map}
                  busy={busy}
                  restore={(snapshot) => {
                    save(snapshot);
                    change("");
                  }}
                />
                {history.length ? (
                  <>
                    <div className="za-tools">
                      <small>Konverzace v tomto prostoru</small>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          save([]);
                          change("");
                        }}
                      >
                        <RotateCcw size={14} /> Nový chat
                      </button>
                    </div>
                    {history.length > 1 && (
                      <details>
                        <summary>
                          Předchozí otázky · {history.length - 1}
                        </summary>
                        {history.slice(0, -1).map((t, i) => (
                          <article key={i}>{renderTurn(t)}</article>
                        ))}
                      </details>
                    )}
                    <article aria-live="polite">
                      {renderTurn(history.at(-1))}
                    </article>
                  </>
                ) : (
                  <>
                    <strong>S čím ti můžu pomoct?</strong>
                    <small>
                      Zeptat se můžeš na úkoly, projekty, kontakty i poznámky v
                      tomto prostoru.
                    </small>
                    {presets.map(([_Mark, q]) => (
                      <button
                        type="button"
                        className="za-link"
                        key={q}
                        disabled={busy}
                        onClick={() => {
                          change(q);
                          input.current?.focus();
                        }}
                      >
                        <_Mark size={17} />
                        {q}
                        <ChevronRight size={16} />
                      </button>
                    ))}
                  </>
                )}
                {turns.length && !history.length ? (
                  <small>Podklady se změnily. Začni novou otázkou.</small>
                ) : null}
                {(directory.error || graph.error) && (
                  <small>Část vazeb se nepodařilo načíst.</small>
                )}
                <textarea
                  ref={input}
                  aria-label="Otázka pro Asistenta"
                  rows={2}
                  placeholder={
                    history.length
                      ? "Navázat otázkou…"
                      : "Co řeším s Elischkou?"
                  }
                  maxLength={1500}
                  value={query}
                  disabled={busy}
                  onChange={(e) => {
                    type(e.target.value);
                    tell("");
                    if (!e.target.value.trim()) change("");
                  }}
                />
                {query.trim() && (
                  <details open className="za-selection">
                    <summary>Podklady pro AI · {chosen.length}</summary>
                    {selection && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          pick(null);
                          search("");
                        }}
                      >
                        Obnovit návrhy podle otázky
                      </button>
                    )}
                    <input
                      type="search"
                      className="za-filter"
                      aria-label="Najít další podklady"
                      placeholder="Přidat další podklady…"
                      value={filter}
                      disabled={busy}
                      onChange={(event) => search(event.target.value)}
                    />
                    <div className="za-scroll">
                      {options.map((r) => (
                        <label key={r.key}>
                          <input
                            type="checkbox"
                            disabled={busy}
                            checked={chosen.includes(r)}
                            onChange={(e) =>
                              pick(
                                e.target.checked
                                  ? [...chosen.map((x) => x.key), r.key]
                                  : chosen
                                      .filter((x) => x !== r)
                                      .map((x) => x.key),
                              )
                            }
                          />
                          {r.text}
                        </label>
                      ))}
                    </div>
                    {!options.length && (
                      <small>
                        Nenašel jsem odpovídající podklady. Zkus doplnit název
                        projektu nebo kontaktu.
                      </small>
                    )}
                    {size > contextLimit && (
                      <small>
                        Pro dotaz na AI zmenši výběr na 4 000 znaků.
                        {targets && " Přesun v Plánu funguje i bez AI."}
                      </small>
                    )}
                  </details>
                )}
                {targets &&
                  (targets.length ? (
                    <AssistantPlan
                      key={JSON.stringify([targets, chosen.map((r) => r.key)])}
                      app={app}
                      rows={chosen}
                      targets={targets}
                    />
                  ) : (
                    <small>
                      Pro přesun zadej jeden cíl – dnes, zítra, den v týdnu,
                      příští týden nebo zásobník.
                    </small>
                  ))}
                {history.length > 0 && (
                  <label className="za-memory">
                    <input
                      type="checkbox"
                      checked={includeHistory}
                      disabled={busy}
                      onChange={(e) => include(e.target.checked)}
                    />{" "}
                    Připojit poslední dvě výměny z chatu
                  </label>
                )}
                <small>
                  {targets && "Přesun potvrď zvlášť. "}AI dostane otázku a
                  vybrané podklady. Odpověď si ověř v podkladech.
                </small>
                {error && <p role="alert">{error}</p>}
                <button
                  type="button"
                  className="za-send"
                  disabled={
                    busy ||
                    !query.trim() ||
                    !chosen.length ||
                    size > contextLimit
                  }
                  onClick={send}
                >
                  <Send size={16} />
                  {busy ? "Připravuji odpověď…" : "Zeptat se"}
                </button>
              </>
            )}
          </div>
        </Dialog>
      )}
    </DesignRoot>
  );
}
