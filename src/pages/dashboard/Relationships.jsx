import { useState } from "react";
import { ChevronRight, Hourglass, Activity } from "lucide-react";
import { ProjectGlyph } from "../../components/pickers/pickers.jsx";
import { useContacts } from "../tags/useContacts.js";
import { DirectoryBrowser } from "../tags/Directory.jsx";
import { ContactMark } from "../tags/ContactMark.jsx";
import { projectRisks, waitingGroups } from "../tags/relationships.js";

export function Relationships({ app, history, today }) {
  const [id, open] = useState(null);
  const local = t => !t.workspaceId || t.workspaceId === app.activeWorkspaceId;
  const tasks = app.tasks.filter(local);
  const waiting = tasks.filter(t => t.status === "waiting");
  const directory = useContacts(app.activeWorkspaceId, !!waiting.length && !app.demo);
  const groups = waitingGroups(waiting, directory?.entries || []);
  const risks = projectRisks(app.projects.filter(local),tasks,history.events,today);
  if (!waiting.length && !risks.length) return null;
  return <div className="ah-relations">
    {!!groups.length && <details>
      <summary><Hourglass/> Na koho čekám · {waiting.length}</summary>
      {directory?.error && <small>Adresář je nedostupný. Zobrazuji údaje z úkolů.</small>}
      {groups.map(group=><div className="ah-party" key={group.id}>
        {group.contacts.length ? group.contacts.map(e =>
          <button key={e.id} onClick={()=>open(e.id)}><ContactMark entry={e}/>{e.name}</button>
        ) : <b>{group.label}</b>}
        {group.tasks.map(t=><button className="ah-related" key={t.id} onClick={()=>app.setTaskDetail(t.id)}>
          <span>{t.title}<small>{[app.projects.find(p=>p.id===t.projectId)?.name,
            t.waitingFor !== group.label && t.waitingFor].filter(Boolean).join(" · ")}</small></span><ChevronRight/>
        </button>)}
      </div>)}
    </details>}
    {!!risks.length && <details>
      <summary><Activity/> Zdraví projektů · {risks.length}</summary>
      {risks.map(({project,reasons})=><button className="ah-related" key={project.id} onClick={()=>app.openProject(project.id)}>
        <ProjectGlyph project={project}/><span>{project.name}<small>{reasons.join(" · ")}</small></span><ChevronRight/>
      </button>)}
    </details>}
    {id && <DirectoryBrowser app={app} initialId={id} close={()=>open(null)}/>}
  </div>;
}
