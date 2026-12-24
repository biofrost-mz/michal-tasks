// Rychlý pohled na úkol: panel vedle seznamu na počítači, okno na telefonu.
import { useState } from "react";
import { ChevronRight, Hourglass, Maximize2, NotebookPen, Paperclip } from "lucide-react";
import { Dialog } from "../../design/Controls.jsx";
import { StatusSwitch, TaskTiles } from "../../components/tasks/TaskOverview.jsx";
import { getRelatedNotes } from "../../services/noteRelationsService.js";
import { cardContext, stepsDone } from "./board.js";
import { ProjectName } from "./parts.jsx";
import { StepList, TaskPick } from "./TaskPick.jsx";

const Link = ({ icon: _Icon, children, count, onClick }) => (
  <button type="button" onClick={onClick}><_Icon aria-hidden="true" /><span>{children}</span>{count > 0 && <b>{count}</b>}<ChevronRight aria-hidden="true" className="mu-chev" /></button>
);

function QuickBody({ task: t, ctx, full, panel }) {
  const [pick, setPick] = useState(null);
  const { app } = ctx;
  const about = cardContext({ ...t, status: "todo", subtasks: [] });
  const notes = getRelatedNotes(app.notes, { taskId: t.id, workspaceId: app.activeWorkspaceId }).length;
  const files = (app.attachments || []).filter((a) => a.taskId === t.id).length;
  return (
    <div className="mu-quick">
      <ProjectName project={ctx.projects[t.projectId]} />
      <h2>{t.title}</h2>
      <StatusSwitch status={t.status} disabled={!ctx.can} onChange={(status, e) => ctx.setStatus(t, status, e)} />
      <TaskTiles task={t} entry={ctx.planner.plan.dates[t.id]} today={ctx.today} disabled={!ctx.can} onPick={setPick} />
      {t.waitingFor && t.status === "waiting" && <button type="button" className="mu-text mu-waiting" onClick={() => full("task")}><Hourglass aria-hidden="true" /><span>{t.waitingFor}</span></button>}
      {about && <button type="button" className="mu-text" onClick={() => full("task")}><span>{about.text}</span></button>}
      {t.subtasks.length > 0 && <section><h3>Podúkoly<small>{stepsDone(t)} z {t.subtasks.length}</small></h3><StepList task={t} app={app} /></section>}
      <div className="mu-links">
        <Link icon={NotebookPen} count={notes} onClick={() => full("notes")}>Poznámky</Link>
        <Link icon={Paperclip} count={files} onClick={() => full("notes")}>Přílohy</Link>
      </div>
      {panel && <button type="button" className="mu-full" onClick={() => full("task")}><Maximize2 aria-hidden="true" />Otevřít celý detail</button>}
      {pick && <TaskPick kind={pick} tasks={[t]} app={app} planner={ctx.planner} today={ctx.today} apply={(patch) => app.updateTask(t.id, patch, { silent: true })} onClose={() => setPick(null)} />}
    </div>
  );
}
export function QuickPanel({ task, ctx }) {
  return (
    <aside className="mu-panel" aria-label="Detail úkolu">
      {task ? <QuickBody key={task.id} task={task} ctx={ctx} panel full={(tab) => ctx.app.setTaskDetail(task.id, tab)} /> : <p className="mu-nothing">Vyber úkol ze seznamu</p>}
    </aside>
  );
}
export function QuickWindow({ task, ctx, onClose }) {
  const full = (tab) => { onClose(); ctx.app.setTaskDetail(task.id, tab); };
  return (
    <Dialog open title="Úkol" onClose={onClose} action={<button type="button" className="mu-act mu-open-full" onClick={() => full("task")}><Maximize2 aria-hidden="true" />Celý detail</button>}>
      <QuickBody key={task.id} task={task} ctx={ctx} full={full} />
    </Dialog>
  );
}
