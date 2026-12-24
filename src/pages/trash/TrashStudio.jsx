import { stripNotePlainText } from "../../services/noteRelationsService.js";
import { useRef, useState } from "react";
import {
  CheckCircle2,
  Layers,
  NotebookPen,
  RotateCcw,
  Trash2,
  Search,
  ListChecks,
  History,
  ChevronRight,
  FolderOpen,
  Check,
} from "lucide-react";
import { DesignRoot } from "../../design/DesignRoot.jsx";
import { Dialog, Select, IconButton } from "../../design/Controls.jsx";
import { FeedbackProvider, Notice } from "../../design/Feedback.jsx";
import Button from "../../components/ui/Button.jsx";
import { useToast } from "../../components/Toast.jsx";
import { foldTag } from "../../context/tagStudio.js";
import { localDay } from "../../context/workCalendar.js";
import { Silk } from "../TeamArt.jsx";
import { TrashArt } from "./TrashArt.jsx";
import "./trash.css";

const kinds = {
  tasks: {
    label: "Úkol",
    plural: "Úkoly",
    target: "K řešení",
    icon: CheckCircle2,
    tone: "info",
  },
  projects: {
    label: "Projekt",
    plural: "Projekty",
    target: "Aktivní",
    icon: Layers,
    tone: "warning",
  },
  notes: {
    label: "Poznámka",
    plural: "Poznámky",
    target: "Koncept",
    icon: NotebookPen,
    tone: "ai",
  },
};
const title = (item) => item.title || item.name || "Bez názvu";
const key = (item) => item.type + ":" + item.id;
const date = (value) =>
  value
    ? new Date(value).toLocaleString("cs-CZ", {
        day: "numeric",
        month: "long",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Europe/Prague",
      })
    : "Datum není dostupné";
