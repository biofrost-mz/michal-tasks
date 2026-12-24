import { useEffect, useRef, useState } from "react";
import { fetchPlan, savePlan } from "../../services/workPlanService.js";
import { assign, normalizePlan } from "./model.js";
import { STATUS_KEYS } from "../../constants.js";

const SAVED = "zentero:plan-saved";

export function usePlan(app) {
  const { activeWorkspaceId, userId, canEditContent } = app;
  const [record, set] = useState(null),
    [attempt, retry] = useState(0),
    [busy, setBusy] = useState(false),
    [error, fail] = useState(""),
    [undo, remember] = useState(null);
  // Poslední uložený plán. Druhá změna hned po první by jinak vycházela ze staré verze.
  const latest = useRef(null);
  const store = (value) => { latest.current = value; set(value); };
  const live = useRef(false),
    lock = useRef(false);
  useEffect(() => {
    let current = true;
    live.current = true;
    if (userId && activeWorkspaceId)
      fetchPlan({ userId, activeWorkspaceId })
        .then((row) => {
          if (current) store({ ...row, plan: normalizePlan(row.plan) });
        })
        .catch(() => {
          if (current)
            fail(
              "Plán se nepodařilo načíst. Ověř připojení a dostupnost úložiště plánu.",
            );
        });
    else if (!userId) store({ plan: normalizePlan(), revision: null });
    return () => {
      live.current = false;
      current = false;
    };
  }, [userId, activeWorkspaceId, attempt]);
  // Plán může měnit víc míst najednou (stránka a detail úkolu nad ní), proto si uloženou verzi předávají.
  const scope = JSON.stringify([userId, activeWorkspaceId]);
  useEffect(() => {
    const take = ({ detail }) => { if (detail.from !== latest && detail.scope === scope) store(detail.saved); };
    window.addEventListener(SAVED, take);
    return () => window.removeEventListener(SAVED, take);
  }, [scope]);
  const plan = record?.plan || normalizePlan();
  const reload = () => {
    if (!lock.current) {
      remember(null);
      store(null);
      fail("");
      retry((n) => n + 1);
    }
  };
  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => remember(null), 10000);
    return () => clearTimeout(timer);
  }, [undo]);
  async function apply(next, after, edit = null, reverting = false) {
    const base = latest.current;
    if (!base || !canEditContent || lock.current || !live.current) return false;
    lock.current = true;
    setBusy(true);
    fail("");
    let taskSaved = false;
    try {
      if (typeof next === "function") next = next(base.plan);
      if (edit) {
        const { id, previous, projectId, title, due, min, s, priority } = edit;
        const fields = {
          title: title.trim(),
          projectId,
          dueDate: due || null,
          estimateMinutes: Number(min) || null,
          status: STATUS_KEYS[s],
          priority: priority || null,
        };
        let taskId = id;
        if (id) {
          const patch = Object.fromEntries(
            Object.entries(fields).filter(
              ([key, value]) => value !== (previous[key] ?? null),
            ),
          );
          if (Object.keys(patch).length) {
            const saved = await app.updateTask(id, patch);
            if (!saved?.ok) {
              fail("Úpravu úkolu se nepodařilo uložit.");
              return;
            }
            taskSaved = true;
          }
        } else {
          const added = app.addTask(fields, { silent: true, recover: true });
          const saved = await added?.persistPromise;
          if (!saved?.ok) {
            fail("Úkol se nepodařilo přidat.");
            return;
          }
          taskId = added.id;
          taskSaved = true;
        }
        if (!live.current) return;
        if (
          (plan.dates[taskId]?.date || "") === edit.date &&
          !!plan.dates[taskId]?.locked === !!(edit.date && edit.locked) &&
          (plan.dates[taskId]?.at ?? null) === (edit.date ? (edit.at ?? null) : null)
        ) {
          after();
          return;
        }
        const stays = plan.dates[taskId]?.date === edit.date;
        next = assign(plan, [{ ...edit, id: taskId, order: stays ? edit.order : undefined }]);
      }
      const saved = userId
        ? await savePlan({ userId, activeWorkspaceId }, base.revision, next)
        : { plan: next };
      window.dispatchEvent(new CustomEvent(SAVED, { detail: { from: latest, scope, saved } }));
      if (!live.current) return true;
      store(saved);
      remember(reverting ? null : base.plan);
      after?.();
      return true;
    } catch {
      if (!live.current) return false;
      remember(null);
      fail(
        (taskSaved ? "Úkol je uložený. " : "") +
          "Změnu plánu se nepodařilo potvrdit. Načti aktuální plán a zkontroluj den práce.",
      );
      if (taskSaved) after();
      return false;
    } finally {
      lock.current = false;
      if (live.current) setBusy(false);
    }
  }
  async function estimate(tasks, minutes, after) {
    if (!record || !canEditContent || lock.current || !live.current) return;
    lock.current = true;
    setBusy(true);
    fail("");
    let saved = 0;
    try {
      for (const task of tasks) {
        if (!live.current) return;
        if ((task.previous.estimateMinutes ?? null) !== (minutes || null)) {
          const result = await app.updateTask(
            task.id,
            { estimateMinutes: minutes || null },
            { silent: true },
          );
          if (!result?.ok) throw new Error("estimate");
        }
        saved++;
      }
      if (live.current) after();
    } catch {
      if (live.current)
        fail(
          `Uloženo ${saved} z ${tasks.length} odhadů. U zbývajících úkolů zkus uložení znovu.`,
        );
    } finally {
      lock.current = false;
      if (live.current) setBusy(false);
    }
  }
  return { ready: !!record, plan, busy, error, apply, reload, undo, estimate };
}
