import { duplicateTasks } from "./relationships.js";
import { usePrefsReload } from "../../sync/usePreferenceSync.js";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  ArrowDown,
  ArrowUp,
  Blend,
  Check,
  ChevronDown,
  Ellipsis,
  FolderTree,
  LibraryBig,
  ListChecks,
  PanelsTopLeft,
  Plus,
  Search,
  Star,
  Workflow,
  Zap,
  Lightbulb,
} from "lucide-react";
import { DesignRoot } from "../../design/DesignRoot.jsx";
import { FeedbackProvider, Notice } from "../../design/Feedback.jsx";
import { Dialog, IconButton, Select } from "../../design/Controls.jsx";
import { Button } from "../../components/ui/index.js";
import { useToast } from "../../components/Toast.jsx";
import { localDay } from "../../context/workCalendar.js";
import {
  buildIndex,
  sections,
  keyForTags,
  readTags,
  duplicate,
  expiredMeta,
  foldTag,
  conflictingTags,
  actionPatch,
  expirationChanges,
  similarTags,
} from "../../context/tagStudio.js";
import {
  StudioContext,
  useStudio,
  Sheet,
  Chip,
  Glyph,
  colorVars,
} from "./Elements.jsx";
import Detail from "./Detail.jsx";
import { Editor, Groups } from "./Editor.jsx";
import {
  Library,
  Combos,
  Rules,
  Cards,
  Assign,
  Actions,
  Merge,
  Bulk,
  Recovery,
  NewTask,
  PersonalLinks,
} from "./Tools.jsx";
import "./tags.css";
import Directory from "./Directory.jsx";

