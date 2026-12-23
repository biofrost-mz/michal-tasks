import React from "react";
import { useApp } from "../context/AppContext.jsx";
import { BottomSheet } from "./sheets/BottomSheet.jsx";
import { Calendar } from "../design/Calendar.jsx";
import { dueText } from "./pickers/dates.js";

const PRESETS = [{ label: "Zítra", days: 1 }, { label: "+3 dny", days: 3 }, { label: "+7 dní", days: 7 }];

export default function SnoozeSheet({ taskId, task, onClose, onBack, onSnoozed }) {
  const { updateTask } = useApp();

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
      <Calendar value={task?.dueDate} presets={PRESETS} onChange={(date) => snooze(date, dueText(date))} />
    </BottomSheet>
  );
}
