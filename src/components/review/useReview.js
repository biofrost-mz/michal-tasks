import { useEffect, useRef, useState } from "react";
import { uuid4 } from "../../utils.js";
import {
  allowed,
  useSpaceSettings,
} from "../../context/workspacePreferences.js";
import { fetchPlan } from "../../services/workPlanService.js";
import { reviewAdvice } from "../../services/reviewAdvice.js";
import { normalizePlan } from "../../pages/plan/model.js";
import {
  duplicateSteps,
  forecast,
  readLog,
  reviewRows,
  reverse,
} from "./model.js";

export function useReview(app, today) {
  const { activeWorkspaceId, userId, canEditContent } = app;
  const key = "zt:review:v1:" + JSON.stringify([userId, activeWorkspaceId]);
  const { value: settings, unreadable } = useSpaceSettings(
    userId,
    activeWorkspaceId,
  );
  const [now] = useState(Date.now);
  const [records, setRecords] = useState(() => readLog(key, app, now));
  // Keep the queue stable while optimistic task changes are awaiting confirmation.
  const [all] = useState(() => reviewRows(app, records, now, today));
  const [busy, setBusy] = useState(false),
    lock = useRef(false);
  const [error, fail] = useState(""),
    [notice, notify] = useState("");
  const [advice, setAdvice] = useState({}),
    [asking, ask] = useState(false);
  const [schedule, setSchedule] = useState(null),
    [limit, limitChange] = useState(null);
  useEffect(() => {
    let current = true;
    if (userId && activeWorkspaceId)
      fetchPlan({ userId, activeWorkspaceId })
        .then((row) => {
          if (current) setSchedule(normalizePlan(row.plan));
        })
        .catch(() => {
          if (current) setSchedule(false);
        });
    return () => {
      current = false;
    };
  }, [userId, activeWorkspaceId]);
  const plan = forecast(
    app.tasks.filter(
      (t) =>
        (!t.workspaceId || t.workspaceId === activeWorkspaceId) &&
        (!t.projectId ||
          app.projects.some(
            (p) => p.id === t.projectId && p.status === "active",
          )),
    ),
    schedule || normalizePlan(),
    today,
    limit ?? (schedule?.capacity || 360) / 60,
  );
  plan.dates = schedule?.dates || {};
  plan.fallback = schedule === false;
  plan.loading = !!userId && schedule === null;
  const aiEnabled = (t) =>
    canEditContent &&
    !unreadable &&
    allowed(settings, "steps", t.source.projectId);
  async function recommend(t, rows) {
    if (asking || !aiEnabled(t)) return;
    ask(true);
    fail("");
    try {
      const next = await reviewAdvice([
        t,
        ...rows.filter((x) => x.id !== t.id && aiEnabled(x)),
      ]);
      if (!next[t.id]) throw Error("missing");
      setAdvice((old) => ({ ...old, ...next }));
    } catch {
      fail(
        "Doporučení se nepodařilo načíst. Zkus to znovu nebo pokračuj ručně.",
      );
    } finally {
      ask(false);
    }
  }
  async function save(t, d) {
    if (!canEditContent || lock.current) return false;
    lock.current = true;
    setBusy(true);
    fail("");
    notify("");
    const { id, source } = t;
    try {
      const old = records[id];
      const next = { ...records };
      let result = { ok: true };
      if (d) {
        const record = {
          ...d,
          age: t.age,
          at: Date.now(),
          status: source.status,
          previous: source.dueDate,
        };
        if (d.kind === "trash")
          result = await app.deleteTask(id, { fromReview: true });
        else if (d.kind !== "keep") {
          const added = d.steps?.map((text) => ({
            id: uuid4(),
            text,
            done: false,
          }));
          if (added) record.ids = added.map((s) => s.id);
          result = await app.updateTask(
            id,
            (current) => {
              if (
                current.status !== source.status ||
                current.dueDate !== source.dueDate
              )
                return {};
              if (added && duplicateSteps(current.subtasks, d.steps)) return {};
              if (added) return { subtasks: [...current.subtasks, ...added] };
              return d.kind === "done"
                ? { status: "done" }
                : { dueDate: d.date };
            },
            { silent: true },
          );
        }
        next[id] = record;
      } else {
        if (old.kind === "trash")
          result = await app.restoreTask(id, { status: old.status });
        else if (old.kind !== "keep")
          result = await app.updateTask(
            id,
            (current) => reverse(current, old) || {},
            { silent: true },
          );
        delete next[id];
      }
      if (!result?.ok) throw Error("write");
      setRecords(next);
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        notify("Historie zůstane jen do zavření revize.");
      }
      return true;
    } catch {
      fail(
        "Změnu se nepodařilo potvrdit. Zkontroluj připojení a aktuální stav úkolu.",
      );
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return {
    all,
    records,
    save,
    busy,
    error,
    notice,
    plan,
    limitChange,
    aiEnabled,
    recommend,
    advice,
    asking,
  };
}
