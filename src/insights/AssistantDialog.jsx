import { normalize } from "../components/quickadd/suggestions.js";
import { useState, useMemo, useRef, useEffect } from "react";
import {
  Sparkles,
  ArrowUp,
  History,
  Copy,
  CalendarDays,
  Sun,
  SquarePen,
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
import {
  assistantIdeas,
  suggestSources,
  numbered,
  assistantRequest,
} from "./assistant.js";
import AssistantPlan from "./AssistantPlan.jsx";
import SavedChats from "./SavedChats.jsx";
import { planTargets } from "./assistantPlan.js";
import "./assistant.css";

function CopyAnswer({ answer }) {
  const [label, set] = useState("Kopírovat bez odkazů");
  return (
    <button
      type="button"
      className="za-copy"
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
      <Copy size={15} />
      {label}
    </button>
  );
}

const marks = {
  late: Clock3,
  waiting: Layers,
  blocked: Link2,
  plan: CalendarDays,
  today: Sun,
  summary: Sparkles,
};
function Welcome({ rows, choose }) {
  const ideas = assistantIdeas(rows);
  return (
    <section className="za-intro">
      <span className="za-orb">
        <Sparkles size={30} />
      </span>
      <h2>S čím ti můžu pomoct?</h2>
      <p>
        {ideas.length
          ? "Vyber si, čemu se chceš věnovat."
          : "V tomto prostoru zatím nemám dostupné podklady."}
      </p>
      <div className="za-ideas">
        {ideas.map((i) => {
          const Mark = marks[i.kind];
          return (
            <button
              type="button"
              className={"za-idea za-" + i.kind + "-idea"}
              key={i.kind}
              onClick={() => choose(i)}
            >
              <span>
                <Mark size={20} />
              </span>
              <b>{i.title}</b>
              <em>{i.count}</em>
              <small>
                {i.kind === "plan"
                  ? "Připravit návrh na příští týden"
                  : i.example}
              </small>
            </button>
          );
        })}
      </div>
    </section>
  );
}
export default function Assistant({ app, settings, close, turns, save }) {
  const [split, expand] = useState(false);
  const [archive, showArchive] = useState(false);
  const thread = useRef(null);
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
  const count = chosen.filter((r) => r.type === "task").length;
  const wide = split && !!targets?.length;
  useEffect(() => {
    const node = wide ? thread.current?.firstElementChild : thread.current;
    if (node) node.scrollTop = archive ? 0 : node.scrollHeight;
  }, [history.length, archive, targets?.length, wide]);
  function change(q) {
    expand(false);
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
      if (!targets?.length) change("");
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
        <div className="za-response">
          <span className="za-orb">
            <Sparkles size={18} />
          </span>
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
                  {part
                    .replace(/^###? +/gm, "")
                    .replace(/\*\*(.*?)\*\*/g, "$1")}
                </span>
              );
            })}
          </div>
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
          className={"za-window" + (wide ? " za-wide" : "")}
          action={
            <div className="za-nav">
              <button
                type="button"
                title="Moje uložené chaty"
                aria-label="Moje uložené chaty"
                aria-pressed={archive}
                onClick={() => showArchive(!archive)}
              >
                <History size={19} />
              </button>
              <button
                type="button"
                title="Nový chat"
                aria-label="Nový chat"
                disabled={busy}
                onClick={() => {
                  save([]);
                  change("");
                  showArchive(false);
                  input.current?.focus();
                }}
              >
                <SquarePen size={19} />
              </button>
            </div>
          }
        >
          <div className="za-body">
            {!ready ? (
              <p role="status">Načítám podklady…</p>
            ) : (
              <>
                <div className="za-stream" ref={thread}>
                  <div className="za-thread">
                    <div className="za-content">
                      {archive && (
                        <SavedChats
                          app={app}
                          history={history}
                          map={map}
                          busy={busy}
                          restore={(snapshot) => {
                            save(snapshot);
                            showArchive(false);
                            change("");
                          }}
                        />
                      )}
                      {history.length ? (
                        <>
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
                        !query.trim() &&
                        !archive && (
                          <Welcome
                            rows={rows}
                            choose={(idea) => {
                              change(idea.query);
                              pick(idea.keys);
                              input.current?.focus();
                            }}
                          />
                        )
                      )}
                      {turns.length && !history.length ? (
                        <small>Podklady se změnily. Začni novou otázkou.</small>
                      ) : null}
                      {(directory.error || graph.error) && (
                        <small>Část vazeb se nepodařilo načíst.</small>
                      )}
                      {targets?.length > 0 && (
                        <>
                          {history.at(-1)?.question !== query.trim() && (
                            <p className="za-q">{query}</p>
                          )}
                          <div className="za-response">
                            <span className="za-orb">
                              <Sparkles size={18} />
                            </span>
                            <div className="za-reply">
                              {count ? (
                                <>
                                  Ve výběru{" "}
                                  {count === 1
                                    ? "je 1 úkol"
                                    : count < 5
                                      ? "jsou " + count + " úkoly"
                                      : "je " + count + " úkolů"}
                                  . Před potvrzením můžeš{" "}
                                  {targets[0] ? "upravit dny nebo " : ""}některé
                                  úkoly vynechat.
                                </>
                              ) : (
                                "Vyber v podkladech úkoly k přesunu."
                              )}
                            </div>
                          </div>
                        </>
                      )}
                      {query.trim() && (
                        <details className="za-selection">
                          <summary>Podklady · {chosen.length}</summary>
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
                              Nenašel jsem odpovídající podklady. Zkus doplnit
                              název projektu nebo kontaktu.
                            </small>
                          )}
                        </details>
                      )}
                      {size > contextLimit && (
                        <small>
                          Pro AI zmenši výběr na 4 000 znaků.
                          {targets && " Přesun funguje i bez AI."}
                        </small>
                      )}
                      {busy && <p role="status">Připravuji odpověď…</p>}
                      {error && <p role="alert">{error}</p>}
                    </div>
                  </div>
                  <div className="za-work">
                    {" "}
                    {targets &&
                      (targets.length ? (
                        <AssistantPlan
                          key={JSON.stringify([
                            targets,
                            chosen.map((r) => r.key),
                          ])}
                          app={app}
                          wide={wide}
                          expand={expand}
                          rows={chosen}
                          targets={targets}
                        />
                      ) : (
                        <small>
                          Pro přesun zadej jeden cíl – dnes, zítra, den v týdnu,
                          příští týden nebo zásobník.
                        </small>
                      ))}
                  </div>
                </div>
                <div className="za-dock">
                  <div className="za-compose">
                    {" "}
                    <textarea
                      ref={input}
                      aria-label="Otázka pro Asistenta"
                      rows={2}
                      placeholder={
                        history.length
                          ? "Navázat otázkou…"
                          : "Napiš Asistentovi…"
                      }
                      maxLength={1500}
                      value={query}
                      disabled={busy}
                      onKeyDown={(e) => {
                        if (
                          e.key === "Enter" &&
                          (e.metaKey || e.ctrlKey) &&
                          !e.nativeEvent.isComposing
                        ) {
                          e.preventDefault();
                          send();
                        }
                      }}
                      onChange={(e) => {
                        type(e.target.value);
                        tell("");
                        if (!e.target.value.trim()) change("");
                      }}
                    />
                    <div className="za-bar">
                      {" "}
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
                      {!history.length && (
                        <small>
                          <Layers size={15} />{" "}
                          {query.trim()
                            ? "Podklady · " + chosen.length
                            : "Aktivní prostor"}
                        </small>
                      )}
                      <button
                        type="button"
                        className="za-send"
                        title="Zeptat se AI"
                        aria-label="Zeptat se AI"
                        disabled={
                          busy ||
                          !query.trim() ||
                          !chosen.length ||
                          size > contextLimit
                        }
                        onClick={send}
                      >
                        <ArrowUp size={21} />
                      </button>
                    </div>
                  </div>
                  <small>
                    {targets ? "Přesun potvrď zvlášť. " : ""}AI dostane otázku a
                    vybrané podklady.
                  </small>
                </div>
              </>
            )}
          </div>
        </Dialog>
      )}
    </DesignRoot>
  );
}
