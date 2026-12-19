import React, { useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { CheckCircle2, Clock, Folder, FolderX, Pencil, Star, Sunrise, Trash2 } from "lucide-react";
import { BottomSheet, SheetAction } from "./sheets/BottomSheet.jsx";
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
  muted: "var(--zt-muted, var(--text-3))",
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
        onSnoozed={({ previousDueDate, label }) => {
          showUndoToast(`Odloženo: ${label}`, () => {
            updateTask(task.id, { dueDate: previousDueDate ?? null }, { silent: true });
          });
        }}
      />
    );
  }

  if (view === "move") {
    const otherProjects = projects.filter((p) => p.status !== "deleted" && p.id !== currentProjectId);
    return (
      <BottomSheet title="Přesunout do projektu" subtitle={task.title} onClose={onClose} onBack={() => setView("main")}>
        {currentProjectId && (
          <SheetAction icon={FolderX} tone={TONES.muted} onClick={() => { updateTask(task.id, { projectId: null }); onClose(); }}>Bez projektu</SheetAction>
        )}
        {otherProjects.map((p) => (
          <SheetAction key={p.id} icon={Folder} tone={p.color || TONES.accent} onClick={() => { updateTask(task.id, { projectId: p.id }); onClose(); }}>{p.name}</SheetAction>
        ))}
        {otherProjects.length === 0 && !task.projectId && <p className="bs-empty">Žádné jiné projekty</p>}
      </BottomSheet>
    );
  }

  const isDone = task.status === "done";
  const todayKey = formatDateKey(startOfToday());
  const isOverdue = !isDone && task.dueDate && task.dueDate < todayKey;

  return (
    <BottomSheet title={task.title || "Bez názvu"} subtitle="Akce s úkolem" onClose={onClose}>
      <SheetAction icon={Pencil} tone={TONES.accent} onClick={() => { onClose(); onEdit?.(); }}>Upravit úkol</SheetAction>
      {isOverdue && (
        <SheetAction icon={Sunrise} tone={TONES.warning} onClick={() => { updateTask(task.id, { dueDate: todayKey }); navigator.vibrate?.([12, 18]); onClose(); }}>Posunout na dnes</SheetAction>
      )}
      <SheetAction icon={CheckCircle2} tone={TONES.success} onClick={() => { updateTask(task.id, { status: isDone ? "todo" : "done" }); navigator.vibrate?.([15, 20]); onClose(); }}>
        {isDone ? "Vrátit mezi otevřené" : "Označit jako hotové"}
      </SheetAction>
      <SheetAction icon={Star} tone={TONES.star} onClick={() => { updateTask(task.id, { starred: !task.starred }); navigator.vibrate?.(10); onClose(); }}>
        {task.starred ? "Odebrat z Top úkolů" : "Přidat mezi Top úkoly"}
      </SheetAction>
      {!isDone && <SheetAction icon={Clock} tone={TONES.warning} onClick={() => setView("snooze")}>Odložit…</SheetAction>}
      <SheetAction icon={Folder} tone={TONES.info} onClick={() => setView("move")}>
        {currentProjectId ? "Přesunout do projektu…" : "Přiřadit projekt…"}
      </SheetAction>
      <div className="bs-sep" />
      <SheetAction icon={Trash2} danger onClick={() => { deleteTask(task.id); navigator.vibrate?.([50, 30, 50]); onClose(); }}>Smazat úkol</SheetAction>
    </BottomSheet>
  );
}
