import { useId, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { Dialog, Field } from "../../design/Controls.jsx";
import Button from "../../components/ui/Button.jsx";
import { TaskFields, TitleField } from "../../components/tasks/TaskFields.jsx";
import { statusOptions } from "../../components/pickers/pickers.jsx";

const fold = (text) => String(text).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const openStatuses = statusOptions.filter((o) => o.value !== "done");

export default function QuickPromoteDialog({ todo, projects, tags = [], members = [], userId, busy, onClose, onPromote }) {
  const formId = useId();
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
    onPromote({ ...todo, text: title.trim(), description: description.trim(), priority, dueDate: dueDate || null }, { ...options, waitingFor: options.waitingFor.trim(), assigneeUserId: assignee });
  };
  return (
    <Dialog open title="Převést na úkol" onClose={() => !busy && onClose()} footer={
      <>
        <Button variant="secondary" disabled={busy} onClick={onClose}>Zrušit</Button>
        <Button type="submit" form={formId} disabled={!title.trim() || busy}><ArrowUpRight size={16} aria-hidden="true" />{busy ? "Převádím…" : "Vytvořit úkol"}</Button>
      </>
    }>
      <form id={formId} className="nt-form" onSubmit={submit}><TitleField value={title} onChange={setTitle} disabled={busy} /></form>
      <TaskFields value={value} onChange={(key, v) => setValue((old) => ({ ...old, [key]: v }))} disabled={busy} statuses={openStatuses}
        extra={["status", "estimateMinutes", "recurrence", "remindAt", "assignee"]} projects={projects} tags={tags} members={members.filter((m) => m.role !== "viewer" && m.userId)} userId={userId} />
      <Field label="Popis">
        <textarea className="nt-input" rows={2} placeholder="Podrobnosti k úkolu" value={description} onChange={(e) => setDescription(e.target.value)} disabled={busy} />
      </Field>
      <p className="nt-note">Původní položka se po vytvoření úkolu přesune do archivu.</p>
    </Dialog>
  );
}
