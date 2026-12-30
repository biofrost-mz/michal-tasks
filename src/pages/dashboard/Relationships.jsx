import { checkOn } from "../../communication/review.js";
import { shortDate } from "../projects/projectBrief.js";
import { GroupMessage } from "../../insights/GroupMessage.jsx";
import { useState } from "react";
import { ChevronRight, Hourglass, Activity } from "lucide-react";
import { ProjectGlyph } from "../../components/pickers/pickers.jsx";
import { useContacts } from "../tags/useContacts.js";
import { DirectoryBrowser } from "../tags/Directory.jsx";
import { ContactMark } from "../tags/ContactMark.jsx";
import { waitingGroups } from "../tags/relationships.js";

export function Relationships({
  app,
  risks,
  settings,
  graph,
  visible,
  dismiss,
}) {
  const [id, open] = useState(null);
  const local = (t) =>
    !t.workspaceId || t.workspaceId === app.activeWorkspaceId;
  const tasks = app.tasks.filter(local);
  const waiting = tasks.filter((t) => t.status === "waiting" && visible(t.id));
  const directory = useContacts(
    app.activeWorkspaceId,
    !!waiting.length && !app.demo,
  );
  const groups = waitingGroups(waiting, directory?.entries || []);

  const blocked = tasks.filter((t) => graph.blocked.has(t.id) && visible(t.id));
  const ready = tasks.filter((t) => graph.ready.has(t.id) && visible(t.id));
  return (
    <div className="ah-relations">
      {[
        [blocked, "Blokováno"],
        [ready, "Připraveno k řešení"],
      ].map(
        ([rows, label]) =>
          !!rows.length && (
            <details key={label} open>
              <summary>
                <Activity />
                {label} · {rows.length}
              </summary>
              {rows.map((t) => (
                <div className="ah-today-row" key={t.id}>
                  <button
                    className="ah-related"
                    onClick={() => app.setTaskDetail(t.id)}
                  >
                    <span>
                      {t.title}
                      <small>
                        {graph.blocked.has(t.id)
                          ? "Nejdřív dokončit · " +
                            graph.before
                              .get(t.id)
                              .filter((p) => p.status !== "done")
                              .map((p) => p.title)
                              .join(", ")
                          : "Předchozí úkoly jsou hotové"}
                      </small>
                    </span>
                    <ChevronRight />
                  </button>
                  <button
                    aria-label={"Skrýt do zítřka · " + t.title}
                    onClick={() => dismiss(t.id)}
                  >
                    ×
                  </button>
                </div>
              ))}
            </details>
          ),
      )}
      {!!groups.length && (
        <details>
          <summary>
            <Hourglass /> Na koho čekám · {waiting.length}
          </summary>
          {directory?.error && (
            <small>Adresář je nedostupný. Zobrazuji údaje z úkolů.</small>
          )}
          {groups.map((group) => (
            <div className="ah-party" key={group.id}>
              {group.contacts.length ? (
                group.contacts.map((e) => (
                  <button key={e.id} onClick={() => open(e.id)}>
                    <ContactMark entry={e} />
                    {e.name}
                  </button>
                ))
              ) : (
                <b>{group.label}</b>
              )}
              {group.tasks.map((t) => (
                <div key={t.id} className="ah-today-row">
                  <button
                    className="ah-related"
                    onClick={() => app.setTaskDetail(t.id)}
                  >
                    <span>
                      {t.title}
                      <small>
                        {[
                          app.projects.find((p) => p.id === t.projectId)?.name,
                          checkOn(t) && "Ověřit " + shortDate(checkOn(t)),
                          t.waitingFor !== group.label && t.waitingFor,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    </span>
                    <ChevronRight />
                  </button>
                  <button
                    aria-label={"Odložit čekání do zítřka · " + t.title}
                    onClick={() => dismiss(t.id)}
                  >
                    ×
                  </button>
                </div>
              ))}
              <GroupMessage group={group} app={app} settings={settings} />
            </div>
          ))}
        </details>
      )}
      {!!risks.length && (
        <details>
          <summary>
            <Activity /> Zdraví projektů · {risks.length}
          </summary>
          {risks.map(({ project, reasons }) => (
            <div className="ah-today-row" key={project.id}>
              <button
                className="ah-related"
                onClick={() => app.openProject(project.id)}
              >
                <ProjectGlyph project={project} />
                <span>
                  {project.name}
                  <small>{reasons.join(" · ")}</small>
                </span>
                <ChevronRight />
              </button>
              <button
                aria-label={"Odložit projekt do zítřka · " + project.name}
                onClick={() => dismiss("project/" + project.id)}
              >
                ×
              </button>
            </div>
          ))}
        </details>
      )}
      {id && (
        <DirectoryBrowser app={app} initialId={id} close={() => open(null)} />
      )}
    </div>
  );
}
