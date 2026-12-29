import { useEffect, useMemo, useRef, useState } from "react";
import {
  History,
  FolderPlus,
  UserRound,
  PlusCircle,
  Copy,
  CheckCircle2,
} from "lucide-react";
import { useContacts } from "../pages/tags/useContacts.js";
import { shortDate } from "../pages/projects/projectBrief.js";
import { fetchTaskHistory } from "../services/taskHistoryService.js";
import { uuid4 } from "../utils.js";
import { useAssistantMemory } from "./AssistantMemory.jsx";
import { soleMember } from "./dailyLearning.js";
import { useAssistantDay } from "./useAssistantDay.js";
import { changeSignals, taskInsights } from "./taskInsights.js";

export function TaskTips({
  app,
  task,
  rows,
  open,
  onContact,
  onSave,
  onHistory,
  children,
}) {
  const { activeWorkspaceId: space, userId, tasks, canEditContent } = app;
  const today = useAssistantDay();
  const contacts = useContacts(space, true);
  const { learning, busy } = useAssistantMemory(userId, space);
  const user = !busy && learning.enabled ? soleMember(app) : null;
  const [events, setEvents] = useState(null);
  const [message, say] = useState("");
  const [pending, setPending] = useState(false);
  const saving = useRef(false);
  useEffect(() => {
    let current = true;
    fetchTaskHistory(space, task.id)
      .then((data) => {
        if (current) setEvents(data);
      })
      .catch(() => {
        if (current) setEvents([]);
      });
    return () => {
      current = false;
    };
  }, [space, task.id, task.status, task.dueDate]);
  const tips = useMemo(
    () =>
      taskInsights({
        task,
        tasks,
        rows,
        entries: contacts?.entries,
        space,
        user,
        today,
      }),
    [task, tasks, rows, contacts, space, user, today],
  );
  if (!tips) return children([]);
  const { duplicate, project, steps, examples, contacts: people, days } = tips;
  const signals = changeSignals(task, events || [], today);
  async function apply(patch) {
    if (saving.current || !canEditContent) return;
    saving.current = true;
    setPending(true);
    say("Ukládám…");
    try {
      if (await onSave(patch)) {
        say(patch.subtasks ? "Krok přidán." : "Projekt přiřazen.");
        return;
      }
    } catch {
      /* The detail also surfaces persistence failures. */
    } finally {
      saving.current = false;
      setPending(false);
    }
    say("Uložení se nezdařilo. Zkus to znovu.");
  }
  const shown = days >= 2 ? examples.slice(0, 3) : [];
  const related = children(
    [...shown.map((x) => x.task.id), duplicate?.id].filter(Boolean),
  );
  const actions = canEditContent && (project || steps.length);
  return (
    <>
      {duplicate && (
        <section>
          <button
            type="button"
            onClick={() => open({ type: "task", id: duplicate.id })}
          >
            <Copy size={17} />
            <span>
              Možná duplicita<small>Otevřít další úkol se stejným názvem</small>
            </span>
          </button>
        </section>
      )}
      {signals.length > 0 && (
        <section>
          <button type="button" onClick={onHistory}>
            <History size={17} />
            <span>
              Co se změnilo
              {signals.map((s) => (
                <small key={s.kind}>
                  {s.kind === "waiting"
                    ? "Čekáš už od " + shortDate(s.day)
                    : s.kind === "reopened"
                      ? "Znovu otevřeno " + shortDate(s.day)
                      : "Termín posunut na později " + s.count + "×"}
                </small>
              ))}
            </span>
          </button>
        </section>
      )}
      {(!!actions || people.length > 0) && (
        <section className="zr-tips">
          <strong>Navržené kroky</strong>
          {actions && project && (
            <button
              type="button"
              disabled={pending}
              onClick={() => apply({ projectId: project.id })}
            >
              <FolderPlus size={18} />
              <span>
                Přiřadit projekt {project.title}
                <small>
                  {project.count} z {examples.length} podobných úkolů
                </small>
              </span>
            </button>
          )}
          {people.map(({ entry, direct, count }) => (
            <button
              type="button"
              key={entry.id}
              onClick={() => onContact(entry.id)}
            >
              <UserRound size={18} />
              <span>
                {entry.name}
                <small>
                  {direct
                    ? "Zmínka v úkolu"
                    : "U podobných úkolů " + count + "×"}{" "}
                  · Otevřít v adresáři
                </small>
              </span>
            </button>
          ))}
          {canEditContent &&
            steps.map(({ text, count }) => (
              <button
                key={text}
                type="button"
                disabled={pending}
                onClick={() =>
                  apply({
                    subtasks: [
                      ...(task.subtasks || []),
                      { id: uuid4(), text, done: false },
                    ],
                  })
                }
              >
                <PlusCircle size={18} />
                <span>
                  {text}
                  <small>Přidat podúkol · dokončeno už {count}×</small>
                </span>
              </button>
            ))}
        </section>
      )}
      {message && <small role="status">{message}</small>}
      {shown.length > 0 && (
        <section>
          <strong>Opakovaná práce · naposledy dokončeno</strong>
          {shown.map(({ task: t, day }) => (
            <button
              type="button"
              key={t.id}
              onClick={() => open({ type: "task", id: t.id })}
            >
              <CheckCircle2 size={16} />
              <span>
                {t.title}
                <small>
                  {shortDate(day)} {day.slice(0, 4)}
                </small>
              </span>
            </button>
          ))}
        </section>
      )}
      {related}
      {!related.length &&
        !shown.length &&
        !people.length &&
        !actions &&
        !signals.length &&
        !duplicate &&
        !message && (
          <section>
            <small>
              {events === null || !contacts
                ? "Hledám souvislosti…"
                : "Zatím žádné další souvislosti."}
            </small>
          </section>
        )}
    </>
  );
}
