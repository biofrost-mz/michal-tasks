import { useEffect, useRef, useState } from "react";
import {
  ChevronRight,
  Mail,
  Search,
  SlidersHorizontal,
  Star,
  UserRoundPlus,
  UsersRound,
} from "lucide-react";
import { DesignRoot } from "../design/DesignRoot.jsx";
import { FeedbackProvider, Notice } from "../design/Feedback.jsx";
import {
  IconButton,
  Dialog,
  Select,
  Field,
  SegmentedControl,
} from "../design/Controls.jsx";
import { Button, Panel } from "../components/ui/index.js";
import { useToast } from "../components/Toast.jsx";
import { canInviteMembers } from "../services/permissionService.js";
import { keyFor, readLocal } from "../context/profilePreferences.js";
import {
  roles,
  label,
  openTasks,
  membersFor,
  teamKey,
} from "../context/team.js";
import {
  Avatar,
  Role,
  RoleOptions,
  Member,
  AccessDialog,
} from "./TeamMember.jsx";
import { useInvitations, InviteList, InviteDialog } from "./TeamInvites.jsx";
import "./settingsLayout.css";
import "./team.css";

const filters = { role: "all", order: "role" };
function FilterDialog({ initial, close, apply }) {
  const [value, set] = useState(initial);
  return (
    <Dialog
      open
      title="Filtr a řazení"
      onClose={close}
      footer={
        <>
          <Button variant="secondary" onClick={() => set(filters)}>
            Obnovit
          </Button>
          <Button onClick={() => apply(value)}>Použít</Button>
        </>
      }
    >
      <div className="tm-flow">
        <Field label="Role">
          <Select
            value={value.role}
            onChange={(role) => set({ ...value, role })}
            options={[
              { value: "all", label: "Všechny role" },
              ...Object.keys(roles).map((r) => ({
                value: r,
                label: roles[r][0],
              })),
            ]}
          />
        </Field>
        <Field label="Seřadit podle">
          <Select
            value={value.order}
            onChange={(order) => set({ ...value, order })}
            options={[
              { value: "role", label: "Role v týmu" },
              { value: "name", label: "Jméno" },
              { value: "tasks", label: "Nejvíc otevřených úkolů" },
            ]}
          />
        </Field>
        <small>
          Připnutí členové zůstávají nahoře. Připnutí platí jen pro tebe v tomto
          prohlížeči.
        </small>
      </div>
    </Dialog>
  );
}
function localOptions(key) {
  try {
    const stored = JSON.parse(localStorage.getItem(key)) || {};
    return {
      pins: Array.isArray(stored.pins)
        ? stored.pins.filter((v) => typeof v === "string")
        : [],
      labels: Object.fromEntries(
        Object.entries(stored.labels || {}).filter(
          ([, v]) => typeof v === "string",
        ),
      ),
    };
  } catch {
    return { pins: [], labels: {} };
  }
}
function Content({ app }) {
  const { userId, workspaceRole, activeWorkspaceId, workspaceMembers } = app;
  const notify = useToast();
  const key = teamKey(userId, activeWorkspaceId);
  const [options, set] = useState(() => localOptions(key));
  const [art, portrait] = useState(7);
  const [query, search] = useState("");
  const [filter, change] = useState(filters);
  const [tab, switchTo] = useState("team");
  const [selected, select] = useState(null);
  const [modal, show] = useState(null);
  const [wide, resize] = useState(false);
  const [now, tick] = useState(Date.now);
  const container = useRef(null);
  useEffect(() => {
    const el = container.current;
    const observer = new ResizeObserver(([entry]) =>
      resize(entry.contentRect.width >= 760),
    );
    observer.observe(el);
    const timer = setInterval(() => tick(Date.now()), 30000);
    return () => {
      observer.disconnect();
      clearInterval(timer);
    };
  }, []);
  useEffect(() => {
    if (app.demo) return;
    let active = true;
    readLocal(keyFor(userId, activeWorkspaceId)).then((p) => {
      if (active && p) portrait(p.art);
    });
    return () => {
      active = false;
    };
  }, [userId, activeWorkspaceId, app.demo]);
  const allowed = canInviteMembers(workspaceRole);
  const invites = useInvitations(app, allowed);
  const count = invites.rows.filter(
    (i) => Date.parse(i.expires_at) > now,
  ).length;
  const tasks = openTasks(app);
  const members = workspaceMembers.map((m) =>
    m.userId === userId && !app.demo ? { ...m, art } : m,
  );
  const results = membersFor(members, tasks, {
    term: query,
    ...filter,
    pins: options.pins,
  });
  const current =
    results.find((m) => m.userId === selected) ||
    results.find((m) => m.userId !== userId) ||
    results[0];
  const activeFilter = filter.role !== "all" || filter.order !== "role";
  const listing = tab === "team" || !allowed;
  const target = modal?.person;
  const dialog = modal?.kind;
  const open = (kind, entry) => show({ kind, entry });
  const close = () => show(null);
  function store(next) {
    try {
      localStorage.setItem(key, JSON.stringify(next));
      set(next);
      return true;
    } catch {
      return false;
    }
  }
  async function copy(value) {
    try {
      await navigator.clipboard.writeText(value);
      notify("Zkopírováno", "success");
    } catch {
      notify("Kopírování se nezdařilo. Zkopíruj text ručně.", "error");
    }
  }
  function profile(p) {
    const pinned = options.pins.includes(p.userId);
    return (
      <Member
        key={p.userId}
        app={app}
        person={p}
        pinned={pinned}
        copy={copy}
        pin={() => {
          const pins = pinned
            ? options.pins.filter((id) => id !== p.userId)
            : [...options.pins, p.userId];
          if (!store({ ...options, pins }))
            notify("Připnutí nelze uložit.", "error");
          select(p.userId);
        }}
        open={(kind) => show({ kind, person: p })}
      />
    );
  }
  function back() {
    if (wide || !target) close();
    else show({ kind: "member", person: target });
  }
  const tabs = [
    {
      value: "team",
      label: (
        <>
          <UsersRound />
          Členové <b>{members.length}</b>
        </>
      ),
    },
    {
      value: "invites",
      label: (
        <>
          <Mail />
          Pozvánky {invites.status === "ready" && <b>{count}</b>}
        </>
      ),
    },
  ];
  return (
    <div ref={container}>
      <div className="tm-between tm-header ws-head">
        <h2>Členové</h2>
        {allowed && (
          <Button onClick={() => open("new")}>
            <UserRoundPlus />
            Pozvat
          </Button>
        )}
      </div>
      <div className={"tm-layout" + (wide && listing ? " tm-wide" : "")}>
        <Panel className="tm-list">
          {allowed ? (
            <SegmentedControl
              label="Správa týmu"
              options={tabs}
              value={tab}
              onChange={switchTo}
            />
          ) : (
            <h4>
              <UsersRound />
              Členové <b>{members.length}</b>
            </h4>
          )}
          {listing ? (
            <>
              <div className="tm-between">
                <label className="tm-search">
                  <Search />
                  <input
                    aria-label="Hledat člena"
                    type="search"
                    value={query}
                    onChange={(e) => search(e.target.value)}
                    placeholder="Hledat jméno nebo e-mail"
                  />
                </label>
                <IconButton
                  label="Filtr a řazení"
                  icon={SlidersHorizontal}
                  aria-pressed={activeFilter}
                  onClick={() => open("filter")}
                />
              </div>
              {activeFilter && (
                <div className="tm-between">
                  <small>
                    {filter.role === "all"
                      ? "Všechny role"
                      : roles[filter.role][0]}{" "}
                    ·{" "}
                    {filter.order === "tasks"
                      ? "Podle úkolů"
                      : filter.order === "name"
                        ? "Podle jména"
                        : "Podle role"}
                  </small>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => change(filters)}
                  >
                    Zrušit filtr
                  </Button>
                </div>
              )}
              {results.length ? (
                <div>
                  {results.map((m) => (
                    <button
                      type="button"
                      className="tm-row"
                      key={m.userId}
                      aria-current={
                        wide && current.userId === m.userId ? "true" : undefined
                      }
                      onClick={() => {
                        select(m.userId);
                        if (!wide) show({ kind: "member", person: m });
                      }}
                    >
                      <Avatar person={m} />
                      <span>
                        <strong>
                          {options.pins.includes(m.userId) && (
                            <Star size={13} fill="currentColor" />
                          )}
                          {label(m)} {m.userId === userId && <b>Ty</b>}
                        </strong>
                        <small>
                          {filter.order === "tasks"
                            ? "Otevřené úkoly · " +
                              tasks.filter((t) => t.assigneeUserId === m.userId)
                                .length
                            : m.displayName && m.email
                              ? m.email
                              : roles[m.role][0]}
                        </small>
                      </span>
                      <Role role={m.role} />
                      <ChevronRight />
                    </button>
                  ))}
                </div>
              ) : (
                <Notice
                  title="Žádný člen neodpovídá výběru."
                  action={
                    <Button
                      variant="secondary"
                      onClick={() => {
                        search("");
                        change(filters);
                      }}
                    >
                      Zobrazit vše
                    </Button>
                  }
                />
              )}
            </>
          ) : (
            <InviteList {...{ invites, open, now }} labels={options.labels} />
          )}
        </Panel>
        {wide && listing && current && profile(current)}
      </div>
      {dialog === "member" && (
        <Dialog open title="Detail člena" onClose={close}>
          {profile(target)}
        </Dialog>
      )}
      {dialog === "info" && (
        <Dialog
          open
          title="Přehled rolí"
          onClose={back}
          footer={<Button onClick={back}>Hotovo</Button>}
        >
          <RoleOptions values={Object.keys(roles)} />
        </Dialog>
      )}
      {dialog === "filter" && (
        <FilterDialog
          initial={filter}
          close={close}
          apply={(v) => {
            change(v);
            close();
          }}
        />
      )}
      {["role", "pass", "remove"].includes(dialog) && (
        <AccessDialog
          app={app}
          person={target}
          kind={dialog}
          close={back}
          refresh={
            app.refetchAll &&
            (() => {
              close();
              app.refetchAll();
            })
          }
          complete={(msg) => {
            close();
            notify(msg, "success");
          }}
        />
      )}
      {allowed && ["invite", "new"].includes(dialog) && (
        <InviteDialog
          {...{ app, invites, now, close, copy }}
          kind={dialog}
          entry={modal.entry}
          labels={options.labels}
          saveLabels={(labels) => store({ ...options, labels })}
        />
      )}
    </div>
  );
}
export default function TeamSettings({ app }) {
  return (
    <DesignRoot settings={app.uiSettings} className="tm-root">
      <FeedbackProvider>
        <Content
          key={JSON.stringify([
            app.userId,
            app.activeWorkspaceId,
            app.workspaceRole,
          ])}
          app={app}
        />
      </FeedbackProvider>
    </DesignRoot>
  );
}
