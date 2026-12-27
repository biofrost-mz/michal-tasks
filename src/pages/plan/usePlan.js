import { useEffect, useRef, useState } from "react";
import { fetchPlan, savePlan } from "../../services/workPlanService.js";
import { assign, normalizePlan } from "./model.js";
import { planChanges, undoPlan, snapshot } from "./planChanges.js";
import { STATUS_KEYS } from "../../constants.js";

const SAVED = "zentero:plan-saved";

export function usePlan(app) {
  const { activeWorkspaceId, userId, canEditContent } = app;
  const scope = JSON.stringify([userId, activeWorkspaceId]);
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
    latest.current = null;
    lock.current = false;
    setBusy(false);
    set(null);
    remember(null);
    fail("");
    live.current = scope;
    if (userId && activeWorkspaceId)
      fetchPlan({ userId, activeWorkspaceId })
        .then((row) => {
          if (current && !latest.current) store(snapshot(row));
        })
        .catch(() => {
          if (current && !latest.current)
            fail(
              "Plán se nepodařilo načíst. Ověř připojení a dostupnost úložiště plánu.",
            );
        });
    else if (!userId) store({ plan: normalizePlan(), revision: null });
    return () => {
      live.current = false;
      current = false;
    };
  }, [userId, activeWorkspaceId, attempt, scope]);
  // Plán může měnit víc míst najednou (stránka a detail úkolu nad ní), proto si uloženou verzi předávají.
  useEffect(() => {
    const take = ({ detail }) => { if (detail.from !== latest && detail.scope === scope) { remember(null); store(detail.saved); } };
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
  async function apply(next, after, edit = null, reverting = false, checkCapacity = false) {
    // A prepared plan belongs to the render it came from. A callback can use the latest snapshot.
    const base = typeof next === "function" ? latest.current : record;
    if (!base || !canEditContent || lock.current || live.current !== scope) return false;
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
        if (live.current !== scope) return;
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
      const changes = planChanges(base, next);
      if (!changes.length) {
        after?.();
        return true;
      }
      // The preview also depends on reservations and tasks outside the patch.
      const saved = userId
        ? snapshot(await savePlan({ userId, activeWorkspaceId }, changes, checkCapacity ? base.revision : undefined))
        : snapshot({ plan: next });
      window.dispatchEvent(new CustomEvent(SAVED, { detail: { from: latest, scope, saved } }));
      if (live.current !== scope) return true;
      store(saved);
      remember(reverting ? null : undoPlan(saved.plan, base.plan, changes));
      after?.();
      return true;
    } catch (err) {
      if (live.current !== scope) return false;
      remember(null);
      fail(
        (taskSaved ? "Úkol je uložený. " : "") +
          (err?.code === "PT409"
            ? checkCapacity
              ? "Plán se mezitím změnil. Načti ho znovu a nech si navrhnout aktuální rozvrh."
              : "Stejná položka se mezitím změnila. Načti aktuální plán a zkontroluj změnu."
            : "Změnu plánu se nepodařilo potvrdit. Načti aktuální plán a zkontroluj den práce."),
      );
      if (taskSaved) after();
      return false;
    } finally {
      if (live.current === scope) {
        lock.current = false;
        setBusy(false);
      }
    }
  }
  async function estimate(tasks, minutes, after) {
    if (!record || !canEditContent || lock.current || live.current !== scope) return;
    lock.current = true;
    setBusy(true);
    fail("");
    let saved = 0;
    try {
      for (const task of tasks) {
        if (live.current !== scope) return;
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
      if (live.current === scope) after();
    } catch {
      if (live.current === scope)
        fail(
          `Uloženo ${saved} z ${tasks.length} odhadů. U zbývajících úkolů zkus uložení znovu.`,
        );
    } finally {
      if (live.current === scope) {
        lock.current = false;
        setBusy(false);
      }
    }
  }
  return { ready: !!record, plan, busy, error, apply, reload, undo, estimate };
}
