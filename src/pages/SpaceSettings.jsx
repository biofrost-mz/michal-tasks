import { EntrySettings } from "../components/quickadd/EntrySettings.jsx";
import { useState } from "react";
import {
  Pencil,
  Plus,
  ListChecks,
  CalendarDays,
  Sparkles,
  SlidersHorizontal,
  Lock,
  LogOut,
  ChevronRight,
  ClipboardList,
  Copy,
  Trash2,
} from "lucide-react";
import { DesignRoot } from "../design/DesignRoot.jsx";
import { FeedbackProvider, Notice } from "../design/Feedback.jsx";
import { Dialog } from "../design/Controls.jsx";
import { Button, Panel } from "../components/ui/index.js";
import { useToast } from "../components/Toast.jsx";
import {
  useSpaceSettings,
  deadlines,
} from "../context/workspacePreferences.js";
import { workSummary } from "../context/workCalendar.js";
import { initials } from "../context/profilePreferences.js";
import {
  canEditWorkspace,
  canLeaveWorkspace,
} from "../services/permissionService.js";
import { Art, Mark } from "./WorkspaceArt.jsx";
import SpaceEditor, { priorities, titles } from "./SpaceEditor.jsx";
import { ExportPanel, Integrations, Row } from "./SpaceTools.jsx";
import "./settingsLayout.css";
import "./space.css";

