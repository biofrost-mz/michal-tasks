import { DateField } from "../design/Calendar.jsx";
import { Select } from "../design/Controls.jsx";
import { useState } from "react";
import {
  MessagesSquare,
  ChevronDown,
  History,
  Check,
  ArrowRight,
  CalendarCheck,
  Undo2,
  PencilLine,
  Hourglass,
  MailCheck,
  NotebookPen,
} from "lucide-react";
import { useSpaceSettings } from "../context/workspacePreferences.js";
import { useContacts } from "../pages/tags/useContacts.js";
import { useAssistantDay } from "../insights/useAssistantDay.js";
import { saveReplies } from "../services/replyService.js";
import {
  identify,
  replyBody,
  reviewDay,
  scopeTasks,
  suggestReplies,
  timeline,
} from "./replies.js";
import "./communication.css";

export function Communication({ app, entry, entries, project, taskId, onResume }) {
  const { value, unreadable } = useSpaceSettings(
    app.userId,
    app.activeWorkspaceId,
  );
  const [expanded, show] = useState(false);
  const directory = useContacts(
    app.activeWorkspaceId,
    expanded && !entries && !app.demo,
  );
  if (unreadable || app.demo || !app.activeWorkspaceId) return null;
  const tasks = scopeTasks(app, value.ai.excluded, project).filter(
    (t) => !taskId || t.id === taskId,
  );
  const contacts = (entries || directory?.entries || []).filter(
    (e) => e.workspace_id === app.activeWorkspaceId,
  );
  const history = timeline(tasks, entry, contacts);
  const writable =
    app.canEditContent &&
    value.features.ai &&
    value.ai.mail &&
    tasks.some((t) => t.status !== "done");
  if (!history.length && !writable) return null;
  return (
    <details
      className="zc-mail"
      onToggle={(e) => {
        if (e.target === e.currentTarget) show(true);
      }}
    >
      <summary>
        <span className="zm-mark">
          <MessagesSquare size={18} />
        </span>
        {entry || project ? "Komunikace" : "Zpracovat odpověď"}
        {history.length > 0 && <b>{history.length}</b>}
        <ChevronDown size={16} />
      </summary>
      {expanded && (
        <Review
          key={JSON.stringify([
            app.userId,
            app.activeWorkspaceId,
            entry?.id,
            project,
            taskId,
            value.ai.excluded,
          ])}
          {...{ app, entry, tasks, contacts, history, writable, onResume }}
        />
      )}
    </details>
  );
}

