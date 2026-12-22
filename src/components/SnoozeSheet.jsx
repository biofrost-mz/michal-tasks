import React from "react";
import { useApp } from "../context/AppContext.jsx";
import { CalendarDays, CalendarRange, Sunrise } from "lucide-react";
import { BottomSheet } from "./sheets/BottomSheet.jsx";
import { ActionList } from "../design/Choices.jsx";
import { NativeDateRow } from "./pickers/pickers.jsx";
import { dueText } from "./pickers/dates.js";
import { startOfToday } from "../utils.js";
import { formatDateKey } from "../locale.js";

const OPTIONS = [
  { label: "Zítra", icon: Sunrise, days: 1 },
  { label: "+3 dny", icon: CalendarDays, days: 3 },
  { label: "Příští týden", icon: CalendarRange, days: 7 },
];
const TONE = "var(--zt-warning, #b45309)";

export default function SnoozeSheet({ taskId, task, onClose, onBack, onSnoozed }) {
  const { updateTask } = useApp();

  const dayKey = (days) => { const d = startOfToday(); d.setDate(d.getDate() + days); return formatDateKey(d); };
  const snooze = (nextDueDate, label) => {
    if (!nextDueDate) return;
    updateTask(taskId, { dueDate: nextDueDate }, { silent: !!onSnoozed });
    onSnoozed?.({
      previousDueDate: task?.dueDate ?? null,
      nextDueDate,
      label,
    });
    navigator.vibrate?.([15, 20]);
    onClose();
  };

  return (
    <BottomSheet title="Odložit úkol" subtitle={task?.title} onClose={onClose} onBack={onBack}>
      <ActionList actions={OPTIONS.map(({ label, icon, days }) => ({ label, icon, tone: TONE, onClick: () => snooze(dayKey(days), label) }))} />
      <NativeDateRow label="Vybrat datum" value="" onChange={(date) => snooze(date, dueText(date))} />
    </BottomSheet>
  );
}
