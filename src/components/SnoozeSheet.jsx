import React from "react";
import { useApp } from "../context/AppContext.jsx";
import { CalendarDays, CalendarRange, Sunrise } from "lucide-react";
import { BottomSheet, SheetAction } from "./sheets/BottomSheet.jsx";
import { startOfToday } from "../utils.js";
import { formatDateKey } from "../locale.js";

const OPTIONS = [
  { label: "Zítra", icon: Sunrise, days: 1 },
  { label: "+3 dny", icon: CalendarDays, days: 3 },
  { label: "Příští týden", icon: CalendarRange, days: 7 },
];
const TONE = "var(--zt-warning, #b45309)";

export default function SnoozeSheet({ taskId, task, onClose, onSnoozed }) {
  const { updateTask } = useApp();

  const snooze = (days) => {
    const d = new Date(startOfToday().getTime() + days * 86400000);
    const nextDueDate = formatDateKey(d);
    updateTask(taskId, { dueDate: nextDueDate }, { silent: !!onSnoozed });
    onSnoozed?.({
      previousDueDate: task?.dueDate ?? null,
      nextDueDate,
      label: OPTIONS.find((o) => o.days === days)?.label || "Odloženo",
    });
    navigator.vibrate?.([15, 20]);
    onClose();
  };

  return (
    <BottomSheet title="Odložit úkol" subtitle={task?.title} onClose={onClose}>
      {OPTIONS.map(({ label, icon, days }) => (
        <SheetAction key={days} icon={icon} tone={TONE} onClick={() => snooze(days)}>{label}</SheetAction>
      ))}
    </BottomSheet>
  );
}