const format = (day) => day.split("-").reverse().map(Number).join(". ");
function Review({ app, entry, tasks, contacts, history, writable, onResume }) {
  const today = useAssistantDay();
  const [received, resume] = useState([]);
  const [frozen, freeze] = useState(null);
  const [input, write] = useState(""),
    [sender, select] = useState(null),
    [items, set] = useState(null),
    [message, notify] = useState(""),
    [busy, lock] = useState(false),
    [search, filter] = useState(""),
    [limit, more] = useState(5);
  const contact = items
    ? frozen
    : entry ||
      contacts.find((c) => c.id === sender) ||
      (sender === null ? identify(input, contacts) : null);
  const selected = items?.filter((i) => i.selected) || [];
  const project = (t) => app.projects.find((p) => p.id === t.projectId)?.name;
  const valid =
    selected.length > 0 &&
    selected.length <= 20 &&
    selected.every(
      (i) =>
        i.text.trim() &&
        (i.action !== "promise" ||
          (i.who.trim() && i.checkOn && i.checkOn > i.promised)),
    );
  function patch(id, values) {
    set((list) =>
      list.map((i) => (i.task.id === id ? { ...i, ...values } : i)),
    );
  }
  function analyse() {
    const list = suggestReplies(input, tasks, contact, today);
    freeze(contact);
    set(list);
    filter("");
    notify(
      list.some((i) => i.selected)
        ? ""
        : "Vyber úkoly, kterých se odpověď týká.",
    );
  }
  async function save() {
    if (busy || !valid || !writable) return;
    lock(true);
    notify("");
    try {
      await saveReplies(app.activeWorkspaceId, contact, selected);
    } catch (e) {
      notify(
        e.code === "PT409" || e.code === "P0002"
          ? "Úkol nebo kontakt se změnil. Nic se neuložilo. Vrať se k odpovědi a znovu ji vyhodnoť."
          : "Uložení se nepodařilo potvrdit. Před dalším pokusem zkontroluj průběh.",
      );
      await app.refreshSilently().catch(() => false);
      lock(false);
      return;
    }
    const fresh = await app.refreshSilently().catch(() => false);
    resume(fresh===false?[]:selected.filter(i=>i.action==="received").map(i=>i.task.id));
    write("");
    set(null);
    select(null);
    lock(false);
    notify(
      "Uloženo do průběhu · " +
        selected.length +
        (fresh === false ? ". Obnov aplikaci pro aktuální stav." : ""),
    );
  }
  const candidates =
    items?.filter(
      (i) =>
        !i.selected &&
        [i.task.title, project(i.task)]
          .join(" ")
          .toLowerCase()
          .includes(search.trim().toLowerCase()),
    ) || [];
  return (
    <div className="zm-body">
      {writable &&
        (!items ? (
          <>
            <label>
              Odpověď{" "}
              {entry ? "od kontaktu " + entry.name : "z e-mailu nebo chatu"}
              <textarea
                maxLength={12000}
                rows={4}
                value={input}
                onChange={(e) => {
                  write(e.target.value);
                  notify("");
                }}
                placeholder="Např. Nabídku posílám v příloze. Podklady pro tisk dodám do pátku."
              />
            </label>
            {!entry && (
              <label>
                Od koho
                <Select
                  aria-label="Od koho"
                  value={contact?.id || ""}
                  onChange={select}
                  options={[
                    { value: "", label: "Bez kontaktu" },
                    ...contacts.map((c) => ({ value: c.id, label: c.name })),
                  ]}
                />
              </label>
            )}
            <small>
              Rozbor proběhne v zařízení. Do sdíleného průběhu se uloží jen
              potvrzené zápisy.
            </small>
            <button
              type="button"
              className="zm-primary"
              disabled={!replyBody(input).trim()}
              onClick={analyse}
            >
              Navrhnout změny <ArrowRight size={16} />
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                set(null);
                notify("");
              }}
            >
              <Undo2 size={16} />
              Zpět k odpovědi
            </button>
            <strong>
              {contact?.name || "Bez kontaktu"} · Vybráno {selected.length} / 20
            </strong>
            <fieldset disabled={busy}>
              {selected.map((i) => (
                <article key={i.task.id}>
                  <label className="zm-line">
                    <input
                      type="checkbox"
                      checked
                      onChange={() => patch(i.task.id, { selected: false })}
                    />
                    <span>
                      {i.task.title}
                      <small>
                        {[project(i.task), i.reason]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    </span>
                  </label>
                  <div className={"zm-result zm-" + i.action}>
                    {i.action === "promise" ? (
                      <Hourglass size={16} />
                    ) : i.action === "received" ? (
                      <MailCheck size={16} />
                    ) : (
                      <NotebookPen size={16} />
                    )}
                    <span>
                      {i.action === "promise"
                        ? "Čekám · " + (i.who || "Doplň jméno")
                        : i.action === "received"
                          ? i.task.status === "waiting"
                            ? "Odpověď dorazila → K řešení"
                            : "Odpověď dorazila"
                          : "Jen zápis do průběhu"}
                    </span>
                  </div>
                  <div>{i.text}</div>
                  {i.action === "promise" && (
                    <small>
                      {i.promised
                        ? "Slíbeno do " + format(i.promised) + " · "
                        : ""}
                      Ověřit {i.checkOn ? format(i.checkOn) : "—"}
                    </small>
                  )}
                  <details
                    className="zm-edit"
                    open={i.editing}
                    onToggle={(e) => {
                      if (e.target.open !== !!i.editing)
                        patch(i.task.id, { editing: e.target.open });
                    }}
                  >
                    <summary>
                      <PencilLine size={14} />
                      Upravit návrh
                      <ChevronDown size={14} />
                    </summary>
                    <div>
                      <label>
                        Zapsat do průběhu
                        <textarea
                          rows={2}
                          maxLength={500}
                          value={i.text}
                          onChange={(e) =>
                            patch(i.task.id, { text: e.target.value })
                          }
                        />
                      </label>
                      <label>
                        Další postup
                        <Select
                          aria-label="Další postup"
                          value={i.action}
                          onChange={(action) => patch(i.task.id, { action })}
                          options={[
                            { value: "note", label: "Jen přidat zápis" },
                            {
                              value: "received",
                              label:
                                i.task.status === "waiting"
                                  ? "Vrátit k řešení"
                                  : "Odpověď dorazila",
                            },
                            { value: "promise", label: "Příslib → Čekám" },
                          ]}
                        />
                      </label>
                      {i.action === "promise" && (
                        <>
                          <label>
                            Kdo má dodat
                            <input
                              maxLength={120}
                              value={i.who}
                              onChange={(e) =>
                                patch(i.task.id, { who: e.target.value })
                              }
                            />
                          </label>
                          <div className="zm-dates">
                            <div>
                              Slíbeno do
                              <DateField
                                label="Slíbeno do"
                                clearLabel="Bez slíbeného data"
                                value={i.promised}
                                onChange={(v) =>
                                  patch(i.task.id, {
                                    promised: v || "",
                                    checkOn: reviewDay(v, today, i.previous),
                                  })
                                }
                              />
                            </div>
                            <div>
                              Ověřit odpověď
                              <DateField
                                label="Ověřit odpověď"
                                value={i.checkOn}
                                onChange={(v) =>
                                  patch(i.task.id, { checkOn: v || "" })
                                }
                              />
                            </div>
                          </div>
                          <small>
                            {!i.who.trim()
                              ? "Doplň, na koho čekáš."
                              : !i.checkOn || i.checkOn <= i.promised
                                ? "Kontrola musí být po slíbeném dni."
                                : "Termín úkolu zůstává stejný. Kontrolu uvidíš v aplikaci."}
                          </small>
                        </>
                      )}
                    </div>
                  </details>
                </article>
              ))}
              <details open={!selected.length || undefined}>
                <summary>
                  Další úkoly · {items.length - selected.length}
                </summary>
                <input
                  type="search"
                  aria-label="Najít úkol"
                  placeholder="Hledat úkol nebo projekt"
                  value={search}
                  onChange={(e) => filter(e.target.value)}
                />
                {candidates.slice(0, 20).map((i) => (
                  <label key={i.task.id} className="zm-line">
                    <input
                      type="checkbox"
                      disabled={selected.length >= 20}
                      checked={false}
                      onChange={() =>
                        patch(i.task.id, { selected: true, editing: true })
                      }
                    />
                    <span>
                      {i.task.title}
                      <small>
                        {[project(i.task), i.reason]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    </span>
                  </label>
                ))}
                {candidates.length > 20 && (
                  <small>Upřesni hledání pro další výsledky.</small>
                )}
              </details>
            </fieldset>
            {!!selected.length && !valid && (
              <small role="alert">
                Doplň zápis, příslib a platný den kontroly v návrhu.
              </small>
            )}
            <button
              type="button"
              disabled={!valid || busy}
              className="zm-primary"
              onClick={save}
            >
              <Check size={17} />
              {busy ? "Ukládám…" : "Uložit změny · " + selected.length}
            </button>
          </>
        ))}
      {message && <small role="status">{message}</small>}
      {!items&&!input&&received.length>0&&<div className="wf">
        {tasks.filter(t=>received.includes(t.id)&&["todo","doing"].includes(t.status)).map(t=>
          <button type="button" className="wf-route" key={t.id} onClick={()=>onResume?onResume():app.setTaskDetail(t.id,"focus")}>
            <span><small>Odpověď uložena · Otevřít v soustředění</small>{t.title}</span><ArrowRight size={17}/>
          </button>)}
      </div>}
      {!items && !!history.length && (
        <div className="zm-history">
          <strong>
            <History size={16} />
            Historie komunikace
          </strong>
          {history.slice(0, limit).map(({ task, phase: p }) => (
            <div key={task.id + p.id}>
              <small>
                {new Date(p.date).toLocaleDateString("cs-CZ", {
                  timeZone: "Europe/Prague",
                })}{" "}
                · {task.title}
              </small>
              <span>{p.text}</span>
              {p.reply?.checkOn && (
                <small>
                  <CalendarCheck size={13} /> {p.reply.who} · Kontrola{" "}
                  {format(p.reply.checkOn)}
                </small>
              )}
            </div>
          ))}
          {history.length > limit && (
            <button type="button" onClick={() => more(limit + 10)}>
              Starší zprávy
            </button>
          )}
        </div>
      )}
    </div>
  );
}