function period(item) {
  if (!item.updatedAt) return "Neznámé datum";
  const today = localDay(Date.now(), "Europe/Prague"),
    day = localDay(item.updatedAt, "Europe/Prague");
  const yesterday = localDay(Date.now() - 86400000, "Europe/Prague");
  return day === today
    ? "Dnes"
    : day === yesterday
      ? "Včera"
      : Date.now() - item.updatedAt < 604800000
        ? "Posledních 7 dní"
        : "Starší";
}
function Tile({ type }) {
  const { icon: Mark, tone } = kinds[type];
  return (
    <span className="tr-tile" data-tone={tone}>
      <Mark size={20} />
    </span>
  );
}
function contextName(item, app) {
  if (item.type === "projects")
    return (
      app.workspaces?.find((w) => w.id === app.activeWorkspaceId)?.name ||
      "Pracovní prostor"
    );
  const id = item.projectId || item.primaryProjectId;
  return (
    [...(app.projects || []), ...(app.trash.projects || [])].find(
      (p) => p.id === id,
    )?.name || "Bez projektu"
  );
}
function Related({ item, app, pick, checked }) {
  if (item.type !== "projects") return null;
  const rows = ["tasks", "notes"].flatMap((type) =>
    (app.trash[type] || [])
      .filter((t) => (t.projectId || t.primaryProjectId) === item.id)
      .map((t) => ({ ...t, type })),
  );
  return rows.length ? (
    <div className="tr-related">
      <strong>Související položky v koši</strong>
      {rows.map((t) => (
        <label key={key(t)}>
          <input
            type="checkbox"
            checked={checked.includes(key(t))}
            onChange={() => pick(key(t))}
          />
          <Tile type={t.type} />
          <span>{title(t)}</span>
        </label>
      ))}
    </div>
  ) : null;
}
function TrashContent({ app }) {
  const all = Object.keys(kinds).flatMap((type) =>
    (app.trash[type] || []).map((item) => ({ ...item, type })),
  );
  const [filter, setFilter] = useState("all");
  const [term, search] = useState("");
  const [sort, setSort] = useState("new");
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState([]);
  const [history, setHistory] = useState([]);
  const [modal, show] = useState(null);
  const [related, selectRelated] = useState([]);
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  const lock = useRef(false);
  const toast = useToast();
  const allowed = app.canEditContent !== false;
  const canDestroy = (items) => app.canDeleteProject !== false || !items.some((item) => item.type === "projects");
  const matches = (
    filter === "restored"
      ? history.filter((h) => !all.some((t) => key(t) === key(h)))
      : all.filter((t) => filter === "all" || filter === t.type)
  )
    .filter((t) =>
      foldTag(title(t) + " " + contextName(t, app)).includes(foldTag(term)),
    )
    .sort((a, b) =>
      sort === "name"
        ? title(a).localeCompare(title(b), "cs")
        : (sort === "old" ? 1 : -1) * ((a.updatedAt || 0) - (b.updatedAt || 0)),
    );
  const groups =
    sort === "name" || filter === "restored"
      ? [["", matches]]
      : [...new Set(matches.map(period))].map((p) => [
          p,
          matches.filter((t) => period(t) === p),
        ]);
  const chosen = all.filter(
    (t) => selected.includes(key(t)) && matches.some((m) => key(m) === key(t)),
  );
  function open(kind, items) {
    if (lock.current || (["delete", "undo"].includes(kind) && !canDestroy(items))) return;
    warn("");
    selectRelated([]);
    show({ kind, items });
  }
  function close() {
    if (!lock.current) {
      show(null);
      warn("");
    }
  }
  function toggle(item) {
    setSelected((old) =>
      old.includes(key(item))
        ? old.filter((i) => i !== key(item))
        : [...old, key(item)],
    );
  }
  async function execute(action, items) {
    if (lock.current || !items.length || !allowed || (action !== "restore" && !canDestroy(items))) return;
    lock.current = true;
    wait(true);
    warn("");
    let completed = 0,
      failed = false;
    const ordered =
      action === "restore"
        ? [...items].sort(
            (a, b) =>
              Number(b.type === "projects") - Number(a.type === "projects"),
          )
        : items;
    for (const item of ordered) {
      try {
        const result = await app.commitTrash({
          type: item.type,
          id: item.id,
          workspaceId: app.activeWorkspaceId,
          action,
          restoredAt: item.restoredAt,
        });
        if (result.contextChanged) {
          failed = true;
          break;
        }
        if (action === "restore")
          setHistory((old) => [
            { ...item, restoredAt: result.restoredAt },
            ...old.filter((t) => key(t) !== key(item)),
          ]);
        if (action === "undo")
          setHistory((old) => old.filter((t) => key(t) !== key(item)));
        setSelected((old) => old.filter((id) => id !== key(item)));
        completed++;
      } catch {
        failed = true;
        break;
      }
    }
    lock.current = false;
    wait(false);
    if (action === "delete" && completed) app.refetchAll?.();
    if (failed) {
      warn(
        "Dokončeno " +
          completed +
          " z " +
          items.length +
          ". Zbývající změny nebyly provedeny. Obnov data před dalším pokusem.",
      );
      show({ kind: "failure", items: [] });
    } else {
      show(null);
      setSelecting(false);
      toast(
        action === "restore"
          ? "Obnoveno · " + completed
          : action === "undo"
            ? "Vráceno do koše · " + completed
            : "Trvale smazáno · " + completed,
        "success",
      );
    }
  }
  const visibleHistory = history.filter(
    (h) => !all.some((t) => key(t) === key(h)),
  );
  return (
    <div className="tr-content">
      <header className="tr-hero">
        <Silk />
        <TrashArt />
        <div>
          <small>
            <FolderOpen size={16} />{" "}
            {app.workspaces?.find((w) => w.id === app.activeWorkspaceId)
              ?.name || "Pracovní prostor"}
          </small>
          <h1>Koš</h1>
          <p>
            {all.length} {all.length===1?"položka":all.length>=2&&all.length<=4?"položky":"položek"} v koši
            {visibleHistory.length>0&&" · "+visibleHistory.length+" obnoveno"}
          </p>
        </div>
      </header>
      <div className="tr-tabs" role="group" aria-label="Typ položky">
        {["all", ...Object.keys(kinds), "restored"].map((id) => (
          <button
            key={id}
            aria-pressed={filter === id}
            aria-label={id==="restored"?"Obnovené":undefined} title={id==="restored"?"Obnovené":undefined}
            onClick={() => {
              setFilter(id);
              setSelected([]);
              setSelecting(false);
            }}
          >
            {id === "all" ? (
              "Vše"
            ) : id === "restored" ? (
              <>
                <History size={16} /><span>Obnovené</span>
              </>
            ) : (
              kinds[id].plural
            )}
            <b>
              {id === "all"
                ? all.length
                : id === "restored"
                  ? visibleHistory.length
                  : all.filter((t) => t.type === id).length}
            </b>
          </button>
        ))}
      </div>
      <div className="tr-tools">
        <label className="tr-search">
          <Search size={18} />
          <input
            aria-label="Hledat v koši"
            placeholder="Hledat v koši…"
            value={term}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        {allowed && filter !== "restored" && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setSelecting(!selecting);
              setSelected([]);
            }}
          >
            <ListChecks size={17} />
            {selecting ? "Zrušit výběr" : "Vybrat"}
          </Button>
        )}
        <Select
          aria-label="Řazení koše"
          value={sort}
          onChange={setSort}
          options={[
            { value: "new", label: "Nejnovější" },
            { value: "old", label: "Nejstarší" },
            { value: "name", label: "Podle názvu" },
          ]}
        />
      </div>
      {selecting && (
        <div className="tr-bulk">
          <strong>Vybráno · {chosen.length}</strong>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setSelected(matches.map(key))}
          >
            Všechny
          </Button>
          <Button
            size="sm"
            disabled={!chosen.length}
            onClick={() => open("restore", chosen)}
          >
            <RotateCcw size={15} /> Obnovit
          </Button>
          <Button
            size="sm"
            variant="danger"
            disabled={!chosen.length || !canDestroy(chosen)}
            onClick={() => open("delete", chosen)}
          >
            Smazat
          </Button>
        </div>
      )}
      {!matches.length && (
        <Notice
          title={
            term
              ? "Žádné odpovídající položky"
              : filter === "restored"
                ? "Zatím nic obnoveného v této relaci."
                : "Koš je prázdný."
          }
        />
      )}
      {groups.map(
        ([label, rows]) =>
          rows.length > 0 && (
            <section className="tr-group" key={label}>
              {label && (
                <h3>
                  {label} <small>{rows.length}</small>
                </h3>
              )}
              <div className="tr-list">
                {rows.map((item) => (
                  <div
                    className="tr-row"
                    key={key(item)}
                    data-selected={selected.includes(key(item))}
                  >
                    <button
                      className="tr-main"
                      aria-label={selecting?undefined:(filter==="restored"?"Vrátit do koše · ":"Detail · ")+title(item)}
                      aria-pressed={selecting?selected.includes(key(item)):undefined}
                      onClick={() =>
                        selecting
                          ? toggle(item)
                          : open(filter === "restored" ? "undo" : "detail", [
                              item,
                            ])
                      }
                    >
                      {selecting ? (
                        <span className="tr-checkbox">
                          {selected.includes(key(item)) && <Check size={16} />}
                        </span>
                      ) : (
                        <Tile type={item.type} />
                      )}
                      <span>
                        <strong title={title(item)}>{title(item)}</strong>
                        <small>{contextName(item, app)}</small>
                        <small className="tr-mobile-date">
                          {date(item.updatedAt)}
                        </small>
                      </span>
                    </button>
                    <span className="tr-kind" data-tone={kinds[item.type].tone}>
                      {kinds[item.type].label}
                    </span>
                    <small className="tr-date">{date(item.updatedAt)}</small>
                    {!selecting && allowed && (filter !== "restored" || canDestroy([item])) && (
                      <>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={
                            filter === "restored" ? "Vrátit" : "Obnovit"
                          }
                          className="tr-restore"
                          onClick={() =>
                            open(filter === "restored" ? "undo" : "restore", [
                              item,
                            ])
                          }
                        >
                          <RotateCcw size={16} />
                          <span>
                            {filter === "restored" ? "Vrátit" : "Obnovit"}
                          </span>
                        </Button>
                        <IconButton
                          icon={ChevronRight}
                          label={"Otevřít · " + title(item)}
                          onClick={() =>
                            open(filter === "restored" ? "undo" : "detail", [
                              item,
                            ])
                          }
                        />
                      </>
                    )}
                  </div>
                ))}
              </div>
            </section>
          ),
      )}
      {modal && (
        <Dialog
          open
          title={
            {
              detail: "Detail položky",
              restore: "Obnovit položky?",
              delete: "Trvale smazat?",
              undo: "Vrátit obnovu?",
              failure: "Změnu se nepodařilo dokončit",
            }[modal.kind]
          }
          onClose={close}
          footer={
            modal.kind === "failure" ? (
              <Button
                onClick={() => {
                  close();
                  app.refetchAll?.();
                }}
              >
                Obnovit seznam
              </Button>
            ) : modal.kind === "detail" ? (
              allowed ? (
                <>
                  {canDestroy(modal.items) && <Button
                    variant="ghost"
                    className="tr-danger"
                    onClick={() => open("delete", modal.items)}
                  >
                    <Trash2 size={16} /> Trvale smazat
                  </Button>}
                  <Button onClick={() => open("restore", modal.items)}>
                    <RotateCcw size={16} /> Obnovit
                  </Button>
                </>
              ) : (
                <Button onClick={close}>Zavřít</Button>
              )
            ) : (
              <>
                <Button variant="secondary" disabled={busy} onClick={close}>
                  Zrušit
                </Button>
                <Button
                  loading={busy}
                  variant={modal.kind === "delete" ? "danger" : "primary"}
                  onClick={() =>
                    execute(modal.kind, [
                      ...modal.items,
                      ...all.filter(
                        (t) =>
                          related.includes(key(t)) &&
                          !modal.items.some((x) => key(x) === key(t)),
                      ),
                    ])
                  }
                >
                  {modal.kind === "delete"
                    ? "Trvale smazat"
                    : modal.kind === "undo"
                      ? "Vrátit do koše"
                      : "Obnovit"}
                </Button>
              </>
            )
          }
        >
          <div className="tr-dialog">
            {modal.items.map((item) => (
              <div key={key(item)} className="tr-item-detail">
                <Tile type={item.type} />
                <div>
                  <strong>{title(item)}</strong>
                  <small>
                    {kinds[item.type].label} · {modal.kind==="detail"?contextName(item,app):date(item.updatedAt)}
                  </small>
                </div>
              </div>
            ))}
            {modal.kind === "detail" && (
              <>
                <p>
                  {modal.items[0].description ||
                    stripNotePlainText(modal.items[0].content||"").slice(0,250) ||
                    "Bez popisu."}
                </p>
                <div className="tr-change">
                  <small>Poslední změna</small>
                  <strong>{date(modal.items[0].updatedAt)}</strong>
                  <small>Autor smazání se neukládá.</small>
                </div>
              </>
            )}
            {["detail", "restore"].includes(modal.kind) && (
              <div className="tr-callout">
                <RotateCcw size={18} />
                <div>
                  <strong>Po obnovení</strong>
                  {modal.items.map((item) => (
                    <p key={key(item)}>
                      {kinds[item.type].label} → {kinds[item.type].target}
                      {item.type !== "projects"
                        ? " · " + contextName(item, app)
                        : ""}
                    </p>
                  ))}
                </div>
              </div>
            )}
            {modal.kind === "restore" &&
              modal.items.map((item) => (
                <Related
                  key={key(item)}
                  item={item}
                  app={app}
                  checked={related}
                  pick={(id) =>
                    selectRelated((old) =>
                      old.includes(id)
                        ? old.filter((x) => x !== id)
                        : [...old, id],
                    )
                  }
                />
              ))}
            {modal.kind === "delete" && (
              <Notice type="warning" title="Tuto změnu nelze vrátit.">
                Přílohy a související záznamy mohou být odstraněny. U projektu
                zůstanou úkoly a poznámky, vazba na smazaný projekt se odstraní.
              </Notice>
            )}
            {modal.kind === "undo" && (
              <small>
                Vrácení se provede jen pokud se položka od obnovení nezměnila.
              </small>
            )}
            {error && <Notice type="error" title={error} />}
          </div>
        </Dialog>
      )}
    </div>
  );
}
export default function TrashStudio({ app }) {
  return (
    <DesignRoot settings={app.uiSettings} className="tr-root">
      <FeedbackProvider key={app.userId + ":" + app.activeWorkspaceId}>
        <TrashContent app={app} />
      </FeedbackProvider>
    </DesignRoot>
  );
}
