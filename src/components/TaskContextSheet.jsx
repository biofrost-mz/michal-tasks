import React, { useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { CheckCircle2, Clock, Ellipsis, Folder, Pencil, Star, Sunrise, Trash2 } from "lucide-react";
import { BottomSheet } from "./sheets/BottomSheet.jsx";
import { ActionList, ChoiceList } from "../design/Choices.jsx";
import SnoozeSheet from "./SnoozeSheet.jsx";
import { useToast } from "./Toast.jsx";
import { formatDateKey } from "../locale.js";
import { startOfToday } from "../utils.js";

const TONES = {
  accent: "var(--zt-action, var(--accent))",
  warning: "var(--zt-warning, #b45309)",
  success: "var(--zt-success, #16a34a)",
  star: "#d97706",
  info: "var(--zt-info, #4f46e5)",
};

export default function TaskContextSheet({ task, onClose, onEdit }) {
  const { deleteTask, updateTask, projects } = useApp();
  const toast = useToast();
  const [view, setView] = useState("main"); // "main" | "snooze" | "move"
  const currentProjectId = task.projectId ?? task.project ?? null;

  const showUndoToast = (message, onUndo) => {
    toast(
      <>
        <span>{message}</span>
        <button className="toast-action" onClick={(e) => { e.stopPropagation(); onUndo?.(); }}>
          Zpět
        </button>
      </>,
      "success"
    );
  };

  if (view === "snooze") {
    return (
      <SnoozeSheet
        taskId={task.id}
        task={task}
        onClose={onClose}
        onBack={() => setView("main")}
        onSnoozed={({ previousDueDate, label }) => {
          showUndoToast(`Odloženo: ${label}`, () => {
            updateTask(task.id, { dueDate: previousDueDate ?? null }, { silent: true });
          });
        }}
      />
    );
  }

  if (view === "move") {
    const active = projects.filter((p) => p.status !== "deleted");
    const move = (projectId) => {
      if (projectId !== (currentProjectId || "")) updateTask(task.id, { projectId: projectId || null });
      onClose();
    };
    return (
      <BottomSheet title="Projekt" subtitle={task.title} onClose={onClose} onBack={() => setView("main")}>
        <ChoiceList label="Projekt" value={currentProjectId || ""} onChange={move} search={active.length > 7 ? "Hledat projekt" : undefined}
          options={[
            { value: "", label: "Bez projektu", icon: <Folder /> },
            ...active.map((p) => ({ value: p.id, label: p.name, icon: <Folder />, color: p.color || TONES.accent })),
          ]} />
      </BottomSheet>
    );
  }

  const isDone = task.status === "done";
  const todayKey = formatDateKey(startOfToday());
  const isOverdue = !isDone && task.dueDate && task.dueDate < todayKey;

  return (
    <BottomSheet title="Možnosti úkolu" icon={Ellipsis} subtitle={task.title || "Bez názvu"} onClose={onClose}>
      <ActionList actions={[
        { label: "Upravit úkol", icon: Pencil, tone: TONES.accent, onClick: () => { onClose(); onEdit?.(); } },
        isOverdue && { label: "Posunout na dnes", icon: Sunrise, tone: TONES.warning, onClick: () => { updateTask(task.id, { dueDate: todayKey }); navigator.vibrate?.([12, 18]); onClose(); } },
        { label: isDone ? "Vrátit mezi otevřené" : "Označit jako hotové", icon: CheckCircle2, tone: TONES.success, onClick: () => { updateTask(task.id, { status: isDone ? "todo" : "done" }); navigator.vibrate?.([15, 20]); onClose(); } },
        { label: task.starred ? "Odebrat z Top úkolů" : "Přidat mezi Top úkoly", icon: Star, tone: TONES.star, onClick: () => { updateTask(task.id, { starred: !task.starred }); navigator.vibrate?.(10); onClose(); } },
        !isDone && { label: "Odložit…", icon: Clock, tone: TONES.warning, more: true, onClick: () => setView("snooze") },
        { label: currentProjectId ? "Přesunout do projektu…" : "Přiřadit projekt…", icon: Folder, tone: TONES.info, more: true, onClick: () => setView("move") },
        { label: "Smazat úkol", icon: Trash2, danger: true, onClick: () => { deleteTask(task.id); navigator.vibrate?.([50, 30, 50]); onClose(); } },
      ]} />
    </BottomSheet>
  );
}
