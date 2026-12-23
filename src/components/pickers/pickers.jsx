// Výběry vlastností úkolu. Stejné možnosti a piktogramy v detailu, novém úkolu i Rychlém seznamu.
import { useState } from "react";
import {
  Ban, Bell, Briefcase, CalendarDays, CalendarRange, Flag, Folder, Moon, Repeat, Sun, Sunrise, Timer,
} from "lucide-react";
import { ChoiceList } from "../../design/Choices.jsx";
import Button from "../ui/Button.jsx";
import { PRIORITIES, STATUSES } from "../../constants.js";
import { RECURRENCE_LABELS, RECURRENCE_OPTIONS } from "../../services/recurrenceService.js";
import { formatEstimate } from "../../utils/taskDetailFields.js";
import { Calendar, DateField } from "../../design/Calendar.jsx";
import { Field } from "../../design/Controls.jsx";
import { formatDateKey } from "../../locale.js";
import { StatusGlyph } from "../tasks/StatusGlyph.jsx";
import { ProjectIcon, colors as projectColors } from "../../pages/projects/ProjectArt.jsx";
import { theme as projectTheme } from "../../pages/projects/projectTheme.js";
import { formatMoment, reminderPresets } from "./dates.js";
import "./pickers.css";

const tone = { todo: "var(--zt-todo)", doing: "var(--zt-doing)", waiting: "var(--zt-waiting)", done: "var(--zt-done)", low: "var(--zt-low)", medium: "var(--zt-medium)", high: "var(--zt-high)" };

export const statusOptions = Object.entries(STATUSES).map(([value, s]) => ({
  value, label: s.label, icon: <StatusGlyph status={value} />, color: tone[value],
}));
export const priorityOptions = [
  ...["high", "medium", "low"].map((value) => ({ value, label: PRIORITIES[value].label, icon: <Flag fill="currentColor" />, color: tone[value] })),
  { value: "", label: "Bez priority", icon: <Flag /> },
];
const repeatIcons = { daily: <Sun />, weekdays: <Briefcase />, weekly: <CalendarDays />, biweekly: <CalendarRange />, monthly: <Repeat /> };
export const recurrenceOptions = [
  { value: "", label: "Neopakovat", icon: <Ban /> },
  ...RECURRENCE_OPTIONS.map((value) => ({ value, label: RECURRENCE_LABELS[value], icon: repeatIcons[value] || <Repeat /> })),
];
export const estimateOptions = [
  ...[15, 30, 45, 60, 90, 120].map((value) => ({ value, label: formatEstimate(value), icon: <Timer /> })),
  { value: null, label: "Bez odhadu", icon: <Ban /> },
];

export function ProjectGlyph({ project, size = 20 }) {
  if (!project) return <Folder size={size} />;
  const index = projectTheme(project);
  return <ProjectIcon project={project} fallbackIndex={index} size={size} strokeWidth={1.85} style={{ color: projectColors[index] || "var(--zt-action)" }} />;
}
export const projectOptions = (projects) => [
  { value: "", label: "Bez projektu", icon: <Folder /> },
  ...projects.map((p) => ({ value: p.id, label: p.name, icon: <ProjectGlyph project={p} /> })),
];
export const ProjectChoice = ({ projects, ...props }) => (
  <ChoiceList label="Projekt" options={projectOptions(projects)} search={projects.length > 6 ? "Hledat projekt" : undefined} {...props} />
);

export function DueChoice({ value, onChange, disabled }) {
  return <Calendar value={value} onChange={onChange} disabled={disabled} clearLabel="Bez termínu" />;
}

// Místní den a čas připomínky; bez ní zůstane den na výběr.
const localMoment = (iso) => {
  if (!iso) return { day: "", time: "08:00" };
  const d = new Date(iso);
  return { day: formatDateKey(d), time: `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}` };
};
const presetIcons = { hour: <Bell />, evening: <Moon />, morning: <Sunrise /> };

export function ReminderChoice({ value, onChange, disabled }) {
  const [custom, setCustom] = useState(() => localMoment(value));
  const [presets] = useState(() => reminderPresets());
  return (
    <>
      {value && <p>Nastaveno na {formatMoment(value)}.</p>}
      <ChoiceList label="Připomínka" value={value || ""} disabled={disabled} onChange={(v) => onChange(v || null)}
        options={[
          ...presets.map((p) => ({ value: p.at.toISOString(), label: p.label, icon: presetIcons[p.id], hint: formatMoment(p.at) })),
          { value: "", label: "Bez připomínky", icon: <Ban /> },
        ]} />
      <div className="pk-custom">
        <Field label="Vlastní datum">
          <DateField value={custom.day} placeholder="Vybrat" disabled={disabled} onChange={(day) => setCustom({ ...custom, day })} />
        </Field>
        <Field label="Čas">
          <input type="time" className="detail-input" value={custom.time} disabled={disabled} onChange={(e) => setCustom({ ...custom, time: e.target.value })} />
        </Field>
        <Button variant="secondary" disabled={disabled || !custom.day || !custom.time} onClick={() => onChange(new Date(`${custom.day}T${custom.time}`).toISOString())}>Nastavit</Button>
      </div>
    </>
  );
}
