import {ChoiceFields,useChoices} from "../../insights/ChoiceFields.jsx";
import { useId, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { Dialog, Field } from "../../design/Controls.jsx";
import { DateField } from "../../design/Calendar.jsx";
import { time } from "../plan/model.js";
import Button from "../../components/ui/Button.jsx";
import { TaskFields, TitleField } from "../../components/tasks/TaskFields.jsx";
import { statusOptions } from "../../components/pickers/pickers.jsx";

const fold = (text) => String(text).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const openStatuses = statusOptions.filter((o) => o.value !== "done");

export default function QuickPromoteDialog({ app, todo, projects, tags = [], members = [], userId, busy, freeMinutes, onClose, onPromote }) {
  const model=useChoices(app);
  const [contact,pickContact]=useState(null);
  const formId = useId();
  const [planDate, setPlanDate] = useState("");
  const [title, setTitle] = useState(todo.text);
  const [description, setDescription] = useState(todo.description || "");
  const [value, setValue] = useState(() => {
    const names = new Set((todo.tags || []).map(fold));
    return {
      projectId: null, priority: todo.priority || null, dueDate: todo.dueDate || "", tagIds: tags.filter((t) => names.has(fold(t.name))).map((t) => t.id),
      status: "todo", waitingFor: "", estimateMinutes: null, recurrence: null, remindAt: null, assignee: null,
    };
  });
  const submit = (e) => {
    e.preventDefault();
    if (!title.trim() || busy) return;
    const { priority, dueDate, assignee, ...options } = value;
    onPromote({ ...todo, text: title.trim(), description: description.trim(), priority, dueDate: dueDate || null }, { ...options, ...(contact?{contact}:{}), ...(planDate ? { planDate } : {}), waitingFor: options.waitingFor.trim(), assigneeUserId: assignee });
  };
  const remaining = planDate ? freeMinutes?.(planDate) : null;
  let planHint = "Den práce v Plánu. Termín odevzdání nastavíš zvlášť.";
  if (remaining != null) {
    const after = remaining - (value.estimateMinutes || 0);
    planHint = after < 0
      ? `Po přidání bude den přes kapacitu o ${time(-after)}.`
      : `Po přidání zbývá ${time(after)} volné kapacity.`;
    if (!value.estimateMinutes) planHint += " Úkol bez odhadu kapacitu nemění.";
  }
  return (
    <Dialog open title="Převést na úkol" onClose={() => !busy && onClose()} footer={
      <>
        <Button variant="secondary" disabled={busy} onClick={onClose}>Zrušit</Button>
        <Button type="submit" form={formId} disabled={!title.trim() || busy}><ArrowUpRight size={16} aria-hidden="true" />{busy ? "Převádím…" : "Vytvořit úkol"}</Button>
      </>
    }>
      <form id={formId} className="nt-form" onSubmit={submit}><TitleField value={title} onChange={setTitle} disabled={busy} /></form>
      <fieldset disabled={busy} style={{border:0,padding:0,margin:0,minWidth:0}}>
        <ChoiceFields model={model} form={{...value,title,description}} change={(k,v)=>setValue(prev=>({...prev,[k]:v}))} contact={contact} pickContact={pickContact}/>
      </fieldset>
      <TaskFields value={value} onChange={(key, v) => setValue((old) => ({ ...old, [key]: v }))} disabled={busy} statuses={openStatuses}
        extra={["status", "estimateMinutes", "recurrence", "remindAt", "assignee"]} projects={projects} tags={tags} members={members.filter((m) => m.role !== "viewer" && m.userId)} userId={userId} />
      <Field label="Den práce v Plánu" hint={planHint}>
        <DateField value={planDate} onChange={setPlanDate} label="Den práce v Plánu"
          placeholder="Bez naplánování" clearLabel="Bez naplánování" disabled={busy} />
      </Field>
      <Field label="Popis">
        <textarea className="nt-input" rows={2} placeholder="Podrobnosti k úkolu" value={description} onChange={(e) => setDescription(e.target.value)} disabled={busy} />
      </Field>
      <p className="nt-note">Původní položka se po dokončení převodu přesune do archivu.</p>
    </Dialog>
  );
}
