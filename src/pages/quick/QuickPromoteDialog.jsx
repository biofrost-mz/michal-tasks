import { useState } from "react";
import { ArrowUpRight, Tag, UserRound } from "lucide-react";
import { Dialog, Field, Select } from "../../design/Controls.jsx";
import { priorityOptions, projectOptions, statusOptions } from "../../components/pickers/pickers.jsx";
import Button from "../../components/ui/Button.jsx";

const named = (options) => options.map((o) => ({ ...o, value: o.value || "none" }));

export default function QuickPromoteDialog({ todo, projects, members, busy, onClose, onPromote }) {
  const [title, setTitle] = useState(todo.text);
  const [description, setDescription] = useState(todo.description || "");
  const [projectId, setProjectId] = useState("none");
  const [priority, setPriority] = useState(todo.priority || "none");
  const [dueDate, setDueDate] = useState(todo.dueDate || "");
  const [estimate, setEstimate] = useState("");
  const [assignee, setAssignee] = useState("none");
  const [status, setStatus] = useState("todo");
  const validEstimate = !estimate || (Number.isInteger(Number(estimate)) && Number(estimate) >= 1 && Number(estimate) <= 1440);
  const submit = () => {
    if (!title.trim() || !validEstimate || busy) return;
    onPromote({ ...todo, text: title.trim(), description: description.trim(), priority: priority === "none" ? null : priority, dueDate: dueDate || null }, {
      projectId: projectId === "none" ? null : projectId,
      estimateMinutes: estimate ? Number(estimate) : null,
      assigneeUserId: assignee === "none" ? null : assignee,
      status,
    });
  };
  return <Dialog open title="Převést na úkol" className="qq-promote-dialog" onClose={() => !busy && onClose()} footer={<><Button variant="secondary" disabled={busy} onClick={onClose}>Zrušit</Button><Button disabled={!title.trim() || !validEstimate || busy} onClick={submit}><ArrowUpRight size={16}/>{busy ? "Převádím…" : "Vytvořit úkol"}</Button></>}>
    <div className="qq-panel">
      <div className="qq-edit-composer"><Field label="Název úkolu"><input className="detail-input" value={title} onChange={e=>setTitle(e.target.value)} disabled={busy}/></Field><Field label="Popis"><textarea className="detail-input" rows={2} placeholder="Přidat kontext…" value={description} onChange={e=>setDescription(e.target.value)} disabled={busy}/></Field></div>
      <Field label="Projekt"><Select aria-label="Projekt" value={projectId} onChange={setProjectId} disabled={busy} options={named(projectOptions(projects))}/></Field>
      <div className="qq-form-pair">
        <Field label="Priorita"><Select aria-label="Priorita" value={priority} onChange={setPriority} disabled={busy} options={named(priorityOptions)}/></Field>
        <Field label="Stav"><Select aria-label="Stav" value={status} onChange={setStatus} disabled={busy} options={statusOptions.filter((o) => ["todo", "doing"].includes(o.value))}/></Field>
        <Field label="Termín"><input type="date" className="detail-input" value={dueDate} onChange={e=>setDueDate(e.target.value)} disabled={busy}/></Field>
        <Field label="Odhad (min)"><input type="number" min="1" max="1440" step="1" className="detail-input" value={estimate} placeholder="Bez odhadu" onChange={e=>setEstimate(e.target.value)} disabled={busy}/></Field>
      </div>
      {members.length > 0 && <Field label="Řešitel"><Select aria-label="Řešitel" value={assignee} onChange={setAssignee} disabled={busy} options={[{value:"none",label:"Bez řešitele",icon:<UserRound/>},...members.filter(m=>m.role!=="viewer" && m.userId).map(m=>({value:m.userId,label:m.displayName || m.email || "Člen prostoru",icon:<UserRound/>}))]}/></Field>}
      {todo.tags?.length>0 && <div className="qq-promote-tags"><Tag size={15}/><span>{todo.tags.join(", ")}</span></div>}
      <p className="qq-qp-hint">Po vytvoření úkolu se původní položka přesune do archivu.</p>
    </div>
  </Dialog>;
}
