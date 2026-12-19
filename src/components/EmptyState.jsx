// Prázdný stav v novém stylu (etapa 9): ikona Lucide v jemném čtverci, titulek, popis a akce.
// API zůstává (type, title, description, action, actionLabel), aby stránky nemusely nic měnit.
import React, { useEffect, useRef } from "react";
import {
  CalendarRange, CheckCheck, FolderKanban, ListChecks, ListFilter, ListTodo, NotebookPen, Plus, SearchX,
} from "lucide-react";
import { triggerConfettiBurst } from "../utils.js";
import "./states/states.css";

const ICONS = {
  tasks: ListChecks,
  projects: FolderKanban,
  notes: NotebookPen,
  filter: ListFilter,
  search: SearchX,
  todos: ListTodo,
  timeline: CalendarRange,
  done: CheckCheck,
};

export default function EmptyState({ type = "tasks", title, description, action, actionLabel }) {
  const markRef = useRef(null);

  useEffect(() => {
    if (type !== "done") return;
    if (sessionStorage.getItem("mt:all-done-confetti")) return;
    sessionStorage.setItem("mt:all-done-confetti", "1");
    if (markRef.current) triggerConfettiBurst({ target: markRef.current });
  }, [type]);

  const Icon = ICONS[type] || ICONS.tasks;
  return (
    <div className="empty-state" data-type={type}>
      <div ref={markRef} className="empty-state-mark" aria-hidden="true"><Icon size={26} strokeWidth={1.8} /></div>
      <div className="empty-state-title">{title || (type === "done" ? "Vše hotovo!" : "")}</div>
      {description && <div className="empty-state-desc">{description}</div>}
      {action && type !== "done" && (
        <button type="button" className="empty-state-cta" onClick={action}>
          <Plus size={16} aria-hidden="true" />
          {actionLabel || "Přidat"}
        </button>
      )}
    </div>
  );
}
