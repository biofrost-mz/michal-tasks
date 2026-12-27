import { IconImage } from "../../design/IconImage.jsx";
import { isIconImage } from "../../design/iconImage.js";
import { createContext, useContext } from "react";
import {
  Star,
  Layers,
  ChevronDown,
  Check,
  ArrowUpRight,
  Unlink,
  Plus,
  Zap,
} from "lucide-react";
import { STATUSES } from "../../constants.js";
import { Dialog, IconButton } from "../../design/Controls.jsx";
import { Notice } from "../../design/Feedback.jsx";
import { Button } from "../../components/ui/index.js";
import { ink, readable } from "./color.js";
import { icons } from "./icons.js";
export const StudioContext = createContext(null);
export const useStudio = () => useContext(StudioContext);
export function colorVars(color) {
  return {
    "--tone": color,
    "--foreground": ink(color),
    "--legible":
      "light-dark(" +
      readable(color, false) +
      "," +
      readable(color, true) +
      ")",
  };
}
export function Glyph({ name, size = 18 }) {
  if (isIconImage(name)) return <IconImage value={name} size={size} />;
  const Mark = Object.hasOwn(icons, name) ? icons[name] : icons.tag;
  return <Mark size={size} aria-hidden="true" />;
}
export function Chip({ row, style }) {
  const mode = style && style !== "own" ? style : row.meta.style;
  return (
    <span className="tg-chip" data-style={mode} style={colorVars(row.color)}>
      {mode === "dot" ? <i /> : <Glyph name={row.meta.icon} size={15} />}
      <span>{row.name}</span>
    </span>
  );
}
export function Pin({ active, onClick }) {
  return (
    <IconButton
      label={active ? "Odebrat z oblíbených" : "Přidat do oblíbených"}
      aria-pressed={!!active}
      icon={Star}
      className="tg-pin"
      onClick={onClick}
    />
  );
}
export function Sheet({
  title,
  children,
  action,
  label = "Uložit",
  disabled,
  danger = false,
  initialFocus,
}) {
  const { busy, close, error } = useStudio();
  return (
    <Dialog
      open
      initialFocus={initialFocus}
      title={title}
      onClose={close}
      footer={
        action && (
          <>
            <Button variant="secondary" disabled={busy} onClick={close}>
              Zrušit
            </Button>
            <Button
              loading={busy}
              variant={danger ? "danger" : "primary"}
              disabled={disabled}
              onClick={action}
            >
              {label}
            </Button>
          </>
        )
      }
    >
      <div className="tg-stack">
        {children}
        {error && <Notice type="error" title={error} />}
      </div>
    </Dialog>
  );
}
export function Project({ task }) {
  const { app, today } = useStudio();
  return (
    <small className="tg-inline">
      <Layers size={13} />
      {app.projects.find((p) => p.id === task.projectId)?.name ||
        "Bez projektu"}
      {task.dueDate && task.status !== "done" && task.dueDate < today && (
        <b className="tg-danger">Po termínu</b>
      )}
    </small>
  );
}
export function Task({ task, tag }) {
  const { openTask, rows, prefs, wide, canEdit, show } = useStudio();
  const direct = tag && task.tagIds.includes(tag.id);
  const options = prefs.cards[wide ? "wide" : "small"] || {};
  const chips = task.hits
    .map((id) => rows.find((r) => r.id === id))
    .filter(Boolean);
  if (options.alpha) chips.sort((a, b) => a.name.localeCompare(b.name, "cs"));
  const limit = Number(options.limit) || (wide ? 4 : 2);
  const display = (list) =>
    list.map((r) => <Chip key={r.id} row={r} style={options.style} />);
  return (
    <details className="tg-task">
      <summary>
        <i
          data-status={task.status}
          title={STATUSES[task.status]?.label}
          aria-label={STATUSES[task.status]?.label}
        >
          {task.status === "done" && <Check size={12} />}
        </i>
        <span>
          <strong>{task.title}</strong>
          <Project task={task} />
        </span>
        {tag && !direct && <Zap size={14} aria-label="Podle pravidla" />}
        <ChevronDown size={16} />
      </summary>
      <div className="tg-stack">
        <div className="tg-wrap">
          {display(chips.slice(0, limit))}
          {chips.length > limit && (
            <details>
              <summary>+{chips.length - limit}</summary>
              <div className="tg-wrap">{display(chips.slice(limit))}</div>
            </details>
          )}
        </div>
        {task.description && <p>{task.description}</p>}
        <div className="tg-between">
          <Button size="sm" variant="secondary" onClick={() => openTask(task)}>
            Otevřít úkol <ArrowUpRight size={15} />
          </Button>
          {canEdit && tag && (
            <IconButton
              label={direct ? "Odebrat štítek z úkolu" : "Přiřadit natrvalo"}
              icon={direct ? Unlink : Plus}
              onClick={() => show("link", tag, { task })}
            />
          )}
        </div>
      </div>
    </details>
  );
}