const roles = {
  owner: "Vlastník",
  admin: "Správce",
  member: "Člen",
  viewer: "Pozorovatel",
};
function Content({ app, endpoint, leave, membersPage }) {
  const {
    activeWorkspaceId: id,
    userId,
    workspaceRole: role,
    workspaceMembers: members,
    canEditContent,
  } = app;
  const space = app.workspaces.find((w) => w.id === id);
  const { value: s, save, unreadable } = useSpaceSettings(userId, id, true);
  const [modal, open] = useState(null);
  const [busy, wait] = useState(false);
  const notify = useToast();
  if (!space)
    return (
      <Notice type="error" title="Pracovní prostor se nepodařilo načíst." />
    );
  const owner = canEditWorkspace(role),
    canLeave = canLeaveWorkspace(role);
  const context = {
    projects: app.projects.filter((p) => p.status === "active"),
    members,
    userId,
  };
  const show = (kind, entry) => open({ kind, entry, base: modal?.base ?? s });
  const close = () => open(null);
  const { identity: i, calendar: c, task: t, features: f } = s;
  const enabled = Object.values(f).filter(Boolean).length;
  const count = members.length;
  const controls = canEditContent && f.integration;
  const templates = canEditContent && f.templates;
  return (
    <>
      <div className="sp-layout">
        <div className="sp-between ws-head">
          <h2>Prostor</h2>
          <small className="sp-role">{roles[role]}</small>
        </div>
        <div className="sp-hero">
          <Art index={i.theme} color={i.hex} pattern={i.pattern} />
          <span className="sp-logo">
            <Mark image={i.image} id={i.mark} />
          </span>
          <div>
            <h3>{space.name}</h3>
            {i.description && <p>{i.description}</p>}
            <button
              type="button"
              className="sp-people"
              onClick={() => (app.demo ? show("members") : membersPage())}
            >
              <span>
                {members.slice(0, 4).map((m, index) => (
                  <i
                    key={m.userId}
                    style={{
                      background: ["#abebdb", "#ffd2b8", "#bbd6ff", "#e4cbff"][
                        index
                      ],
                    }}
                  >
                    {initials(m.displayName || m.email || "?")}
                  </i>
                ))}
              </span>
              {count}{" "}
              {count === 1
                ? "člen"
                : count > 1 && count < 5
                  ? "členové"
                  : "členů"}
              <ChevronRight />
            </button>
          </div>
          {owner && (
            <button
              type="button"
              className="sp-edit"
              onClick={() => show("identity")}
            >
              <Pencil />
              Upravit
            </button>
          )}
        </div>
        {unreadable && (
          <Notice
            type="error"
            title="Předvolby nelze načíst. Původní data zůstanou beze změny."
          />
        )}
        {canEditContent && (
          <Panel>
            <div className="sp-between">
              <h3>Předvolby prostoru</h3>
              <Button variant="ghost" size="sm" onClick={() => show("create")}>
                <Plus />
                Nový úkol
              </Button>
            </div>
            <div className="sp-preferences">
              <Row
                icon={ListChecks}
                label={titles.task}
                hint={
                  (t.priority
                    ? priorities[t.priority] + " priorita"
                    : priorities[""]) +
                  " · " +
                  deadlines[t.days]
                }
                onClick={() => show("task")}
              />
              <Row
                icon={CalendarDays}
                color="warning"
                label={titles.calendar}
                hint={workSummary(c) + " · " + c.start + "–" + c.end}
                onClick={() => show("calendar")}
              />
              <Row
                icon={Sparkles}
                color="ai"
                label={titles.ai}
                hint={
                  f.ai
                    ? (s.ai.length === "short" ? "Stručný" : "Podrobný") +
                      " návrh · " +
                      (s.ai.tone === "formal" ? "Vykání" : "Tykání")
                    : "Vypnuto ve funkcích prostoru"
                }
                onClick={() => show(f.ai ? "ai" : "features")}
              />
              <Row
                icon={SlidersHorizontal}
                color="info"
                label={titles.features}
                hint={"Zapnuto " + enabled + " ze 4"}
                onClick={() => show("features")}
              >
                <span className="sp-bars">
                  {Object.entries(f).map(([k, v]) => (
                    <i key={k} data-active={v} />
                  ))}
                </span>
              </Row>
            </div>
          </Panel>
        )}
        {canEditContent && <EntrySettings key={id} app={app} space={s} projects={context.projects} save={save}/>}
        {templates && (
          <Panel>
            <div className="sp-between">
              <h3>Šablony úkolů</h3>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => show("template")}
              >
                <Plus />
                Nová šablona
              </Button>
            </div>
            {s.templates.length ? (
              <div className="sp-templates">
                {s.templates.map((entry, index) => (
                  <Row
                    key={entry.id}
                    color={["warning", "info", "ai"][index % 3]}
                    icon={ClipboardList}
                    label={entry.title}
                    hint={"Kroky · " + entry.steps.length}
                    onClick={() => show("use", entry)}
                  />
                ))}
              </div>
            ) : (
              <small>
                Ulož si opakovaný postup a příště vytvoř úkol rovnou s podúkoly.
              </small>
            )}
          </Panel>
        )}
        <div className="sp-columns">
          {controls && (
            <div className="sp-stack">
              <Integrations app={app} endpoint={endpoint} />
            </div>
          )}
          <div className="sp-stack">
            <ExportPanel app={app} space={space} />
            <Panel className="sp-leave">
              <Row
                label="Opustit prostor"
                hint={
                  canLeave
                    ? "Ukončit svoje členství"
                    : "Nejdřív předej vlastnictví"
                }
                icon={canLeave ? LogOut : Lock}
                color={canLeave ? "danger" : "warning"}
                onClick={() => show("leave")}
              />
            </Panel>
          </div>
        </div>
        <small>
          {app.demo
            ? "Testovací prostor · úkoly a tokeny jsou pouze ukázkové."
            : "Předvolby, šablony a vzhled prostoru jsou tvoje a platí jen v tomto prohlížeči."}
        </small>
      </div>
      {modal && titles[modal.kind] && (
        <SpaceEditor
          dialog={modal}
          {...{ space, context, app, save, close, notify }}
        />
      )}
      {modal?.kind === "members" && (
        <Dialog open title="Členové" onClose={close}>
          {members.map((m) => (
            <p key={m.userId}>{m.displayName}</p>
          ))}
        </Dialog>
      )}
      {modal?.kind === "use" && (
        <Dialog
          open
          title={modal.entry.title}
          onClose={close}
          footer={
            <>
              <Button variant="secondary" onClick={close}>
                Zrušit
              </Button>
              <Button onClick={() => show("create", modal.entry)}>
                Použít šablonu
              </Button>
            </>
          }
        >
          <div className="sp-stack">
            <small>
              {deadlines[modal.entry.days]} · {priorities[modal.entry.priority]}
            </small>
            {modal.entry.steps.map((v, index) => (
              <span key={index}>
                {index + 1}. {v}
              </span>
            ))}
            <div className="sp-switches">
              <Row
                label="Upravit"
                icon={Pencil}
                onClick={() => show("template", modal.entry)}
              />
              <Row
                label="Duplikovat"
                icon={Copy}
                onClick={() =>
                  open({
                    kind: "template",
                    base: s,
                    seed: {
                      ...modal.entry,
                      title: ("Kopie – " + modal.entry.title).slice(0, 120),
                    },
                  })
                }
              />
              <Row
                label="Smazat"
                color="danger"
                icon={Trash2}
                onClick={() => show("remove", modal.entry)}
              />
            </div>
          </div>
        </Dialog>
      )}
      {modal?.kind === "leave" && (
        <Dialog
          open
          onClose={() => {
            if (!busy) close();
          }}
          title="Opustit prostor"
          footer={
            <>
              <Button disabled={busy} variant="secondary" onClick={close}>
                {canLeave ? "Zrušit" : "Rozumím"}
              </Button>
              {canLeave && (
                <Button
                  variant="danger"
                  loading={busy}
                  onClick={async () => {
                    wait(true);
                    try {
                      await leave();
                    } finally {
                      wait(false);
                      close();
                    }
                  }}
                >
                  Opustit
                </Button>
              )}
            </>
          }
        >
          {canLeave
            ? "Opravdu chceš ukončit členství v prostoru " +
              space.name +
              "? Ztratíš přístup k jeho obsahu."
            : "Jako vlastník nemůžeš tento prostor opustit. Nejprve je potřeba předat vlastnictví."}
        </Dialog>
      )}
    </>
  );
}
export default function SpaceSettings(props) {
  return (
    <DesignRoot settings={props.app.uiSettings} className="sp-root">
      <FeedbackProvider>
        <Content {...props} />
      </FeedbackProvider>
    </DesignRoot>
  );
}