function Row({ row, max, active, bulk, toggle, marked, move, drop }) {
  const { select, show } = useStudio();
  return (
    <div
      className="tg-row"
      style={colorVars(row.color)}
      data-active={active}
      draggable={!!move}
      onDragStart={(e) => {
        if (move) e.dataTransfer.setData("text/plain", row.id);
      }}
      onDragOver={(e) => {
        if (move) e.preventDefault();
      }}
      onDrop={(e) => {
        if (move) {
          e.preventDefault();
          drop(e.dataTransfer.getData("text/plain"), row.id);
        }
      }}
    >
      <button
        className="tg-main"
        onClick={() => (bulk ? toggle(row.id) : select(row))}
        aria-pressed={bulk ? marked : active}
      >
        <i>
          {bulk && marked ? (
            <Check size={18} />
          ) : (
            <Glyph name={row.meta.icon} />
          )}
        </i>
        <strong title={row.name}>{row.name}</strong>
        {!row.archived && row.meta.rule && row.meta.rule !== "none" && (
          <Zap className="tg-rule" size={14} />
        )}
        {!move && (
          <span className="tg-track">
            <i style={{ width: (row.tasks.length / max) * 100 + "%" }} />
          </span>
        )}
        <small>{row.tasks.length}×</small>
      </button>
      {move && (
        <>
          <IconButton
            icon={ArrowUp}
            disabled={!move.prev}
            label={"Výš · " + row.name}
            onClick={move.prev}
          />
          <IconButton
            icon={ArrowDown}
            disabled={!move.next}
            label={"Níže · " + row.name}
            onClick={move.next}
          />
        </>
      )}
      {!bulk && (
        <IconButton
          label={"Možnosti · " + row.name}
          icon={Ellipsis}
          onClick={() => show("actions", row)}
        />
      )}
    </div>
  );
}
const tools = [
  ["combos", Blend, "Kombinace", "Kombinace", "action"],
  ["library", LibraryBig, "Knihovna sad", "Sady", "ai"],
  ["rules", Workflow, "Automatizace", "Pravidla", "warning"],
  ["cards", PanelsTopLeft, "Vzhled na kartě", "Karty", "info"],
];
function Modal({ modal, row }) {
  const [previewTime] = useState(Date.now);
  const {
    show,
    close,
    run,
    app,
    rows,
    prefs,
    canEdit,
    error,
    runBatch,
    today,
  } = useStudio();
  const { kind, task } = modal;
  if (modal.id && !row)
    return (
      <Sheet title="Štítek už není dostupný">
        Obnov stránku a zkontroluj seznam.
      </Sheet>
    );
  if (kind === "detail")
    return (
      <Dialog open title="Detail štítku" onClose={close}>
        <Detail row={row} key={row.id} />
      </Dialog>
    );
  if (kind === "newtask") return <NewTask row={row} />;
  if (kind === "personal-links") return <PersonalLinks row={row} />;
  if (kind === "merge") return <Merge row={row} initialTarget={modal.target} />;
  if (kind === "bulk") return <Bulk items={modal.items} />;
  if (kind === "recover") return <Recovery />;
  if (kind === "expiry") {
    const commands = expirationChanges(rows, today);
    return (
      <Sheet
        title="Zpracovat platnost"
        action={() => runBatch(commands, "Přiřazení odebrána.")}
        label="Odebrat přiřazení"
        disabled={!commands.length}
      >
        <p>
          {commands.length} přiřazení splňuje nastavené podmínky. Odebere se
          pouze vazba, úkoly zůstanou.
        </p>
      </Sheet>
    );
  }
  if (kind === "actions") return <Actions row={row} />;
  if (kind === "edit")
    return <Editor row={row} initialTab={modal.initialTab} />;
  if (kind === "groups") return <Groups />;
  if (kind === "library") return <Library />;
  if (kind === "combos") return <Combos initial={modal.initial} />;
  if (kind === "cards") return <Cards />;
  if (kind === "rules") return <Rules />;
  if (kind === "assign") return <Assign row={row} />;
  if (kind === "link") {
    const attach = !task.tagIds.includes(row.id);
    const conflicts = attach ? conflictingTags(rows, prefs, row.id, task) : [];
    const patch = attach
      ? actionPatch(
          row.meta,
          task,
          app.workspaceMembers || [],
          previewTime,
          () => "preview",
        )
      : null;
    return (
      <Sheet
        title={attach ? "Přiřadit štítek?" : "Odebrat z úkolu?"}
        label={
          attach ? (patch ? "Přiřadit a provést akci" : "Přiřadit") : "Odebrat"
        }
        disabled={!!conflicts.length}
        action={() =>
          run(
            { type: "link", id: row.id, taskId: task.id, attach, patch },
            attach ? "Štítek byl přiřazen." : "Přiřazení bylo odebráno.",
          )
        }
      >
        <Chip row={row} />
        <strong>{task.title}</strong>
        {conflicts.length > 0 && (
          <Notice type="warning" title="Výlučná skupina">
            Nejdřív odeber {conflicts.map((t) => t.name).join(", ")}.
          </Notice>
        )}
        {patch && (
          <Notice type="info" title="Akce po přiřazení">
            {patch.priority
              ? "Priorita: " +
                { low: "Nízká", medium: "Střední", high: "Vysoká" }[
                  patch.priority
                ]
              : patch.assigneeUserId
                ? "Řešitel: " +
                  (app.workspaceMembers.find(
                    (m) => m.userId === patch.assigneeUserId,
                  )?.displayName || "Vybraný člen")
                : patch.subtasks
                  ? "Doplnit podúkoly"
                  : "Připomínka: " +
                    new Date(patch.remindAt).toLocaleString("cs-CZ")}
          </Notice>
        )}
        <small>Uvidí celý tým. Ostatní štítky zůstanou beze změny.</small>
      </Sheet>
    );
  }
  if (kind === "delete")
    return (
      <Sheet
        title="Smazat štítek?"
        label="Smazat pro všechny"
        danger
        action={() => run({ type: "delete", id: row.id }, "Štítek byl smazán.")}
      >
        <Chip row={row} />
        <p>
          Štítek zmizí všem v prostoru, včetně přiřazení k úkolům. Úkoly
          zůstanou zachované. Tuto změnu nelze vrátit.
        </p>
        <small>
          Počet přímých přiřazení mimo koš ·{" "}
          {row.tasks.filter((t) => t.tagIds.includes(row.id)).length}
        </small>
        <Button
          variant="secondary"
          onClick={() =>
            run(
              { type: "deleteRecoverable", id: row.id },
              "Štítek byl smazán. Lze jej obnovit v této relaci.",
            )
          }
        >
          Smazat s možností obnovy
        </Button>
      </Sheet>
    );
  if (kind === "tips") {
    const duplicates = duplicateTasks(app.tasks);
    const suggestions = rows
      .filter((t) => !t.archived && foldTag(t.name).length >= 3)
      .flatMap((t) =>
        app.tasks
          .filter(
            (a) =>
              a.status !== "done" &&
              !a.tagIds.includes(t.id) &&
              foldTag(a.title).includes(foldTag(t.name)),
          )
          .map((a) => [t, a]),
      )
      .slice(0, 12);
    return (
      <Sheet title="Návrhy přiřazení">
        <small>
          Podle shody názvu štítku s textem otevřeného úkolu. Vyhodnocení
          probíhá v prohlížeči.
        </small>
        {suggestions.map(([t, a]) => (
          <button
            key={t.id + a.id}
            className="tg-between"
            disabled={!canEdit}
            onClick={() => show("link", t, { task: a })}
          >
            <strong>{a.title}</strong>
            <Chip row={t} />
          </button>
        ))}
        {!suggestions.length && <p>Žádné nové shody.</p>}
        {!!duplicates.length && <h3>Možné duplicity úkolů · {duplicates.length}</h3>}
        {duplicates.map(pair => <div className="dir-stack" key={pair[1].id}>
          <small>{app.projects.find(p=>p.id===pair[0].projectId)?.name || "Bez projektu"} · shoda názvu</small>
          {pair.map(item => <button className="tg-between" key={item.id} onClick={()=>{close();app.setTaskDetail(item.id);}}>
            {item.title}<small>{item.dueDate || "Bez termínu"}</small>
          </button>)}
        </div>)}
        <h3>Podobné štítky</h3>
        {similarTags(rows).map(({ a, b, both }) => (
          <button
            className="tg-between"
            key={a.id + b.id}
            disabled={!canEdit}
            onClick={() => show("merge", a, {target:b.id})}
          >
            <span className="tg-wrap">
              <Chip row={a} />
              <Chip row={b} />
            </span>
            <small>{both} společných úkolů</small>
          </button>
        ))}
        <h3>Úklid</h3>
        {rows
          .filter((t) => !t.archived && !t.tasks.length)
          .slice(0, 6)
          .map((t) => (
            <button
              className="tg-between"
              key={t.id}
              onClick={() => show("actions", t)}
            >
              <Chip row={t} />
              <small>Nepoužité</small>
            </button>
          ))}
        <small>
          Jde o místní doporučení podle názvů a vazeb. Každou změnu potvrzuješ.
        </small>
      </Sheet>
    );
  }
  if (kind === "sample")
    return (
      <Sheet title="Ukázkový úkol">
        <strong>{task.title}</strong>
        <div className="tg-wrap">
          {rows
            .filter((t) => task.tagIds.includes(t.id))
            .map((t) => (
              <Chip row={t} key={t.id} />
            ))}
        </div>
        <small>V přihlášené aplikaci se otevře detail úkolu.</small>
      </Sheet>
    );
  return error;
}
function Content({ app }) {
  const key = keyForTags(app.userId, app.activeWorkspaceId);
  const [prefs, setPrefs] = useState(() => readTags(key, app.tagDefaults));
  usePrefsReload(key, () => setPrefs(readTags(key, app.tagDefaults)));
  const [query, search] = useState("");
  const [filter, filterBy] = useState("all");
  const [picked, pick] = useState(null);
  const [recoveries, setRecoveries] = useState([]);
  const [collapsed, collapse] = useState([]);
  const [bulk, mark] = useState(null);
  const [modal, open] = useState(null);
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  const [wide, resize] = useState(false);
  const [today, tick] = useState(() => localDay(Date.now(), "Europe/Prague"));
  const host = useRef(null),
    lock = useRef(false);
  const toast = useToast();
  useEffect(() => {
    const observer = new ResizeObserver(([e]) =>
      resize(e.contentRect.width >= 790),
    );
    observer.observe(host.current);
    const timer = setInterval(
      () => tick(localDay(Date.now(), "Europe/Prague")),
      30000,
    );
    return () => {
      observer.disconnect();
      clearInterval(timer);
    };
  }, []);
  const canEdit = app.canEditContent;
  const rows = useMemo(
    () => buildIndex(app.tags, app.tasks, prefs, today),
    [app.tags, app.tasks, prefs, today],
  );
  const groups = sections(rows, prefs, query, filter);
  const visible = groups.flatMap((g) => g.items);
  const current = visible.find((t) => t.id === picked) || visible[0];
  const max = rows[0]?.tasks.length || 1;
  const unused = rows.filter((t) => !t.archived && !t.tasks.length).length;
  function show(kind, row, extra = {}) {
    if (lock.current) return;
    warn("");
    open({ kind, id: row?.id, ...extra });
  }
  function close() {
    if (!lock.current) {
      warn("");
      open(null);
    }
  }
  function select(t) {
    if (!visible.includes(t)) {
      search("");
      filterBy(t.archived ? "archive" : "all");
      collapse([]);
    }
    pick(t.id);
    if (wide) close();
    else show("detail", t);
  }
  function local(next) {
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setPrefs(next);
      window.dispatchEvent(new Event("zentero:tag-preferences"));
      return true;
    } catch {
      const msg =
        "Místní nastavení nelze uložit. Zkontroluj místo v prohlížeči.";
      if (modal) warn(msg);
      else toast(msg, "error");
      return false;
    }
  }
  async function run(cmd, message, next) {
    if (lock.current || !canEdit) return;
    lock.current = true;
    wait(true);
    warn("");
    try {
      const result = await app.commitTags(cmd);
      if (result?.contextChanged) return;
      if (cmd.patch) {
        const changed = await app.updateTask(
          cmd.taskId,
          (task) =>
            actionPatch(
              prefs.meta[cmd.id] || {},
              task,
              app.workspaceMembers || [],
            ) || {},
        );
        if (!changed?.ok) throw new Error("Štítek přiřazen, akce selhala.");
      }
      if (cmd.type === "deleteRecoverable" && result?.taskIds)
        setRecoveries((old) => [
          { snapshot: result, meta: prefs.meta[cmd.id] || {} },
          ...old,
        ]);
      if (cmd.type === "recover")
        setRecoveries((old) => old.filter((r) => r.snapshot.id !== cmd.id));
      let ok = true;
      if (next) ok = local(next);
      if (["delete", "merge", "deleteRecoverable"].includes(cmd.type)) {
        const meta = { ...prefs.meta };
        delete meta[cmd.id];
        local({
          ...prefs,
          meta,
          order: prefs.order.filter((id) => id !== cmd.id),
        });
      }
      if (cmd.items) {
        pick(cmd.items[0].id);
        search("");
        filterBy("all");
        collapse([]);
      }
      open(null);
      toast(
        ok
          ? message
          : "Štítky jsou uložené v týmu. Osobní vzhled se nepodařilo uložit.",
        ok ? "success" : "error",
      );
    } catch (e) {
      warn(
        e?.message === "Štítek přiřazen, akce selhala."
          ? e.message
          : "Zápis se nepodařilo ověřit. Zkontroluj připojení a oprávnění. Před opakováním obnov data.",
      );
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  async function runBatch(commands, message) {
    if (lock.current || !canEdit) return;
    lock.current = true;
    wait(true);
    warn("");
    let completed = 0;
    try {
      for (const command of commands) {
        const result = await app.commitTags(command);
        if (result?.contextChanged) throw new Error("Prostor změněn");
        completed++;
      }
      open(null);
      mark(null);
      toast(message, "success");
    } catch {
      warn(
        "Provedeno " +
          completed +
          " z " +
          commands.length +
          ". Obnov seznam a zkontroluj zbývající změny.",
      );
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  function saveTags(list, edit, group) {
    if (list.some((t) => duplicate(rows, t.name, t.id))) {
      warn("Shodný štítek už existuje.");
      return;
    }
    const meta = { ...prefs.meta };
    const items = list.map((t) => {
      meta[t.id] = t.meta;
      return { id: t.id, name: t.name, color: t.color };
    });
    const next = {
      ...prefs,
      meta,
      groups:
        group && !prefs.groups.some((g) => g.id === group.id)
          ? [...prefs.groups, group]
          : prefs.groups,
    };
    if (edit) {
      const previous = app.tags.find((t) => t.id === items[0].id);
      if (
        previous?.name === items[0].name &&
        previous.color === items[0].color
      ) {
        if (local(next)) {
          close();
          toast("Uloženo", "success");
        }
        return;
      }
    }
    run(
      { type: edit ? "edit" : "create", id: items[0].id, items },
      edit ? "Štítek byl upraven." : "Vytvořeno · " + items.length,
      next,
    );
  }
  function pin(t) {
    if (
      local({
        ...prefs,
        meta: { ...prefs.meta, [t.id]: { ...t.meta, pin: !t.meta.pin } },
      })
    ) {
      collapse(collapsed.filter((id) => id !== "fav"));
      pick(t.id);
      if (modal?.kind === "actions") close();
    }
  }
  function archive(items) {
    const meta = { ...prefs.meta };
    for (const t of items)
      meta[t.id] = t.archived
        ? expiredMeta(t.meta)
        : { ...t.meta, archived: true };
    if (local({ ...prefs, meta })) {
      mark(null);
      close();
      toast(
        items[0].archived
          ? "Vráceno z archivu."
          : "Přesunuto do místního archivu.",
        "success",
      );
    }
  }
  const manual = prefs.sort === "manual" && !query && !bulk;
  function move(i, j) {
    if (!visible[j]) return;
    return () => {
      const order = sections(rows, prefs, "", "all")[0]
        .items.concat(sections(rows, prefs, "", "archive")[0].items)
        .map((t) => t.id);
      const a = order.indexOf(visible[i].id),
        b = order.indexOf(visible[j].id);
      [order[a], order[b]] = [order[b], order[a]];
      local({ ...prefs, order });
    };
  }
  function drop(from, to) {
    if (
      !manual ||
      from === to ||
      !visible.some((t) => t.id === from) ||
      !visible.some((t) => t.id === to)
    )
      return;
    const ids = sections(rows, prefs, "", "all")[0]
      .items.concat(sections(rows, prefs, "", "archive")[0].items)
      .map((t) => t.id);
    const index = ids.indexOf(to);
    ids.splice(ids.indexOf(from), 1);
    ids.splice(index, 0, from);
    local({ ...prefs, order: ids });
  }
  function openTask(task) {
    if (app.demo) show("sample", null, { task });
    else {
      close();
      app.setTaskDetail(task.id);
    }
  }
  const context = {
    app,
    rows,
    prefs,
    local,
    today,
    wide,
    canEdit,
    busy,
    error,
    saveTags,
    recoveries,
    runBatch,
    show,
    close,
    run,
    pin,
    select,
    archive,
    openTask,
  };
  const selected = visible.filter((t) => bulk?.includes(t.id));
  return (
    <StudioContext.Provider value={context}>
      <div className="tg-body" ref={host}>
        <header className="tg-between">
          <h1>
            Štítky <span>{rows.length}</span>
          </h1>
          <div className="tg-inline">
            {canEdit && (
              <IconButton
                label="Návrhy přiřazení"
                icon={Lightbulb}
                onClick={() => show("tips")}
              />
            )}
            <Button
              aria-label="Skupiny"
              variant="secondary"
              onClick={() => show("groups")}
            >
              <FolderTree size={17} />
              <span className="tg-long">Skupiny</span>
            </Button>
            {canEdit && (
              <Button aria-label="Nový štítek" onClick={() => show("edit")}>
                <Plus size={17} />
                <span className="tg-create">Nový štítek</span>
              </Button>
            )}
          </div>
        </header>
        <Directory app={app} rows={rows} archive={archive} />
        <nav className="tg-tools" aria-label="Nástroje štítků">
          {tools
            .filter(([key]) => canEdit || !["library", "rules"].includes(key))
            .map(([key, _Icon, name, short, tone]) => (
              <button key={key} aria-label={name} onClick={() => show(key)}>
                <i data-tone={tone}>
                  <_Icon size={18} />
                </i>
                <span className="tg-long">{name}</span>
                <span className="tg-short">{short}</span>
              </button>
            ))}
        </nav>
        {!!recoveries.length && (
          <Button variant="secondary" onClick={() => show("recover")}>
            Nedávno smazané · {recoveries.length}
          </Button>
        )}
        {prefs.combos.some((c) => c.pin) && (
          <div className="tg-wrap">
            {prefs.combos
              .filter((c) => c.pin)
              .map((c) => (
                <Button
                  variant="secondary"
                  key={c.id}
                  onClick={() => show("combos", null, { initial: c })}
                >
                  <Blend size={16} />
                  {c.name}
                </Button>
              ))}
          </div>
        )}
        <div className="tg-grid">
          <section className="tg-panel">
            <div className="tg-inline">
              <label className="tg-search">
                <Search size={17} />
                <input
                  aria-label="Hledat štítek"
                  type="search"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                  placeholder="Hledat štítek"
                />
              </label>
              <IconButton
                label="Hromadný výběr"
                icon={ListChecks}
                aria-pressed={!!bulk}
                onClick={() => mark(bulk ? null : [])}
              />
            </div>
            <div className="tg-filters">
              {["all", "unused", "archive"].map((id, i) => (
                <button
                  key={id}
                  aria-label={["Všechny", "Nepoužité", "Archiv"][i]} title={["Všechny", "Nepoužité", "Archiv"][i]}
                  aria-pressed={filter === id}
                  onClick={() => {
                    filterBy(id);
                    mark(null);
                  }}
                >
                  {
                    [
                      "Všechny",
                      <>Nepoužité <small>{unused}</small></>,
                      <><Archive size={16} /><span className="tg-archive-label">Archiv</span></>,
                    ][i]
                  }
                </button>
              ))}
              <Select
                aria-label="Řazení štítků"
                value={prefs.sort}
                options={[
                  { value: "group", label: "Skupiny" },
                  { value: "count", label: "Použití" },
                  { value: "name", label: "Název" },
                  { value: "manual", label: "Ručně" },
                ]}
                onChange={(sort) => local({ ...prefs, sort })}
              />
            </div>
            {bulk && (
              <div className="tg-between tg-example">
                <strong>Vybráno · {selected.length}</strong>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!selected.length}
                  onClick={() => show("bulk", null, { items: selected })}
                >
                  Upravit vybrané
                </Button>
                <Button
                  size="sm"
                  disabled={!selected.length}
                  onClick={() => archive(selected)}
                >
                  {filter === "archive" ? "Vrátit" : "Archivovat u mě"}
                </Button>
              </div>
            )}
            {!visible.length && (
              <Notice
                title={
                  !app.loaded
                    ? "Načítám štítky…"
                    : !rows.length
                      ? "Zatím tu nejsou žádné štítky."
                      : query
                        ? "Žádný štítek neodpovídá hledání."
                        : filter === "archive"
                          ? "Archiv je prázdný."
                          : "Všechny štítky se používají."
                }
                action={
                  query && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => search("")}
                    >
                      Zrušit hledání
                    </Button>
                  )
                }
              />
            )}
            {groups.map(
              (g) =>
                !!g.items.length && (
                  <div className="tg-group" key={g.id}>
                    {g.name && (
                      <button
                        className="tg-between"
                        aria-expanded={!collapsed.includes(g.id)}
                        onClick={() =>
                          collapse(
                            collapsed.includes(g.id)
                              ? collapsed.filter((id) => id !== g.id)
                              : [...collapsed, g.id],
                          )
                        }
                      >
                        <h3>
                          {g.id === "fav" && (
                            <Star size={15} fill="currentColor" />
                          )}
                          {g.name}
                          <small>{g.items.length}</small>
                        </h3>
                        <ChevronDown size={16} />
                      </button>
                    )}
                    {!collapsed.includes(g.id) &&
                      g.items.map((row, i) => (
                        <Row
                          key={row.id}
                          row={row}
                          max={max}
                          bulk={bulk}
                          marked={bulk?.includes(row.id)}
                          toggle={(id) =>
                            mark(
                              bulk.includes(id)
                                ? bulk.filter((k) => k !== id)
                                : [...bulk, id],
                            )
                          }
                          active={wide && current === row}
                          drop={drop}
                          move={
                            manual
                              ? { prev: move(i, i - 1), next: move(i, i + 1) }
                              : null
                          }
                        />
                      ))}
                  </div>
                ),
            )}
          </section>
          {wide && current && <Detail key={current.id} row={current} />}
        </div>
      </div>
      {modal && (
        <Modal
          key={modal.kind + modal.id}
          modal={modal}
          row={rows.find((t) => t.id === modal.id)}
        />
      )}
    </StudioContext.Provider>
  );
}
export default function TagStudio({ app }) {
  return (
    <DesignRoot className="tg-root" settings={app.uiSettings}>
      <FeedbackProvider
        key={JSON.stringify([
          app.userId,
          app.activeWorkspaceId,
          app.workspaceRole,
        ])}
      >
        <Content app={app} />
      </FeedbackProvider>
    </DesignRoot>
  );
}
