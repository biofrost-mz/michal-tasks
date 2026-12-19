import { useEffect, useRef, useState } from "react";
import {
  Sparkles,
  Plus,
  History,
  ArrowUp,
  Copy,
  RotateCcw,
  BookOpen,
  SlidersHorizontal,
  MessageSquare,
  NotebookPen,
  ListChecks,
  Trash2,
  Lock,
} from "lucide-react";
import { Dialog, IconButton } from "../../design/Controls.jsx";
import { Button } from "../../components/ui/index.js";
import { uuid4 } from "../../utils.js";
import { supabase } from "../../supabase.js";
import {
  readConversations,
  saveTurn,
  deleteConversation,
} from "../../services/projectChatService.js";
import {
  sources,
  selection,
  requestFor,
  mentions,
  conversations,
} from "./assistant.js";
import {
  Action,
  markdown,
  Scope,
  Source,
  SourceDetails,
} from "./ChatTools.jsx";
import "./assistant.css";

const prompts = [
  "Na co se dnes zaměřit?",
  "Zpráva klientovi",
  "Plán na zítřek",
  "Shrnout poznámky",
  "Co hoří?",
  "Co čeká na potvrzení?",
];
export default function ProjectAssistant({ app, p, notes }) {
  const { activeWorkspaceId: workspaceId, userId, canEditContent } = app;
  const scope = { workspaceId, userId, projectId: p.id };
  const [state, set] = useState({ rows: [], loading: true }),
    [limit, setLimit] = useState(50);
  const [thread, select] = useState(undefined),
    [keys, choose] = useState(null),
    [input, type] = useState(""),
    [pending, wait] = useState(""),
    [modal, show] = useState(null),
    [notice, tell] = useState(""),
    [failure, fail] = useState(""),
    [unsaved, hold] = useState(null),
    [model, setModel] = useState("");
  const stream = useRef(),
    box = useRef(),
    mounted = useRef(false),
    lock = useRef(false);
  const items = sources(p, notes, workspaceId),
    chosen = selection(items, keys);
  const threads = conversations(state.rows),
    current = threads.find((t) => t.id === thread);
  const messages = current?.messages || [];
  const busy = state.loading || !!pending,
    can = canEditContent && !!userId && !!workspaceId;
  const close = () => show(null);
  function switchTo(id) {
    select(id);
    setModel("");
    type("");
    fail("");
    tell("");
    close();
  }
  useEffect(() => {
    let alive = true;
    mounted.current = true;
    if (userId && workspaceId)
      readConversations({ workspaceId, userId, projectId: p.id }, limit)
        .then((result) => {
          if (!alive) return;
          set(result);
          select((id) =>
            id === undefined && result.rows.length
              ? result.rows.at(-1).thread_id || null
              : id,
          );
        })
        .catch(() => {
          if (alive) set((prev) => ({ ...prev, loading: false, error: true }));
        });
    else set({ rows: [] });
    return () => {
      alive = false;
      mounted.current = false;
    };
  }, [workspaceId, userId, p.id, limit]);
  useEffect(() => {
    const log = stream.current;
    if (!log) return;
    const question = Array.from(log.querySelectorAll(".pc-question")).at(-1);
    log.scrollTop = question ? question.offsetTop - 16 : 0;
  }, [pending, thread, state.rows]);
  async function persist(rows) {
    try {
      await saveTurn(scope, rows, state.legacy);
      if (mounted.current) hold(null);
    } catch {
      if (mounted.current) hold(rows);
    }
  }
  async function ask(raw) {
    const q = raw.trim();
    if (!q || !can || busy || lock.current || unsaved || state.error) return;
    lock.current = true;
    wait(q);
    type("");
    tell("");
    fail("");
    const id = thread === undefined ? uuid4() : thread;
    try {
      const body = requestFor(p, chosen, keys ? [] : messages, q);
      if (new TextEncoder().encode(JSON.stringify(body)).length > 128 * 1024) {
        fail("Příliš mnoho podkladů. Zmenši výběr a zkus to znovu.");
        type(q);
        return;
      }
      const { data, error } = await supabase.functions.invoke(
        "gemini-project-chat",
        { body },
      );
      if (!mounted.current) return;
      if (error || typeof data?.reply !== "string" || !data.reply.trim()) {
        const status = error?.context?.status || error?.status;
        fail(
          status === 429
            ? "Limit zpráv byl vyčerpán. Zkus to později."
            : status === 401
              ? "Přihlas se prosím znovu."
              : "Odpověď se nepodařilo získat. Zkus odeslat dotaz znovu.",
        );
        type(q);
        return;
      }
      const pair = [
        { id: uuid4(), thread_id: id, role: "user", content: q },
        {
          id: uuid4(),
          thread_id: id,
          role: "assistant",
          content: data.reply,
          chat_context: { refs: mentions(data.reply, chosen) },
        },
      ];
      select(id);
      wait("");
      set((s) => ({ ...s, loading: true, rows: [...s.rows, ...pair] }));
      if (typeof data.meta?.model === "string") setModel(data.meta.model);
      await persist(pair);
      if (mounted.current) set((s) => ({ ...s, loading: false }));
    } catch {
      if (mounted.current) {
        type(q);
        fail("Spojení se nezdařilo. Zkus to znovu.");
      }
    } finally {
      lock.current = false;
      if (mounted.current) wait("");
    }
  }
  async function clear() {
    if (!can || busy || !current) return;
    set((s) => ({ ...s, loading: true }));
    close();
    try {
      await deleteConversation(scope, thread, state.legacy);
      set((s) => ({
        ...s,
        loading: false,
        rows: state.legacy
          ? []
          : s.rows.filter((r) => (r.thread_id || null) !== thread),
      }));
      switchTo(undefined);
    } catch {
      set((s) => ({ ...s, loading: false }));
      fail("Smazání se nepodařilo potvrdit.");
    }
  }
  const history = (
    <div className="pc-history">
      {threads.map((t) => (
        <button
          key={t.id || "old"}
          disabled={busy || !!unsaved}
          aria-pressed={t.id === thread}
          onClick={() => switchTo(t.id)}
        >
          <MessageSquare size={15} />
          <span>{t.title}</span>
          <small>{t.messages.filter((m) => m.role === "user").length}</small>
        </button>
      ))}
      {!threads.length && <small>Žádné konverzace</small>}
      {state.more && limit < 950 && (
        <button
          disabled={busy || !!unsaved}
          onClick={() => {
            set((s) => ({ ...s, loading: true }));
            setLimit(limit + 50);
          }}
        >
          Načíst starší
        </button>
      )}
      {can && current && (
        <button
          disabled={busy || !!unsaved}
          onClick={() => show({ mode: "clear" })}
        >
          <Trash2 size={15} />
          {state.legacy ? "Smazat historii projektu" : "Smazat konverzaci"}
        </button>
      )}
      {state.legacy && (
        <small>
          Starší úložiště po obnovení sloučí zprávy projektu do jedné historie.
        </small>
      )}
    </div>
  );
  return (
    <div className="pc-layout">
      <section className="pc-main">
        <div className="pc-top">
          <span className="pc-mark">
            <Sparkles size={19} />
          </span>
          <div>
            <b>Projektový asistent</b>
            <small>Sdíleno v projektu{model && <span> · {model}</span>}</small>
          </div>
          <IconButton
            label="Konverzace"
            icon={History}
            onClick={() => show({ mode: "history" })}
          />
          {can && (
            <Button
              aria-label="Nový chat"
              variant="secondary"
              disabled={busy || !!unsaved}
              onClick={() => {
                switchTo(undefined);
                box.current?.focus({ preventScroll: true });
              }}
            >
              <Plus size={16} />
              <span>Nový chat</span>
            </Button>
          )}
        </div>
        <div className="pc-stream" ref={stream} role="log" aria-label="Zprávy">
          {!messages.length && !pending && (
            <div className="pc-empty">
              <span className="pc-mark">
                <Sparkles size={24} />
              </span>
              <h2>
                {state.loading
                  ? "Načítám konverzace…"
                  : can
                    ? "Co potřebuješ zjistit?"
                    : "Projektové konverzace"}
              </h2>
              <p>
                {can
                  ? "Můžu shrnout stav projektu, najít rizika nebo navrhnout další kroky."
                  : "Zatím tu nejsou žádné zprávy."}
              </p>
            </div>
          )}
          {messages.map((m, i) => {
            if (m.role === "user")
              return (
                <div className="pc-question" key={m.id}>
                  {m.content}
                </div>
              );
            const question = messages[i - 1]?.content || p.name;
            const refs = Array.isArray(m.chat_context?.refs)
              ? m.chat_context.refs
                  .filter(
                    (r) =>
                      typeof r?.key === "string" && typeof r.title === "string",
                  )
                  .slice(0, 6)
              : [];
            return (
              <article className="pc-response" key={m.id}>
                <div className="pc-label">
                  <Sparkles size={17} />
                  Asistent
                </div>
                <div
                  className="pc-text"
                  dangerouslySetInnerHTML={{ __html: markdown(m.content) }}
                />
                {!!refs.length && (
                  <div className="pc-refs">
                    {refs.map((r, j) => (
                      <Source
                        item={{
                          key: r.key,
                          title: r.title,
                          status:
                            typeof r.status === "string" ? r.status : null,
                          estimateMinutes: Number.isFinite(r.estimateMinutes)
                            ? r.estimateMinutes
                            : null,
                          dueDate:
                            typeof r.dueDate === "string" ? r.dueDate : null,
                          updatedAt: r.updatedAt,
                        }}
                        key={j}
                        onClick={() => show({ mode: "source", item: r })}
                      />
                    ))}
                  </div>
                )}
                <div className="pc-actions">
                  {can && (
                    <>
                      <button
                        onClick={() =>
                          show({ mode: "task", message: m, question })
                        }
                      >
                        <Plus size={15} />
                        Úkol
                      </button>
                      <button
                        onClick={() =>
                          show({ mode: "note", message: m, question })
                        }
                      >
                        <NotebookPen size={15} />
                        Poznámka
                      </button>
                      <button
                        className="pc-plan"
                        onClick={() =>
                          show({ mode: "plan", message: m, question })
                        }
                      >
                        <ListChecks size={15} />
                        Další kroky
                      </button>
                    </>
                  )}
                  <IconButton
                    icon={Copy}
                    label="Kopírovat odpověď"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(m.content);
                        tell("Zkopírováno");
                      } catch {
                        fail("Kopírování se nezdařilo.");
                      }
                    }}
                  />
                  {can && messages[i - 1]?.role === "user" && (
                    <IconButton
                      icon={RotateCcw}
                      label="Zopakovat dotaz"
                      disabled={busy || !!unsaved}
                      onClick={() => ask(question)}
                    />
                  )}
                </div>
              </article>
            );
          })}
          {pending && (
            <>
              <div className="pc-question">{pending}</div>
              <div className="pc-label">
                <Sparkles size={16} />
                Připravuji odpověď…
              </div>
            </>
          )}
          {can && (
            <div className="pc-prompts" role="group" aria-label="Návrhy dotazů">
              {prompts.map((q) => (
                <button
                  key={q}
                  disabled={busy}
                  onClick={() => {
                    type(q);
                    box.current.focus();
                  }}
                >
                  {q}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="pc-bottom">
          {notice && <div role="status">{notice}</div>}
          {failure && <div role="alert">{failure}</div>}
          {state.error && (
            <div role="alert">
              Historii nelze načíst.{" "}
              <button
                onClick={() => {
                  set((s) => ({ ...s, loading: true, error: false }));
                  setLimit(limit + 1);
                }}
              >
                Zkusit znovu
              </button>
            </div>
          )}
          {unsaved && (
            <div role="alert">
              Odpověď není uložená.{" "}
              <button
                disabled={busy}
                onClick={async () => {
                  set((s) => ({ ...s, loading: true }));
                  await persist(unsaved);
                  set((s) => ({ ...s, loading: false }));
                }}
              >
                Uložit znovu
              </button>
            </div>
          )}
          {can ? (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  ask(input);
                }}
              >
                <textarea
                  ref={box}
                  readOnly={busy}
                  aria-label="Dotaz na projekt"
                  placeholder="Zeptej se na projekt…"
                  value={input}
                  maxLength={4000}
                  rows={1}
                  onChange={(e) => type(e.target.value)}
                  onKeyDown={(e) => {
                    if (
                      e.key === "Enter" &&
                      !e.shiftKey &&
                      !e.nativeEvent.isComposing &&
                      !app.isMobile
                    ) {
                      e.preventDefault();
                      ask(input);
                    }
                  }}
                />
                <div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => show({ mode: "scope" })}
                  >
                    <SlidersHorizontal size={15} />
                    Podklady · {chosen.length}
                    {keys ? " · vlastní" : ""}
                  </button>
                  <Button
                    type="submit"
                    disabled={!input.trim() || busy || !!unsaved || state.error}
                    aria-label="Odeslat dotaz"
                  >
                    <ArrowUp size={18} />
                  </Button>
                </div>
              </form>
            </>
          ) : (
            <small>Chat je pouze pro čtení.</small>
          )}
        </div>
      </section>
      <div className="pc-side">
        <section>
          <div className="pc-heading">
            <BookOpen size={16} />
            Podklady
            <IconButton
              label="Vybrat podklady"
              icon={SlidersHorizontal}
              disabled={busy}
              onClick={() => show({ mode: "scope" })}
            />
          </div>
          {["task", "note"].map((k) => (
            <button
              className="pc-count"
              key={k}
              disabled={busy}
              onClick={() => show({ mode: "scope" })}
            >
              {k === "task" ? "Úkoly" : "Poznámky"}
              <small>{chosen.filter((s) => s.kind === k).length}</small>
            </button>
          ))}
          <small>
            <Lock size={13} />
            Jen tento projekt
          </small>
        </section>
        <section>
          <div className="pc-heading">
            <History size={16} />
            Konverzace
          </div>
          {history}
        </section>
      </div>
      {modal?.mode === "scope" && (
        <Scope
          items={items}
          chosen={chosen}
          save={(v) => {
            choose(v);
            close();
          }}
          close={close}
        />
      )}
      {modal?.mode === "source" && (
        <SourceDetails
          app={app}
          items={items}
          item={modal.item}
          only={(k) => {
            choose([k]);
            close();
          }}
          close={close}
        />
      )}
      {modal?.mode === "history" && (
        <Dialog open title="Konverzace" onClose={close}>
          {history}
        </Dialog>
      )}
      {modal?.mode === "clear" && (
        <Dialog
          open
          title={
            state.legacy
              ? "Smazat celou historii projektu?"
              : "Smazat tuto konverzaci?"
          }
          onClose={close}
          footer={
            <>
              <Button variant="secondary" onClick={close}>
                Zrušit
              </Button>
              <Button variant="danger" onClick={clear}>
                Smazat
              </Button>
            </>
          }
        >
          Zprávy zmizí všem členům projektu. Tuto akci nelze vrátit.
        </Dialog>
      )}
      {can && ["plan", "task", "note"].includes(modal?.mode) && (
        <Action
          {...modal}
          p={p}
          app={app}
          close={close}
          done={(text) => {
            tell(text);
            close();
          }}
        />
      )}
    </div>
  );
}
