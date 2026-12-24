// Okna pro změnu jedné vlastnosti: u jednoho úkolu i u celého výběru.
import { useState } from "react";
import { Plus, User, UserX } from "lucide-react";
import { Dialog } from "../../design/Controls.jsx";
import { ChoiceList, ChoiceTiles } from "../../design/Choices.jsx";
import { DueChoice, ProjectChoice, estimateOptions, priorityOptions, statusOptions } from "../../components/pickers/pickers.jsx";
import { EstimateDialog } from "../../components/tasks/TaskDetailControls.jsx";
import TagsPickerSheet from "../../components/task-drawer/TagsPickerSheet.jsx";
import { STATUS_SHORT } from "../../constants.js";
import { uuid4 } from "../../utils.js";
import { PlanPicker } from "./PlanPicker.jsx";

const titles = { date: "Termín", status: "Stav", priority: "Priorita", project: "Projekt", person: "Řešitel", estimate: "Odhad", tags: "Štítky", steps: "Podúkoly" };
const palette = ["#e11d48", "#db2777", "#c084fc", "#6366f1", "#3b82f6", "#06b6d4", "#14b8a6", "#10b981", "#f59e0b", "#f97316"];

function TagsBody({ task, app, onClose }) {
  const edit = (fn) => app.updateTask(task.id, fn);
  const toggle = (id) => edit((t) => ({ tagIds: t.tagIds.includes(id) ? t.tagIds.filter((x) => x !== id) : [...t.tagIds, id] }));
  return (
    <TagsPickerSheet task={task} tags={app.tags} canEditContent={app.canEditContent} onToggleTag={toggle} onDone={onClose}
      onCreateTag={(name, chosen) => {
        const text = name.trim();
        if (!text || !app.canEditContent) return;
        const same = app.tags.find((t) => t.name.trim().toLowerCase() === text.toLowerCase());
        if (same) { if (!task.tagIds.includes(same.id)) toggle(same.id); return; }
        const made = app.addTag({ name: text, color: chosen || palette[Math.floor(Math.random() * palette.length)] });
        if (made?.id) edit((t) => ({ tagIds: [...(t.tagIds || []), made.id] }));
      }} />
  );
}
function StepsBody({ task, app }) {
  const [text, setText] = useState("");
  const edit = (fn) => app.updateTask(task.id, fn);
  return (
    <>
      {app.canEditContent && (
        <form className="tc-steps-add" onSubmit={(e) => { e.preventDefault(); const value = text.trim(); if (!value) return; edit((t) => ({ subtasks: [...(t.subtasks || []), { id: uuid4(), text: value, done: false }] })); setText(""); }}>
          <input className="tc-fm-input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Nový podúkol…" aria-label="Nový podúkol" />
          <button type="submit" className="tc-steps-add-btn" aria-label="Přidat podúkol" disabled={!text.trim()}><Plus size={18} /></button>
        </form>
      )}
      <StepList task={task} app={app} />
    </>
  );
}
export function StepList({ task, app }) {
  return (
    <div className="tc-steps-list">
      {task.subtasks.map((s) => (
        <label key={s.id} className="tc-step-row" data-done={s.done || undefined}>
          <input type="checkbox" checked={!!s.done} disabled={!app.canEditContent}
            onChange={() => app.updateTask(task.id, (t) => ({ subtasks: t.subtasks.map((x) => (x.id === s.id ? { ...x, done: !x.done, pinnedNext: x.done ? x.pinnedNext : false } : x)) }))} />
          <span>{s.text}</span>
        </label>
      ))}
    </div>
  );
}

/** apply(patch, title) uloží změnu; vrátí-li false, okno zůstane otevřené s chybou. */
export function TaskPick({ kind, tasks, app, planner, today, apply, onClose, onDone = onClose }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [custom, setCustom] = useState(false);
  const one = tasks.length === 1 ? tasks[0] : null;
  if (!tasks.length || (kind !== "plan" && !titles[kind])) return null;
  if (kind === "plan") return <PlanPicker {...{ tasks, planner, today, onClose, onDone }} />;
  if (custom && one) return <EstimateDialog task={one} onClose={onDone} onSave={async (patch) => (await app.updateTask(one.id, patch))?.ok} />;
  const choose = async (patch, title) => {
    // Jeden úkol se změní hned a případnou chybu ohlásí samo ukládání.
    if (one) { onDone(); apply(patch, title); return; }
    setBusy(true); setError("");
    const failed = await apply(patch, title);
    setBusy(false);
    if (failed) setError("Nepodařilo se uložit " + failed + " změn."); else onDone();
  };
  const common = { disabled: busy || !app.canEditContent };
  const body = {
    date: () => <DueChoice {...common} value={one?.dueDate || ""} onChange={(d) => choose({ dueDate: d || null })} />,
    status: () => <ChoiceTiles label="Stav" {...common} value={one?.status} options={statusOptions.map((o) => ({ ...o, label: STATUS_SHORT[o.value] }))} onChange={(status) => choose({ status }, STATUS_SHORT[status])} />,
    priority: () => <ChoiceTiles label="Priorita" {...common} value={one ? one.priority || "" : undefined} options={priorityOptions} onChange={(v) => choose({ priority: v || null })} />,
    project: () => <ProjectChoice {...common} projects={app.projects.filter((p) => p.status === "active" || p.id === one?.projectId)} value={one ? one.projectId || "" : undefined} onChange={(v) => choose({ projectId: v || null })} />,
    person: () => <ChoiceList label="Řešitel" {...common} value={one ? one.assigneeUserId || "" : undefined} onChange={(v) => choose({ assigneeUserId: v || null })}
      options={[{ value: "", label: "Nepřiřazeno", icon: <UserX /> }, ...app.workspaceMembers.map((m) => ({ value: m.userId, label: m.displayName || m.email || "Člen prostoru", icon: <User /> }))]} />,
    estimate: () => <ChoiceTiles label="Odhad" {...common} value={one ? one.estimateMinutes || null : undefined} onChange={(v) => (v === "custom" ? setCustom(true) : choose({ estimateMinutes: v }))}
      options={[...estimateOptions, ...(one ? [{ value: "custom", label: "Vlastní", icon: <Plus /> }] : [])]} />,
    tags: () => one && <TagsBody task={one} app={app} onClose={onClose} />,
    steps: () => one && <StepsBody task={one} app={app} />,
  }[kind];
  return (
    <Dialog open title={titles[kind]} subtitle={one?.title} onClose={() => !busy && onClose()}>
      {body()}
      {error && <p role="alert">{error}</p>}
    </Dialog>
  );
}
