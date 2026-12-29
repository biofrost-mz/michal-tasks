// Úkol jako řádek a jako karta. Ukazuje jen to, co úkol opravdu má.
import { Clock, CornerDownRight, Hourglass, ListChecks, Star } from "lucide-react";
import SwipeTaskCard from "../../components/SwipeTaskCard.jsx";
import { fmt } from "../plan/model.js";
import { formatEstimate } from "../../utils/taskDetailFields.js";
import { nextStep } from "./collection.js";
import { cardContext, stepsDone } from "./board.js";
import { FirstTag, HighFlag, ProjectName, StateChip, Tick, When } from "./parts.jsx";

const Steps = ({ task: t }) => <span><ListChecks aria-hidden="true" />{stepsDone(t)}/{t.subtasks.length}</span>;
const contextIcon = { wait: Hourglass, step: CornerDownRight };

function Frame({ task: t, ctx, children }) {
  const show = () => (ctx.selection ? ctx.toggle(t.id) : ctx.open(t.id));
  return (
    <div className="mu-item" data-task={t.id} data-focused={ctx.focused === t.id || undefined}>
      {ctx.phone && ctx.can && !ctx.selection ? (
        <SwipeTaskCard task={t} onPlan={() => ctx.ask("plan", t.id)} onMenu={() => ctx.ask("more", t.id)}
          onStatusChange={(id, status, options) => ctx.app.updateTask(id, { status }, options)}
          onClick={(e) => { if (!e?.target.closest("button,input,label")) show(); }}>
          {children}
        </SwipeTaskCard>
      ) : children}
    </div>
  );
}
const bodyProps = (t, ctx) => ({
  "data-status": t.status,
  "data-selected": ctx.selection?.includes(t.id) || (ctx.selected === t.id) || undefined,
  onContextMenu: (e) => { if (!ctx.can || ctx.phone) return; e.preventDefault(); ctx.ask("more", t.id); },
  // Na telefonu klepnutí řeší obal přejetí, který pozná klepnutí od tažení.
  onClick: ctx.phone && ctx.can && !ctx.selection ? undefined : (e) => {
    if (e.target.closest("button,input,label")) return;
    if (ctx.selection) ctx.toggle(t.id); else ctx.open(t.id);
  },
});

export function TaskRow({ task: t, ctx }) {
  const at = ctx.at(t), step = t.status !== "done" && nextStep(t), done = stepsDone(t);
  return (
    <Frame task={t} ctx={ctx}>
      <article className="mu-row" {...bodyProps(t, ctx)}>
        <Tick task={t} ctx={ctx} />
        <button type="button" className="mu-main" onClick={() => (ctx.selection ? ctx.toggle(t.id) : ctx.open(t.id))}>
          <span className="mu-title">{t.starred && <Star className="mu-star" aria-label="Top" />}<span>{t.title}</span>{t.priority === "high" && t.status !== "done" && <HighFlag />}</span>
          <span className="mu-sub">
            {ctx.by !== "project" && <ProjectName project={ctx.projects[t.projectId]} />}
            {t.tagIds?.some(id => ctx.tagMarks?.[id]?.icon) && <span className="mu-tag">
              <FirstTag task={t} ctx={ctx} /><span className="mu-tag-text">{t.tagIds.map(id => ctx.lookup.tag[id]).find(Boolean)}</span>
            </span>}
            {ctx.phone && t.estimateMinutes > 0 && <span>{formatEstimate(t.estimateMinutes)}</span>}
            {ctx.phone && done > 0 && <Steps task={t} />}
            {!ctx.phone && step && <span className="mu-step"><CornerDownRight aria-hidden="true" /><span>{step.text}</span></span>}
            {at.overdue && at.kind !== "late" && <span className="mu-late">termín {fmt(t.dueDate)}</span>}
          </span>
        </button>
        {!ctx.phone && <span className="mu-col">{done > 0 && <Steps task={t} />}</span>}
        {!ctx.phone && <span className="mu-col">{t.estimateMinutes > 0 && formatEstimate(t.estimateMinutes)}</span>}
        <When task={t} ctx={ctx} />
      </article>
    </Frame>
  );
}

const initials = (name) => name.split(/\s+/).slice(0, 2).map((s) => s[0]).join("").toUpperCase();

export function CardBody({ task: t, ctx, className = "", ...props }) {
  const about = cardContext(t), finished = t.status === "done", done = stepsDone(t), at = ctx.at(t);
  const tags = t.tagIds.map((id) => ctx.lookup.tag[id]).filter(Boolean), person = ctx.lookup.person[t.assigneeUserId];
  const _Icon = about && contextIcon[about.kind];
  return (
    <article className={"mu-card " + className} {...bodyProps(t, ctx)} {...props}>
      <div className="mu-card-top">
        <Tick task={t} ctx={ctx} />
        <button type="button" className="mu-card-main" onClick={() => (ctx.selection ? ctx.toggle(t.id) : ctx.open(t.id))}>
          <b>{t.starred && <Star className="mu-star" aria-label="Top" />}{t.title}</b>
          {ctx.by !== "project" && <ProjectName project={ctx.projects[t.projectId]} />}
          {about && <span className="mu-about" data-kind={about.kind}>{_Icon && <_Icon aria-hidden="true" />}<span>{about.text}</span></span>}
        </button>
      </div>
      <div className="mu-card-foot">
        {ctx.by !== "state" && <StateChip task={t} ctx={ctx} />}
        <div className="mu-meta">
          {t.priority === "high" && !finished && <HighFlag />}
          {at.overdue && at.kind !== "late" && <span className="mu-late">termín {fmt(t.dueDate)}</span>}
          {t.estimateMinutes > 0 && <span><Clock aria-hidden="true" />{formatEstimate(t.estimateMinutes)}</span>}
          {t.subtasks.length > 0 && <Steps task={t} />}
          {tags.length > 0 && <span className="mu-tag"><FirstTag task={t} ctx={ctx} /><span className="mu-tag-text">{tags[0]}</span>{tags.length > 1 && <span>+{tags.length - 1}</span>}</span>}
          {person && ctx.team && <span className="mu-who" title={"Řešitel · " + person}>{initials(person)}</span>}
        </div>
        <When task={t} ctx={ctx} card />
      </div>
      {done > 0 && !finished && <i className="mu-progress" style={{ width: (done / t.subtasks.length) * 100 + "%" }} />}
    </article>
  );
}
export const TaskCard = ({ task, ctx }) => <Frame task={task} ctx={ctx}><CardBody task={task} ctx={ctx} /></Frame>;
