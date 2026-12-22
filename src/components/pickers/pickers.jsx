// Výběry vlastností úkolu. Stejné možnosti a piktogramy v detailu, novém úkolu i Rychlém seznamu.
import { useState } from "react";
import {
  Ban, Bell, Briefcase, CalendarDays, CalendarOff, CalendarPlus, CalendarRange, Flag, Folder, Moon, Repeat, Sun, Sunrise, Timer,
} from "lucide-react";
import { ChoiceList } from "../../design/Choices.jsx";
import Button from "../ui/Button.jsx";
import { PRIORITIES, STATUSES } from "../../constants.js";
import { RECURRENCE_LABELS, RECURRENCE_OPTIONS } from "../../services/recurrenceService.js";
import { formatEstimate } from "../../utils/taskDetailFields.js";
import { openNativeDatePicker } from "../../utils/openNativeDatePicker.js";
import { StatusGlyph } from "../tasks/StatusGlyph.jsx";
import { ProjectIcon, colors as projectColors } from "../../pages/projects/ProjectArt.jsx";
import { theme as projectTheme } from "../../pages/projects/projectTheme.js";
import { dayKey, dueText, formatDay, formatMoment, reminderPresets } from "./dates.js";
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

// Nativní kalendář leží neviditelně přes řádek, takže klepnutí otevře systémový výběr.
export function NativeDateRow({ value, onChange, label, text, disabled }) {
  return (
    <label className="pk-date" data-active={text ? true : undefined}>
      <CalendarPlus aria-hidden="true" />
      <span aria-hidden="true">{text || label}</span>
      <input type="date" lang="cs" aria-label={label} value={value} disabled={disabled} onClick={openNativeDatePicker}
        onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

export function DueChoice({ value, onChange, disabled }) {
  const days = [
    { value: dayKey(0), label: "Dnes", icon: <Sun /> },
    { value: dayKey(1), label: "Zítra", icon: <Sunrise /> },
    { value: dayKey(7), label: "Za týden", icon: <CalendarRange /> },
  ].map((o) => ({ ...o, hint: formatDay(o.value) }));
  const custom = value && !days.some((d) => d.value === value);
  return (
    <>
      <ChoiceList label="Termín" value={value || ""} onChange={onChange} disabled={disabled}
        options={[...days, { value: "", label: "Bez termínu", icon: <CalendarOff /> }]} />
      <NativeDateRow label="Vybrat datum" value={value || ""} onChange={onChange} disabled={disabled} text={custom ? dueText(value) : ""} />
    </>
  );
}

const localInput = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const presetIcons = { hour: <Bell />, evening: <Moon />, morning: <Sunrise /> };

export function ReminderChoice({ value, onChange, disabled }) {
  const [custom, setCustom] = useState(() => localInput(value));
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
        <label className="zt-field">
          <span className="zt-group-label">Vlastní datum a čas</span>
          <input type="datetime-local" className="detail-input" value={custom} disabled={disabled} onChange={(e) => setCustom(e.target.value)} />
        </label>
        <Button variant="secondary" disabled={disabled || !custom} onClick={() => onChange(new Date(custom).toISOString())}>Nastavit</Button>
      </div>
    </>
  );
}
