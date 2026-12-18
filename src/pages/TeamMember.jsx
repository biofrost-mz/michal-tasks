import { useEffect, useRef, useState } from "react";
import {
  Crown,
  Shield,
  UserRound,
  Eye,
  Star,
  Copy,
  CalendarDays,
  UserRoundMinus,
  ShieldCheck,
  ArrowLeftRight,
  FolderOpen,
  ChevronDown,
  Check,
} from "lucide-react";
import { Button } from "../components/ui/index.js";
import {
  Dialog,
  IconButton,
  Select,
  SegmentedControl,
} from "../design/Controls.jsx";
import { Notice } from "../design/Feedback.jsx";
import {
  canChangeMemberRole,
  canRemoveMember,
} from "../services/permissionService.js";
import { checkOpenAssignments } from "../services/workspaceService.js";
import {
  roles,
  stamp,
  label,
  available,
  openTasks,
  eligible,
  distribute,
  planChange,
  applyTeamChange,
} from "../context/team.js";
import { initials } from "../context/profilePreferences.js";
import { localDay } from "../context/workCalendar.js";
import { Face } from "./ProfileArt.jsx";
import { Silk } from "./TeamArt.jsx";

export function Avatar({ person, size = 44 }) {
  if (person.art >= 0 && person.art < 7) return <Face p={person} size={size} />;
  return (
    <span
      aria-hidden="true"
      className="tm-initials"
      style={{ width: size, height: size, fontSize: size * 0.34 }}
    >
      {initials(label(person))}
    </span>
  );
}
const icons = { owner: Crown, admin: Shield, member: UserRound, viewer: Eye };
export function Role({ role }) {
  const Icon = icons[role] || Eye;
  return (
    <span className="tm-role" data-role={role}>
      <Icon />
      {roles[role]?.[0] || "Neznámá role"}
    </span>
  );
}
export function RoleOptions({ values, selected, onChange }) {
  return (
    <div className="tm-roles">
      {values.map((r) => {
        const content = (
          <>
            <Role role={r} />
            <small>{roles[r][1]}</small>
          </>
        );
        return onChange ? (
          <button
            key={r}
            type="button"
            aria-label={roles[r][0]}
            aria-pressed={selected === r}
            onClick={() => onChange(r)}
          >
            {content}
            {selected === r && <Check />}
          </button>
        ) : (
          <div key={r}>{content}</div>
        );
      })}
    </div>
  );
}
function projectName(app, id) {
  return app.projects.find((p) => p.id === id)?.name || "Bez projektu";
}
export function Member({ app, person: p, pinned, pin, open, copy }) {
  const mine = p.userId === app.userId;
  const edit = !mine && canChangeMemberRole(app.workspaceRole, p.role);
  const tasks = openTasks(app).filter((t) => t.assigneeUserId === p.userId);
  const [today] = useState(() => localDay(Date.now(), "Europe/Prague"));
  const late = (t) => t.dueDate && t.dueDate < today;
  return (
    <section className="tm-card">
      <div className="tm-banner">
        <Silk seed={p.art || 0} />
        <button
          type="button"
          className="tm-pin"
          aria-label={pinned ? "Odepnout člena" : "Připnout člena"}
          aria-pressed={pinned}
          onClick={pin}
        >
          <Star fill={pinned ? "currentColor" : "none"} />
        </button>
      </div>
      <div className="tm-profile">
        <div className="tm-between">
          <Avatar person={p} size={86} />
          <Role role={p.role} />
        </div>
        <h3>{label(p)}</h3>
        {p.email && (
          <button
            type="button"
            className="tm-email"
            onClick={() => copy(p.email)}
            title="Kopírovat e-mail"
          >
            {p.email}
            <Copy />
          </button>
        )}
        {p.joinedAt && (
          <small>
            <CalendarDays />V týmu od {stamp(p.joinedAt)}
          </small>
        )}
        <div className="tm-actions">
          {edit && (
            <Button onClick={() => open("role")}>
              <Shield />
              Změnit roli
            </Button>
          )}
          <Button variant="secondary" onClick={() => open("info")}>
            <ShieldCheck />
            Přehled rolí
          </Button>
          {canRemoveMember(app.workspaceRole, p.role, { isSelf: mine }) && (
            <IconButton
              label="Odebrat člena"
              icon={UserRoundMinus}
              onClick={() => open("remove")}
            />
          )}
        </div>
        <h4>
          Otevřené úkoly <b>{tasks.length}</b>
        </h4>
        {!tasks.length && (
          <small>
            {p.role === "viewer"
              ? "Pozorovatel má přístup pouze pro čtení."
              : "Žádné otevřené úkoly."}
          </small>
        )}
        {[...new Set(tasks.map((t) => t.projectId))].map((id, i) => {
          const rows = tasks.filter((t) => t.projectId === id);
          const count = rows.filter(late).length;
          return (
            <details key={id || "none"} className="tm-project">
              <summary>
                <i
                  style={{
                    "--tm-color":
                      "var(--zt-" +
                      ["ai", "warning", "info", "action"][i % 4] +
                      ")",
                  }}
                >
                  <FolderOpen />
                </i>
                <span>
                  {projectName(app, id)}{" "}
                  {!!count && <em>{count} po termínu</em>}
                </span>
                {rows.length}
                <ChevronDown />
              </summary>
              {rows.map((t) => (
                <div key={t.id} className="tm-item">
                  <strong>{t.title}</strong>
                  <small className={late(t) ? "tm-late" : ""}>
                    {late(t) ? "Po termínu · " : ""}
                    {t.dueDate
                      ? stamp(t.dueDate + "T12:00:00Z")
                      : "Bez termínu"}
                  </small>
                </div>
              ))}
            </details>
          );
        })}
        {edit && tasks.length > 0 && (
          <Button
            className="tm-pass"
            variant="ghost"
            size="sm"
            onClick={() => open("pass")}
          >
            <ArrowLeftRight />
            Předat úkoly
          </Button>
        )}
      </div>
    </section>
  );
}

