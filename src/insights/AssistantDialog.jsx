import { Communication } from "../communication/Communication.jsx";
import { learnChoice, unchanged } from "./signalLearning.js";
import { ProactivePanel } from "./ProactivePanel.jsx";
import { ConnectionReview } from "./ConnectionReview.jsx";
import { fetchRelationships } from "../services/relationshipService.js";
import { sharedSources } from "./sharedSources.js";
import { normalize } from "../components/quickadd/suggestions.js";
import { useState, useMemo, useRef, useEffect } from "react";
import {
  Sparkles,
  Search,
  MessageSquare,
  Brain,
  Mail,
  FileText,
  GitBranch,
  FolderClock,
  CalendarClock,
  Files,
  ListChecks,
  ThumbsUp,
  ThumbsDown,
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
import { useVectorHits } from "./useVectorHits.js";
import VectorSearch from "./VectorSearch.jsx";
import LearningPanel from "./LearningPanel.jsx";
import DailyFocus from "./DailyFocus.jsx";
import AssistantPlan from "./AssistantPlan.jsx";
import SavedChats from "./SavedChats.jsx";
import { planTargets } from "./assistantPlan.js";
import { useAssistantMemory, MemoryPanel } from "./AssistantMemory.jsx";
import { AssistantWorkflow } from "./AssistantWorkflow.jsx";
import {
  ranked,
  passages,
  patterns,
  workflowSources,
  memoryRows,
  signals,
  relationships,
  relatedRows,
  commitments,
} from "./intelligence.js";
import { fetchPlanHistory } from "../services/workPlanService.js";
import { fetchStatusHistory } from "../services/taskHistoryService.js";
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
  delayed: CalendarClock,
  ready: GitBranch,
  remind: Mail,
  notes: FileText,
  idle: FolderClock,
  similar: Files,
};
function Welcome({ historyReady, communication, proactive: background, rows, choose, events, memory, root, daily, review }) {
  const [all, more] = useState(false);
  const proactive = signals(rows, events).filter(
    (i) => !root || root.type === "project" || i.kind !== "idle",
  );
  const ideas = [
    ...proactive,
    ...assistantIdeas(rows).filter(
      (i) =>
        !(root && i.kind === "summary") &&
        !proactive.some(
          (p) =>
            p.kind === "remind" &&
            i.kind === "waiting" &&
            p.keys.length === i.keys.length,
        ),
    ),
  ];
  if (root)
    ideas.unshift({
      kind: "context",
      title: {
        task: "Rozebrat úkol",
        project: "Stav projektu",
        contact: "Přehled spolupráce",
        note: "Shrnout zápis",
      }[root.type],
      example: root.title,
      keys: rows.map((r) => r.key),
      count: rows.length,
      query: "Shrň stav, souvislosti a další kroky pro " + root.title + ".",
    });
  ideas.sort(
    (a, b) => (memory.votes[b.kind] || 0) - (memory.votes[a.kind] || 0),
  );
  function vote(kind, value) {
    memory.update({
      votes: {
        ...memory.votes,
        [kind]: memory.votes[kind] === value ? 0 : value,
      },
    });
  }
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
      {communication && <Communication {...communication} />}
      {background && <ProactivePanel events={historyReady?events:null} memory={memory} key={JSON.stringify([background.app.userId,background.app.activeWorkspaceId])} {...background} rows={rows} choose={choose} />}
      {daily && <DailyFocus historyReady={historyReady} {...daily} learning={memory.learning} rows={rows} events={events} choose={choose} />}
      {review && <ConnectionReview key={JSON.stringify([review.app.userId,review.app.activeWorkspaceId])} {...review} rows={rows} choose={choose} />}
      <div className="za-ideas">
        {(all ? ideas : ideas.slice(0, 4)).map((i) => {
          const Mark = marks[i.kind] || ListChecks;
          return (
            <div className="za-rec" key={i.kind}>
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
              <div className="za-votes">
                {[1, -1].map((n) => (
                  <button
                    type="button"
                    disabled={memory.busy}
                    key={n}
                    aria-label={
                      (n > 0 ? "Častěji · " : "Méně často · ") + i.title
                    }
                    aria-pressed={memory.votes[i.kind] === n}
                    onClick={() => vote(i.kind, n)}
                  >
                    {n > 0 ? <ThumbsUp size={14} /> : <ThumbsDown size={14} />}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      {ideas.length > 4 && (
        <button type="button" className="za-more" onClick={() => more(!all)}>
          {all ? "Méně doporučení" : "Další doporučení · " + (ideas.length - 4)}
        </button>
      )}
    </section>
  );
}
export default function Assistant({
  app,
  settings,
  close,
  turns,
  save,
  initialFocus,
}) {
  const { userId, activeWorkspaceId } = app;
  const memory = useAssistantMemory(userId, activeWorkspaceId);
  const [signalChoice, setSignalChoice] = useState(null);
  const [proposal, setProposal] = useState(null);
  const [remember, showMemory] = useState(false),
    [events, setEvents] = useState([]);
  const [historyReady,markHistory]=useState(false);
  const [statuses, setStatuses] = useState([]);
  const [confirmed, setConfirmed] = useState(null);
  useEffect(() => {
    if (!userId || !activeWorkspaceId || !settings.features.ai || app.demo) return;
    let current = true;
    fetchRelationships(activeWorkspaceId).then(edges => {
      if (current) setConfirmed({ userId, space: activeWorkspaceId, edges });
    }).catch(() => { if (current) setConfirmed(null); });
    return () => { current = false; };
  }, [userId, activeWorkspaceId, settings.features.ai, app.demo]);
  const [focus, setFocus] = useState(
    () =>
      initialFocus ||
      (app.taskDetail
        ? "task/" + app.taskDetail
        : app.page === "project-detail" && app.selProject
          ? "project/" + app.selProject
          : app.page === "notes" && app.openNoteId
            ? "note/" + app.openNoteId
            : ""),
  );
  useEffect(() => {
    let current = true;
    fetchStatusHistory(activeWorkspaceId)
      .then((data) => {
        if (current) setStatuses(data || []);
      })
      .catch(() => {});
    markHistory(false);
    fetchPlanHistory({ userId, activeWorkspaceId })
      .then((data) => {
        if (current) { setEvents(data || []); markHistory(true); }
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [userId, activeWorkspaceId]);
  const [finding, find] = useState(false);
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
  const workspace = useMemo(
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
  const { entries, records, root, notesById, links, rows, allowed, extras } =
    useMemo(() => {
      const entries = (directory?.entries || []).filter(
        (e) => e.workspace_id === activeWorkspaceId,
      );
      const records = new Map(workspace.map((r) => [r.key, r]));
      const root = records.get(focus);
      const notesById = new Map((app.notes || []).map((n) => [n.id, n]));
      const links = relationships(workspace, entries, graph);
      const allowed = root
        ? new Set(
            contextSources(
              app,
              settings,
              root.type,
              root.id,
              entries,
              graph,
            ).map((r) => r.key),
          )
        : null;
      const taskNames = new Set(
        workspace
          .filter((r) => r.type === "task")
          .map((r) => normalize(r.title)),
      );
      const rows = (
        focus && !root
          ? []
          : allowed
            ? workspace.filter((r) => allowed.has(r.key))
            : workspace
      ).map((r) =>
        r.type === "note"
          ? {
              ...r,
              hasActions: commitments(
                [{ ...r, content: notesById.get(r.id)?.content }],
                [],
              ).some((point) => !taskNames.has(normalize(point.title))),
            }
          : r,
      );
      if (root)
        rows.sort((a, b) => Number(b.key === focus) - Number(a.key === focus));

      const extras = passages(rows, notesById, statuses);
      for (const r of extras)
        links
          .get(r.anchor)
          ?.set(
            r.key,
            r.type === "event" ? "Historie stavů" : "Další část zápisu",
          );
      return {
        entries,
        records,
        root,
        notesById,
        links,
        rows,
        allowed,
        extras,
      };
    }, [
      workspace,
      focus,
      graph,
      directory,
      activeWorkspaceId,
      app,
      settings,
      statuses,
    ]);
  const facts = memoryRows(memory.facts, records).filter(
    (f) => !focus || !f.anchor || allowed?.has(f.anchor),
  );
  const map = new Map([...rows, ...extras, ...facts].map((r) => [r.key, r]));
  const workflow =
    /\b(ukoly|ukol|zavazky)\b/.test(normalize(query)) &&
    /poznam|zapis|schuz/.test(normalize(query)) &&
    /vytvor|priprav|vyber|zaloz|vycti|zpracuj/.test(normalize(query));
  const ready = !!directory && graph.loaded;
  const history =
    ready &&
    turns.every((t) => t.rows.every((r) => map.get(r.key)?.text === r.text))
      ? turns
      : [];
  const targets = planTargets(query);
  const [includeHistory, include] = useState(true);
  const matches = suggestSources(
    rows,
    query,
    entries,
    includeHistory ? history.at(-1)?.rows : [],
  );
  const evidence =
    query.trim() && !targets && !workflow
      ? ranked(extras, query)
          .filter(
            (r) =>
              r.type === "passage" ||
              /histor|zmen|stav|kdy/.test(normalize(query)),
          )
          .slice(0, 4)
      : [];
  const suggestions = [...matches];
  for (const row of evidence)
    if (numbered([...suggestions, row]).length <= contextLimit)
      suggestions.push(row);
  const suggested = workflow
    ? workflowSources(query, rows, entries)
    : root && !suggestions.length && !targets
      ? [map.get(root.key)]
      : suggestions;
  const chosen = selection
    ? selection.map((k) => map.get(k)).filter(Boolean)
    : suggested;
  const [filter, search] = useState("");

  const direct = relatedRows(chosen, links, map);
  const shared = confirmed?.space === activeWorkspaceId && confirmed?.userId === userId
    ? sharedSources(confirmed.edges, activeWorkspaceId, map, app.tags, chosen, direct)
    : [];
  const related = [...shared, ...direct];
  const reasons = new Map(related.map(({ row, reason }) => [row.key, reason]));
  const { hits: searchHits } = useVectorHits(
    rows,
    extras,
    entries,
    links,
    filter.trim(),
    "all",
    !finding && filter.trim().length >= 3,
  );
  const vectors = (searchHits || [])
    .map((hit) => map.get(hit.key))
    .filter(Boolean);
  for (const hit of searchHits || [])
    if (!reasons.has(hit.key)) reasons.set(hit.key, hit.reason);
  const variants = filter.trim()
    ? [...new Set([...vectors, ...ranked([...map.values()], filter)])].slice(
        0,
        30,
      )
    : [
        ...suggested,
        ...ranked(facts, query),
        ...facts,
        ...related.slice(0, 15).map((x) => x.row),
      ];
  const selectedNotes = chosen
    .filter((r) => r.type === "note")
    .map((r) => ({ ...r, content: notesById.get(r.id)?.content }));
  const options = [...new Set([...chosen, ...variants])];
  const size = numbered(chosen).length;
  const count = chosen.filter((r) => r.type === "task").length;
  const wide = !finding && split && !!targets?.length;
  const intro = !history.length && !query.trim();
  useEffect(() => {
    const node = wide ? thread.current?.firstElementChild : thread.current;
    if (node)
      node.scrollTop =
        finding || archive || remember || intro ? 0 : node.scrollHeight;
  }, [
    history.length,
    archive,
    remember,
    targets?.length,
    wide,
    intro,
    finding,
  ]);
  function change(q) {
    setSignalChoice(null);
    setProposal(null);
    expand(false);
    type(q);
    pick(null);
    search("");
    tell("");
  }
  function open(r) {
    if (r.type === "memory") {
      showMemory(true);
      return;
    }
    if (r.type === "contact") {
      visit(r.id);
      return;
    }
    close();
    if (r.type === "task" || r.type === "event") app.setTaskDetail(r.id);
    if (r.type === "project") app.openProject(r.id);
    if (r.type === "note" || r.type === "passage") app.openNote(r.id);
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
      if (!targets?.length && !workflow) change("");
      if (memory.learning.enabled && unchanged(signalChoice, chosen)) {
        await memory.update({ signalChoices: learnChoice(memory.signalChoices, signalChoice, true) });
      }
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
                title="Paměť Asistenta"
                aria-label="Paměť Asistenta"
                aria-pressed={remember}
                onClick={() => {
                  find(false);
                  showMemory(!remember);
                  showArchive(false);
                }}
              >
                <Brain size={19} />
              </button>
              <button
                type="button"
                title="Moje uložené chaty"
                aria-label="Moje uložené chaty"
                aria-pressed={archive}
                onClick={() => {
                  find(false);
                  showArchive(!archive);
                  showMemory(false);
                }}
              >
                <History size={19} />
              </button>
              <button
                type="button"
                title="Nový chat"
                aria-label="Nový chat"
                disabled={busy}
                onClick={() => {
                  showMemory(false);
                  find(false);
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
          <div className={"za-body" + (finding ? " zv-active" : "")}>
            {!ready ? (
              <p role="status">Načítám podklady…</p>
            ) : (
              <>
                <div className="za-stream" ref={thread}>
                  <div className="za-thread">
                    <div className="za-content">
                      <div className="zv-head">
                        <div className="za-scope">
                          <Layers size={15} />
                          <select
                            aria-label="Kontext Asistenta"
                            value={focus}
                            disabled={busy}
                            onChange={(e) => {
                              setFocus(e.target.value);
                              change("");
                              save([]);
                              showMemory(false);
                              showArchive(false);
                            }}
                          >
                            <option value="">Celý prostor</option>
                            {focus && !root && (
                              <option value={focus}>
                                Kontext není dostupný
                              </option>
                            )}
                            {["project", "contact", "task", "note"].map(
                              (kind) => (
                                <optgroup
                                  key={kind}
                                  label={
                                    {
                                      project: "Projekty",
                                      contact: "Lidé a firmy",
                                      task: "Úkoly",
                                      note: "Poznámky",
                                    }[kind]
                                  }
                                >
                                  {workspace
                                    .filter((r) => r.type === kind)
                                    .map((r) => (
                                      <option key={r.key} value={r.key}>
                                        {r.title}
                                      </option>
                                    ))}
                                </optgroup>
                              ),
                            )}
                          </select>
                        </div>
                        <button
                          type="button"
                          className="zv-toggle"
                          disabled={busy}
                          aria-pressed={finding}
                          onClick={() => {
                            find(!finding);
                            showMemory(false);
                            showArchive(false);
                          }}
                        >
                          {finding ? (
                            <>
                              <MessageSquare size={16} />
                              Zpět do chatu
                            </>
                          ) : (
                            <>
                              <Search size={16} />
                              Hledat
                            </>
                          )}
                        </button>
                      </div>
                      {finding && (
                        <VectorSearch
                          cacheScope={app.userId && !app.demo ? JSON.stringify([app.userId,app.activeWorkspaceId]) : null}
                          key={focus}
                          rows={rows}
                          entries={entries}
                          links={links}
                          extras={extras}
                          open={open}
                          initial={query}
                          previous={selection || []}
                          apply={(keys) => {
                            if (!query.trim())
                              change(
                                "Shrň vybrané podklady a navrhni další krok.",
                              );
                            pick(keys);
                            find(false);
                            search("");
                            tell("");
                            requestAnimationFrame(() => input.current?.focus());
                          }}
                        />
                      )}
                      <div className="zv-conversation">
                        {memory.notice && !remember && (
                          <small role="alert">{memory.notice}</small>
                        )}
                        {remember && (
                          <MemoryPanel
                            memory={memory}
                            patterns={patterns(
                              workspace,
                              entries,
                              app.tasks,
                              app.tags || [],
                            )}
                            map={records}
                            focus={root?.key}
                          >
                            <LearningPanel app={app} memory={memory} events={events} rows={workspace} />
                          </MemoryPanel>
                        )}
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
                          !archive &&
                          !remember && (
                            <Welcome historyReady={historyReady}
                              communication={!focus && ready && {app, entries}}
                              proactive={!focus && ready && settings.suggestions !== false && settings.ai.proactive === true && {app, entries, open, follow: settings.ai.follow}}
                              review={ready && settings.suggestions !== false && {app, entries, graph, open}}
                              daily={!focus && rows.some(r=>r.type==="task") && {app, entries, graph, open}}
                              events={events}
                              memory={memory}
                              root={root}
                              rows={rows}
                              choose={(idea) => {
                                change(idea.query);
                                if (idea.signal && memory.learning.enabled) setSignalChoice(idea.signal);
                                if(idea.suggestedDay && memory.learning.enabled) setProposal({date:idea.suggestedDay, keys:idea.keys});
                                if (
                                  idea.kind === "plan" ||
                                  idea.kind === "notes"
                                )
                                  pick(idea.keys);
                                else {
                                  const chosen = [];
                                  for (const key of idea.keys) {
                                    if (
                                      map.has(key) &&
                                      numbered([...chosen, map.get(key)])
                                        .length <= contextLimit
                                    )
                                      chosen.push(map.get(key));
                                  }
                                  pick(chosen.map((r) => r.key));
                                  if (chosen.length < idea.keys.length)
                                    tell(
                                      "Do limitu AI se vešlo " +
                                        chosen.length +
                                        " z " +
                                        idea.keys.length +
                                        " podkladů. Výběr můžeš upravit.",
                                    );
                                }
                                input.current?.focus();
                              }}
                            />
                          )
                        )}
                        {turns.length && !history.length ? (
                          <small>
                            Podklady se změnily. Začni novou otázkou.
                          </small>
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
                                    {targets[0] ? "upravit dny nebo " : ""}
                                    některé úkoly vynechat.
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
                            <small>
                              Zaškrtni další souvislosti nebo paměť. AI dostane
                              pouze vybrané řádky a případnou historii.
                            </small>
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
                                  <span>
                                    {r.text}
                                    {reasons.has(r.key) && (
                                      <small className="za-why">
                                        {reasons.get(r.key)}
                                      </small>
                                    )}
                                  </span>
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
                        {workflow && !selectedNotes.length && (
                          <small>
                            Vyber konkrétní poznámku v Podkladech. Pro nový úkol
                            začni řádek slovem „Úkol“.
                          </small>
                        )}
                        {query.trim() && selectedNotes.length > 0 && (
                          <details
                            className="za-selection"
                            open={workflow || undefined}
                          >
                            <summary>Úkoly a zpráva ze zápisu</summary>
                            <AssistantWorkflow
                              key={JSON.stringify(
                                selectedNotes.map((n) => [n.id, n.content]),
                              )}
                              app={app}
                              notes={selectedNotes}
                              projects={workspace.filter(
                                (r) => r.type === "project",
                              )}
                              tasks={workspace
                                .filter((r) => r.type === "task")
                                .map((r) => ({
                                  ...r,
                                  projectId: r.projects[0],
                                }))}
                              contact={
                                (chosen.filter((r) => r.type === "contact")
                                  .length === 1 &&
                                  chosen.find((r) => r.type === "contact")) ||
                                (root?.type === "contact" ? root : null)
                              }
                              scopeProject={
                                root?.type === "project"
                                  ? root.id
                                  : chosen.filter((r) => r.type === "project")
                                        .length === 1
                                    ? chosen.find((r) => r.type === "project")
                                        .id
                                    : null
                              }
                            />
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
                          proposal={proposal}
                          memory={memory}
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
                        setProposal(null);
                        setSignalChoice(null);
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
                            : root?.title || "Aktivní prostor"}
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
                    {targets ? "Přesun potvrď zvlášť. " : ""}
                    {chosen.some((r) => r.type === "memory")
                      ? "AI dostane i vybranou paměť."
                      : "AI dostane otázku a vybrané podklady."}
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
