import { Communication } from "../../communication/Communication.jsx";
import ContextPanel from "../../insights/ContextPanel.jsx";
import { fetchStatusHistory } from "../../services/taskHistoryService.js";
import { ContactMark, ContactStyle } from "./ContactMark.jsx";
import { ProjectGlyph } from "../../components/pickers/pickers.jsx";
import { useEffect, useRef, useState } from "react";
import {
  Building2,
  Circle,
  CircleCheck,
  CircleDashed,
  Hourglass,
  ChevronRight,
  BookUser,
  Plus,
  ClipboardList,
  Undo2,
  Square,
  SquareCheck,
} from "lucide-react";
import {
  Dialog,
  Field,
  Select,
  SegmentedControl,
} from "../../design/Controls.jsx";
import { Button, Input } from "../../components/ui/index.js";
import {
  fetchDirectory,
  saveDirectory,
} from "../../services/directoryService.js";
import { uuid4 } from "../../utils.js";
import { foldTag } from "../../context/tagStudio.js";
import {
  agenda,
  connections,
  linkedItems,
  fromTag,
  developerCandidate,
  kinds,
} from "./directory.js";
import "./directory.css";


const options = Object.entries(kinds).map(([value, label]) => ({
  value,
  label,
}));
const title = (item) => item.title || "Bez názvu";

export default function Directory({ app, rows, archive }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        className="dir-launch"
        type="button"
        onClick={() => setOpen(true)}
      >
        <BookUser size={20} />
        <strong>Lidé a firmy</strong>
        <ChevronRight size={17} />
      </button>
      {open && (
        <DirectoryBrowser
          app={app}
          rows={rows}
          archive={archive}
          close={() => setOpen(false)}
        />
      )}
    </>
  );
}