export function AccessDialog({ app, person, kind, close, complete, refresh }) {
  const pass = kind === "pass",
    remove = kind === "remove";
  const [next, choose] = useState(remove ? null : person.role);
  const [mode, setMode] = useState(pass ? "split" : "one");
  const [single, setSingle] = useState("");
  const [ids, setIds] = useState({});
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  const active = useRef(false);
  const lock = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const tasks = openTasks(app);
  const list = tasks.filter((t) => t.assigneeUserId === person.userId);
  const transfer = (pass || remove || next === "viewer") && !!list.length;
  const people = eligible(app.workspaceMembers, person.userId);
  const one = mode === "one";
  const dest = one ? Object.fromEntries(list.map((t) => [t.id, single])) : ids;
  const plan = planChange(app, person, next, dest);
  const counts = people.map((m) => {
    const before = tasks.filter((t) => t.assigneeUserId === m.userId).length;
    const add = transfer
      ? list.filter((t) => dest[t.id] === m.userId).length
      : 0;
    return { member: m, before, add };
  });
  const max = Math.max(1, ...counts.map((c) => c.before + c.add));
  function picker(task) {
    const value = one ? single : ids[task.id];
    const options = counts.map(({ member, before }) => ({
      value: member.userId,
      label: label(member) + (one ? " · " + before : ""),
    }));
    if (pass && !one) options.unshift({ value: "stay", label: "Ponechat" });
    return (
      <Select
        aria-label={one ? "Nový řešitel" : "Řešitel · " + task.title}
        placeholder="Vybrat"
        disabled={busy}
        value={
          options.some((o) => o.value === value)
            ? value
            : pass && !one
              ? "stay"
              : ""
        }
        options={options}
        onChange={(v) =>
          one
            ? setSingle(v)
            : setIds({ ...ids, [task.id]: v === "stay" ? "" : v })
        }
      />
    );
  }
  async function submit() {
    if (!plan || lock.current) return;
    lock.current = true;
    wait(true);
    try {
      const n = await applyTeamChange(
        app,
        person,
        next,
        dest,
        app.checkOpenAssignments || checkOpenAssignments,
        () => active.current,
      );
      if (active.current)
        complete(
          pass
            ? "Předané úkoly · " + n
            : remove
              ? "Člen byl odebrán."
              : "Role byla změněna.",
        );
    } catch (e) {
      if (active.current) warn(e.message);
    } finally {
      lock.current = false;
      if (active.current) wait(false);
    }
  }
  const title = pass
    ? "Předat úkoly"
    : remove
      ? "Odebrat člena"
      : "Změnit roli";
  return (
    <Dialog
      open
      title={title}
      onClose={() => {
        if (!busy) close();
      }}
      footer={
        <>
          <Button disabled={busy} variant="secondary" onClick={close}>
            Zrušit
          </Button>
          {error && refresh ? (
            <Button onClick={refresh}>Obnovit seznam</Button>
          ) : (
            <Button
              loading={busy}
              disabled={!plan || (!pass && next === person.role) || !!error}
              variant={remove ? "danger" : "primary"}
              onClick={submit}
            >
              {pass
                ? "Předat (" + (plan?.moves.length || 0) + ")"
                : remove
                  ? "Odebrat"
                  : "Uložit"}
            </Button>
          )}
        </>
      }
    >
      <fieldset className="tm-flow" disabled={busy || !!error}>
        <div className="tm-person">
          <Avatar person={person} />
          <strong>{label(person)}</strong>
          <Role role={person.role} />
        </div>
        {!pass && !remove && (
          <RoleOptions
            values={available({ role: app.workspaceRole })}
            selected={next}
            onChange={choose}
          />
        )}
        {remove && (
          <p>
            Člen ztratí přístup do prostoru. Jeho účet a dokončené úkoly
            zůstanou zachované.
          </p>
        )}
        {transfer && (
          <>
            {!pass && (
              <small>Před změnou přístupu předej všechny otevřené úkoly.</small>
            )}
            <SegmentedControl
              label="Způsob předání"
              options={[
                { value: "one", label: "Jeden řešitel" },
                { value: "split", label: "Po úkolech" },
              ]}
              value={mode}
              onChange={(v) => {
                if (v === "split" && single) setIds(dest);
                setMode(v);
              }}
            />
            <div className="tm-between">
              <strong>Úkoly · {list.length}</strong>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setIds(
                    distribute(tasks, app.workspaceMembers, person.userId),
                  );
                  setMode("split");
                }}
              >
                Rozdělit rovnoměrně
              </Button>
            </div>
            {one && picker()}
            <div>
              {list.map((t) => (
                <div className="tm-split" key={t.id}>
                  <div>
                    {t.title}
                    <small>{projectName(app, t.projectId)}</small>
                  </div>
                  {!one && picker(t)}
                </div>
              ))}
            </div>
            {counts.some((c) => c.add > 0) && (
              <div className="tm-load">
                <strong>Otevřené úkoly po předání</strong>
                {counts
                  .filter((c) => c.add > 0)
                  .map(({ member, before, add }) => (
                    <div className="tm-person" key={member.userId}>
                      <Avatar person={member} size={32} />
                      <div>
                        <div className="tm-between">
                          {label(member)}
                          <b>
                            +{add} · {before + add}
                          </b>
                        </div>
                        <div className="tm-loadbar">
                          <i style={{ width: (100 * before) / max + "%" }} />
                          <i style={{ width: (100 * add) / max + "%" }} />
                        </div>
                      </div>
                    </div>
                  ))}
                <small>
                  Zelená část ukazuje nové úkoly. Rozdělení vychází z počtu
                  otevřených úkolů.
                </small>
              </div>
            )}
          </>
        )}
        {error && <Notice type="error" title={error} />}
      </fieldset>
    </Dialog>
  );
}