export function DirectoryBrowser({ app, rows = [], archive, close, task, initialId = null }) {
  const [entries, setEntries] = useState(null);
  const [current, view] = useState(initialId);
  const [draft, edit] = useState(null);
  const [source, setSource] = useState(null);
  const [query, search] = useState("");
  const [error, warn] = useState("");
  const [undo, setUndo] = useState(null);
  const [busy, wait] = useState(false);
  const [reload, retry] = useState(0);
  const lock = useRef(false);
  const space = app.activeWorkspaceId;
  const writable = app.canEditContent && !app.demo;
  useEffect(() => {
    if (draft || busy) return;
    let live = true;
    fetchDirectory(space)
      .then((list) => {
        if (live) {
          setEntries(list);
          warn(previous => previous === "Adresář se nepodařilo načíst." ? "" : previous);
        }
      })
      .catch(() => {
        if (live) warn("Adresář se nepodařilo načíst.");
      });
    return () => {
      live = false;
    };
  }, [space, reload, draft, busy]);
  useEffect(() => refreshDirectory(() => retry(n => n + 1)), []);
  const selected = entries?.find((e) => e.id === current);
  const begin = (entry, tag = null) => {
    warn("");
    setSource(tag);
    edit(entry);
  };
  async function commit(before, next, reverse = false) {
    if (lock.current || !writable) return;
    lock.current = true;
    wait(true);
    warn("");
    try {
      const row = await saveDirectory(space, before, next);
      window.dispatchEvent(new Event("zentero:directory-updated"));
      const rest = entries.filter((item) => item.id !== before?.id);
      setEntries(row ? [row, ...rest] : rest);
      setUndo(reverse ? null : { before, after: row });
      view(row?.id || null);
      edit(null);
      setSource(null);
    } catch (e) {
      warn(
        e.code === "23505"
          ? "Tento název už v adresáři je."
          : e.message === "directory_conflict"
            ? "Záznam se mezitím změnil. Otevři adresář znovu."
            : "Uložení selhalo. Zkontroluj vazby a připojení.",
      );
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  function back() {
    if (busy) return;
    warn("");
    if (draft) {
      edit(null);
      setSource(null);
    } else if (selected) view(null);
    else close();
  }
  const eligible = rows
    .filter(
      (t) =>
        !t.archived &&
        !entries?.some((e) =>
          [e.name, ...e.aliases].some((n) => foldTag(n) === foldTag(t.name)),
        ),
    )
    .sort(
      (a, b) =>
        Number(developerCandidate(b, rows)) -
          Number(developerCandidate(a, rows)) ||
        b.tasks.length - a.tasks.length,
    );
  const save = () =>
    commit(selected, {
      ...draft,
      id: draft.id || uuid4(),
      name: draft.name.trim(),
      email: draft.email.trim(),
      aliases: draft.aliases.map((a) => a.trim()).filter(Boolean),
    });
  const matches = (row) =>
    [row.name, row.role_label, ...(row.aliases || [])].some((n) =>
      foldTag(n || "").includes(foldTag(query)),
    );
  return (
    <Dialog
      open
      className="dir-window"
      title={
        draft
          ? source
            ? "Převést štítek"
            : selected
              ? "Upravit kontakt"
              : "Nový kontakt"
          : selected?.name || "Lidé a firmy"
      }
      icon={BookUser}
      onBack={draft || selected ? back : undefined}
      onClose={() => {
        if (!busy) close();
      }}
      footer={
        draft ? (
          <>
            <Button variant="secondary" disabled={busy} onClick={back}>
              Zrušit
            </Button>
            <Button disabled={!draft.name.trim() || busy} onClick={save}>
              {source ? "Vytvořit a propojit" : "Uložit"}
            </Button>
          </>
        ) : null
      }
    >
      <div className="dir-stack">
        {error && <p role="alert">{error}</p>}
        {!entries ? (
          error ? (
            <Button
              onClick={() => {
                warn("");
                retry(reload + 1);
              }}
            >
              Zkusit znovu
            </Button>
          ) : (
            <p>Načítám adresář…</p>
          )
        ) : draft ? (
          <Editor {...{ app, entries, draft, edit, source, busy, writable }}
            onCompany={(company) => {
              setEntries(list => [...list, company]);
              edit(person => ({ ...person, company_id: company.id }));
              window.dispatchEvent(new Event("zentero:directory-updated"));
            }} />
        ) : (
          <>
            {undo && writable && (
              <Button
                variant="secondary"
                size="sm"
                className="dir-undo"
                disabled={busy}
                onClick={() => commit(undo.after, undo.before, true)}
              >
                <Undo2 size={16} />
                Vrátit {undo.before ? "úpravu" : "vytvoření"} ·{" "}
                {undo.after.name}
              </Button>
            )}
            {selected ? (
              <>
                <Detail
                  entry={selected}
                  {...{ entries, app, view, close, rows, archive }}
                  change={writable ? begin : null}
                />
                {task && writable && !selected.tasks.includes(task.id) && (
                  <Button
                    disabled={busy}
                    onClick={() =>
                      commit(selected, {
                        ...selected,
                        tasks: [...selected.tasks, task.id],
                      })
                    }
                  >
                    Propojit s úkolem „{task.title}“
                  </Button>
                )}
              </>
            ) : (
              <>
                <Input
                  aria-label="Hledat kontakt nebo štítek"
                  placeholder="Hledat jméno, firmu nebo štítek"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
                {task && <small>Úkol · {task.title}</small>}
                {writable && (
                  <Button
                    onClick={() =>
                      begin({
                        ...fromTag(null, []),
                        tasks: task ? [task.id] : [],
                      })
                    }
                  >
                    <Plus size={16} />
                    Nový kontakt
                  </Button>
                )}
                {entries.filter(matches).map((e) => {
                  return (
                    <button
                      className="dir-row"
                      key={e.id}
                      onClick={() => view(e.id)}
                    >
                      <ContactMark entry={e} />
                      <span>
                        <strong>{e.name}</strong>
                        <small>
                          {e.role_label || kinds[e.kind]} ·{" "}
                          {task && e.tasks.includes(task.id)
                            ? "Propojeno s úkolem"
                            : "Úkoly " + e.tasks.length}
                        </small>
                      </span>
                      <ChevronRight />
                    </button>
                  );
                })}
                {!entries.filter(matches).length && (
                  <small>
                    {query
                      ? "Žádný odpovídající kontakt."
                      : "Adresář je zatím prázdný."}
                  </small>
                )}
                {writable && eligible.length > 0 && (
                  <>
                    <h3>Převod ze štítků</h3>
                    <small>
                      Vyber štítek osoby, firmy nebo týmu. Před uložením
                      zkontroluješ vazby.
                    </small>
                    {eligible.filter(matches).map((t) => (
                      <button
                        className="dir-row"
                        key={t.id}
                        onClick={() =>
                          begin(
                            fromTag(
                              t,
                              app.tasks.filter((a) => a.status !== "deleted"),
                              rows,
                            ),
                            t,
                          )
                        }
                      >
                        <span>
                          <strong>{t.name}</strong>
                          <small>
                            {developerCandidate(t, rows)
                              ? "Firma · Dodavatel vývoje · "
                              : ""}
                            Úkoly {t.tasks.length}
                          </small>
                        </span>
                        <ChevronRight />
                      </button>
                    ))}
                  </>
                )}
              </>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}

function NewCompany({ space, companies, close, onCompany, writable }) {
  const [name, rename] = useState("");
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  const lock = useRef(false);
  const input = useRef(null);
  const clean = name.trim();
  const match = companies.find(c => [c.name, ...(c.aliases || [])].some(n => foldTag(n) === foldTag(clean)));
  async function create() {
    if (!clean || !writable || lock.current) return;
    if (match) return close(match.id);
    lock.current = true;
    wait(true);
    warn("");
    try {
      const company = await saveDirectory(space, null, {
        ...fromTag(null, []), id: uuid4(), name: clean, kind: "company",
      });
      onCompany(company);
      close();
    } catch (e) {
      warn(e.code === "23505" ? "Tento název už je v adresáři. Zkontroluj název firmy." : "Firmu se nepodařilo uložit. Zkus to znovu.");
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  return <Dialog open title="Nová firma" icon={Building2} initialFocus={input}
    onClose={() => { if (!lock.current) close(); }}
    footer={<Button disabled={!clean || busy || !writable} onClick={create}>
      {match ? "Vybrat existující firmu" : busy ? "Ukládám…" : "Vytvořit a vybrat"}
    </Button>}>
    <Field label="Název firmy" hint={match ? "V adresáři už je firma " + match.name + "." : "Firma se uloží do adresáře hned. Propojení potvrdíš uložením osoby."}>
      <Input ref={input} value={name} disabled={busy} maxLength={120} onChange={e => { rename(e.target.value); warn(""); }}
        onKeyDown={e => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); create(); } }}/>
    </Field>
    {error && <p role="alert">{error}</p>}
  </Dialog>;
}

function Editor({ app, entries, draft, edit, source, busy, writable, onCompany }) {
  const [creating, setCreating] = useState(false);
  const [query, search] = useState("");
  const patch = (changes) => edit({ ...draft, ...changes });
  const ctx = connections(draft, app);
  const companies = entries.filter(
    (e) => e.kind === "company" && e.id !== draft.id,
  );
  function checks(key, items, reason) {
    return items.map((item) => {
      const checked = draft[key].includes(item.id);
      return (
        <button
          type="button"
          className="dir-row"
          key={item.id}
          aria-pressed={checked}
          onClick={() =>
            patch({
              [key]: checked
                ? draft[key].filter((id) => id !== item.id)
                : [...draft[key], item.id],
            })
          }
        >
          {checked ? (
            <SquareCheck aria-hidden="true" />
          ) : (
            <Square aria-hidden="true" />
          )}
          <span>
            {title(item)}
            <small>
              {[
                reason(item),
                app.projects.find((p) => p.id === item.projectId)?.name,
                item.status === "done" ? "Hotovo" : "",
              ]
                .filter(Boolean)
                .join(" · ")}
            </small>
          </span>
        </button>
      );
    });
  }
  const found = (item) => foldTag(title(item)).includes(foldTag(query));
  return (
    <fieldset className="dir-stack" disabled={busy}>
      <SegmentedControl
        label="Typ kontaktu"
        options={options}
        value={draft.kind}
        onChange={(kind) => patch({ kind, company_id: null })}
      />
      <Field label="Název nebo jméno">
        <Input
          maxLength={120}
          value={draft.name}
          onChange={(e) => patch({ name: e.target.value })}
        />
      </Field>
      <ContactStyle entry={draft} patch={patch} />
      <Field label="Role">
        <Input
          placeholder="Například dodavatel vývoje"
          maxLength={120}
          value={draft.role_label}
          onChange={(e) => patch({ role_label: e.target.value })}
        />
      </Field>
      {draft.kind === "person" && (
        <Field label="Firma">
          <Select
            value={draft.company_id || "none"}
            onChange={(id) => id === "new" ? setCreating(true) : patch({ company_id: id === "none" ? null : id })}
            options={[
              { value: "none", label: "Bez firmy" },
              ...(writable ? [{ value: "new", label: "Nová firma", keepOnSearch: true, icon: <Plus size={18} /> }] : []),
              ...companies.map((e) => ({ value: e.id, label: e.name, icon: <Building2 size={18} /> })),
            ]}
          />
        </Field>
      )}
      {creating && <NewCompany space={app.activeWorkspaceId} companies={companies} writable={writable}
        onCompany={onCompany} close={id => { if (id) patch({ company_id: id }); setCreating(false); }} />}
      <Field label="E-mail">
        <Input
          type="email"
          maxLength={254}
          value={draft.email}
          onChange={(e) => patch({ email: e.target.value })}
        />
      </Field>
      <Field label="Další názvy a tvary jména" hint="Odděl je čárkou.">
        <Input
          value={draft.aliases.join(",")}
          onChange={(e) => patch({ aliases: e.target.value.split(",") })}
        />
      </Field>
      <small>
        Kontakt uvidí členové prostoru.{" "}
        {source && "Původní štítek zůstane u úkolů."}
      </small>
      <h3>Úkoly · {ctx.selected.length}</h3>
      {checks("tasks", ctx.selected, ctx.reason)}
      <h3>Poznámky · {draft.notes.length}</h3>
      {checks(
        "notes",
        ctx.notes.filter((n) => draft.notes.includes(n.id)),
        () => "Přímá vazba",
      )}
      <Input
        aria-label="Připojit úkol nebo poznámku"
        placeholder="Vyhledat další úkol nebo poznámku"
        value={query}
        onChange={(e) => search(e.target.value)}
      />
      {!query && !!(ctx.mentions.length + ctx.noteHints.length) && (
        <strong>Zmínky ke kontrole</strong>
      )}
      {checks(
        "tasks",
        query
          ? ctx.tasks.filter((t) => !draft.tasks.includes(t.id) && found(t))
          : ctx.mentions,
        ctx.reason,
      )}
      {checks(
        "notes",
        query
          ? ctx.notes.filter((n) => !draft.notes.includes(n.id) && found(n))
          : ctx.noteHints,
        () => "Poznámka",
      )}
    </fieldset>
  );
}

function Detail({ entry, entries, app, view, close, change, rows, archive }) {
  const ctx = connections(entry, app);
  const contacts = entries.filter(
    (e) => e.company_id === entry.id || entry.company_id === e.id,
  );

  const tag = rows.find((t) => foldTag(t.name) === foldTag(entry.name));
  const [meeting, show] = useState(false);
  const [copied, result] = useState("");
  const [history, setHistory] = useState(null);
  useEffect(() => {
    if (!meeting) return;
    let live = true;
    fetchStatusHistory(app.activeWorkspaceId).then(events => {
      if (live) setHistory({events: events || []});
    }).catch(() => { if (live) setHistory({error:true}); });
    return () => { live = false; };
  },[meeting, app.activeWorkspaceId, entry.id]);
  const summary = agenda(entry, ctx, contacts, history?.events);
  const taskButton = (t) => (
    <button
      className="dir-row"
      key={t.id}
      onClick={() => {
        close();
        app.setTaskDetail(t.id);
      }}
    >
      {t.status === "done" ? <CircleCheck /> : t.status === "waiting" ? (
        <Hourglass />
      ) : t.status === "doing" ? <CircleDashed /> : <Circle />}
      <span>
        {t.title}
        <small>
          {t.projectId && <ProjectGlyph project={ctx.projects.find(p => p.id === t.projectId)} size={14} />}
          {[
            ctx.projects.find((p) => p.id === t.projectId)?.name,
            t.status === "waiting"
              ? "Čekám"
              : t.status === "doing"
                ? "Rozpracováno"
                : "",
            t.dueDate && new Date(t.dueDate).toLocaleDateString("cs-CZ", { timeZone: "UTC" }),
          ]
            .filter(Boolean)
            .join(" · ")}
        </small>
      </span>
      <ChevronRight />
    </button>
  );
  return (
    <>
      <div className="dir-summary" style={{ "--contact-color": entry.color || "var(--zt-action)" }}>
        <div className="dir-role">
          <ContactMark entry={entry} />
          <strong>{entry.role_label || kinds[entry.kind]}</strong>
        </div>
        {entry.email && <small>{entry.email}</small>}
        <div className="dir-counts">
          <div><strong>{ctx.active.length}</strong><small>Otevřené</small></div>
          <div><strong>{ctx.done.length}</strong><small>Hotové</small></div>
          <div><strong>{ctx.projects.length}</strong><small>Projekty</small></div>
        </div>
      </div>
      <Communication app={app} entry={entry} entries={entries} />
      <ContextPanel kind="contact" id={entry.id}/>
      <Button onClick={() => { setHistory(null); result(""); show(true); }}>
        <ClipboardList size={17} />
        Připravit na schůzku
      </Button>
      {change && (
        <Button variant="secondary" onClick={() => change(entry)}>
          Upravit kontakt a vazby
          {ctx.mentions.length + ctx.noteHints.length
            ? " · nové zmínky " + (ctx.mentions.length + ctx.noteHints.length)
            : ""}
        </Button>
      )}
      {contacts.map((c) => (
        <button className="dir-row" key={c.id} onClick={() => view(c.id)}>
          <ContactMark entry={c} />
          <span>{c.name}</span>
          <ChevronRight />
        </button>
      ))}
      {!!ctx.projects.length && <h3>Projekty · {ctx.projects.length}</h3>}
      <div className="dir-projects">
        {ctx.projects.map((p) => (
          <Button
            size="sm"
            variant="secondary"
            key={p.id}
            onClick={() => {
              close();
              app.openProject(p.id);
            }}
          >
            <ProjectGlyph project={p} size={16} />
            {p.name}
          </Button>
        ))}
      </div>
      <h3>Otevřené úkoly · {ctx.active.length}</h3>
      {ctx.active.map(taskButton)}
      {!!ctx.done.length && (
        <details>
          <summary>Hotové · {ctx.done.length}</summary>
          {ctx.done.map(taskButton)}
        </details>
      )}
      {!!ctx.linkedNotes.length && (
        <>
          <h3>Poznámky</h3>
          {ctx.linkedNotes.map((n) => (
            <button
              className="dir-row"
              key={n.id}
              onClick={() => {
                close();
                app.openNote(n.id);
              }}
            >
              {title(n)}
              <ChevronRight />
            </button>
          ))}
        </>
      )}
      {change && tag && (
        <Button variant="ghost" onClick={() => archive([tag])}>
          {tag.archived ? "Vrátit z archivu" : "Archivovat u mě"} · {tag.name}
        </Button>
      )}
      <Dialog
        open={meeting}
        title="Podklady pro schůzku"
        onClose={() => show(false)}
        footer={
          <Button
            disabled={!history}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(summary);
                result("Zkopírováno");
              } catch {
                result("Vyber text a zkopíruj ho ručně.");
              }
            }}
          >
            Kopírovat podklady
          </Button>
        }
      >
        {!history && <small>Načítám historii…</small>}
        {history?.error && <small>Historie není dostupná. Podklady můžeš zkopírovat i bez ní.</small>}
        <div className="dir-agenda">{summary}</div>
        <small role="status">{copied}</small>
      </Dialog>
    </>
  );
}

// Keep links fresh after a device resumes, without replacing an open edit draft.
function refreshDirectory(refresh) {
  function visible() { if (!document.hidden) refresh(); }
  const timer = setInterval(visible, 30000);
  document.addEventListener("visibilitychange", visible);
  window.addEventListener("online", visible);
  window.addEventListener("zentero:directory-updated", visible);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", visible);
    window.removeEventListener("online", visible);
    window.removeEventListener("zentero:directory-updated", visible);
  };
}

export function LinkedContacts({ app, task, project }) {
  const space = app.activeWorkspaceId;
  const [data, setData] = useState(null);
  const [id, open] = useState(null);
  const [collapsed, collapse] = useState(false);
  useEffect(() => {
    if (!space || app.demo) return;
    let request = 0;
    function load() {
      const current = ++request;
      fetchDirectory(space).then(entries => {
        if (current === request) setData({space, entries});
      }).catch(() => { if (current === request) setData(null); });
    }
    load();
    const stop = refreshDirectory(load);
    return () => { request++; stop(); };
  }, [space, app.demo]);
  if (!data || data.space !== space) return null;
  const linked = data.entries.filter(entry => task ? entry.tasks.includes(task.id)
    : linkedItems(entry, app).projects.some(p => p.id === project.id));
  return <>
    {project && linked.length > 0 && (
      <section className="pj-contacts pj-panel" aria-label="Lidé a firmy">
        <h2>
          <button type="button" className="pj-contact-toggle" aria-expanded={!collapsed} onClick={() => collapse(!collapsed)}>
            <BookUser size={17} /> Lidé a firmy <span>{linked.length}</span><ChevronRight size={16} />
          </button>
        </h2>
        <div className="dir-links" hidden={collapsed}>
          {linked.map(entry => (
            <button type="button" key={entry.id} onClick={() => open(entry.id)}>
              <ContactMark entry={entry} />
              <span>{entry.name}<small>{entry.role_label || kinds[entry.kind]}</small></span>
              <ChevronRight size={16} />
            </button>
          ))}
        </div>
      </section>
    )}
    {task && !!linked.length && <div className="dir-links">
      <strong>Lidé a firmy</strong>
      {linked.map(entry => <button type="button" key={entry.id} onClick={() => open(entry.id)}>
        <ContactMark entry={entry} />{entry.name}
      </button>)}
    </div>}
    {id && <DirectoryBrowser app={app} task={task} initialId={id} close={() => open(null)}/>}
  </>;
}
