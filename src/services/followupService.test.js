import { describe, expect, it, vi } from "vitest";
import {
  FOLLOWUP_CONFIRM_LABEL,
  FOLLOWUP_CONFIRM_MESSAGE,
  FOLLOWUP_PHASE_PREFIX,
  copyFollowupMessage,
  recordConfirmedFollowupSent,
  requestFollowupDraft,
} from "./followupService.js";

describe("followupService (Z01)", () => {
  it("generování follow-upu neprovádí žádnou mutaci úkolu", async () => {
    const updateTask = vi.fn();
    const toast = vi.fn();
    const invokeFn = vi.fn().mockResolvedValueOnce({
      data: { result: JSON.stringify({ subject: "Připomenutí nabídky", body: "Ahoj Petře, jak to vypadá?" }) },
      error: null,
    });

    const task = {
      id: "task-1",
      title: "Nabídka pro klienta",
      description: "",
      dueDate: "2026-12-20",
      waitingFor: "Petr",
      collaborators: ["Petr"],
      phases: [{ id: "p-1", date: 1000, text: "Odeslána nabídka" }],
    };

    const res = await requestFollowupDraft({
      invokeFn,
      task,
      waitingFor: "Petr",
      tone: "friendly",
      toast,
    });

    expect(res).toEqual({
      ok: true,
      draft: { subject: "Připomenutí nabídky", body: "Ahoj Petře, jak to vypadá?" },
    });
    expect(updateTask).not.toHaveBeenCalled();
    expect(task.phases).toHaveLength(1);
  });

  it("zruší aplikování AI návrhu, pokud se během generování přepne úkol nebo zavře drawer", async () => {
    let active = true;
    const toast = vi.fn();
    const invokeFn = vi.fn().mockImplementation(async () => {
      active = false;
      return {
        data: { result: JSON.stringify({ subject: "A", body: "Text" }) },
        error: null,
      };
    });

    const res = await requestFollowupDraft({
      invokeFn,
      task: { id: "task-1", title: "Úkol 1", phases: [] },
      isStillActive: () => active,
      toast,
    });

    expect(res).toEqual({ ok: false, stale: true });
    expect(toast).not.toHaveBeenCalled();
  });

  it("kopírování zprávy pouze zkopíruje text a nemutuje úkol ani phases", async () => {
    const writeText = vi.fn().mockResolvedValueOnce(undefined);
    const toast = vi.fn();
    const updateTask = vi.fn();

    const res = await copyFollowupMessage({
      draft: { subject: "Dotaz k podkladům", body: "Prosím o doplnění podkladů." },
      clipboard: { writeText },
      toast,
    });

    expect(res).toEqual({ ok: true });
    expect(writeText).toHaveBeenCalledWith("Předmět: Dotaz k podkladům\n\nProsím o doplnění podkladů.");
    expect(toast).toHaveBeenCalledWith("Zpráva zkopírována do schránky", "success");
    expect(updateTask).not.toHaveBeenCalled();
  });

  it("ošetří chybějící Clipboard API i zamítnuté oprávnění schránky", async () => {
    const toast = vi.fn();

    const missing = await copyFollowupMessage({
      draft: { subject: "", body: "Text" },
      clipboard: null,
      toast,
    });
    expect(missing).toEqual({ ok: false, reason: "unavailable" });
    expect(toast).toHaveBeenCalledWith("Kopírování do schránky není v tomto prohlížeči dostupné.", "error");

    const deniedErr = new Error("Permission denied");
    const denied = await copyFollowupMessage({
      draft: { subject: "", body: "Text" },
      clipboard: { writeText: vi.fn().mockRejectedValueOnce(deniedErr) },
      toast,
    });
    expect(denied.ok).toBe(false);
    expect(denied.reason).toBe("clipboard_error");
    expect(toast).toHaveBeenCalledWith("Nepodařilo se zkopírovat do schránky.", "error");
  });

  it("při zrušení potvrzovacího dialogu nezapíše žádný záznam do phases", async () => {
    const confirm = vi.fn().mockResolvedValueOnce(false);
    const updateTask = vi.fn();
    const toast = vi.fn();

    const res = await recordConfirmedFollowupSent({
      taskId: "task-1",
      waitingFor: "Malone",
      canEditContent: true,
      confirm,
      updateTask,
      toast,
    });

    expect(confirm).toHaveBeenCalledWith(FOLLOWUP_CONFIRM_MESSAGE, {
      confirmLabel: FOLLOWUP_CONFIRM_LABEL,
      confirmColor: "var(--accent)",
    });
    expect(res).toEqual({ ok: false, reason: "cancelled" });
    expect(updateTask).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });

  it("po potvrzení přidá záznam se zachováním historie phases a číselným timestampem", async () => {
    const confirm = vi.fn().mockResolvedValueOnce(true);
    const toast = vi.fn();
    const existingTask = {
      id: "task-1",
      phases: [
        { id: "old-1", date: 1700000000000, text: "První záznam" },
      ],
    };

    const updateTask = vi.fn().mockImplementation(async (id, updater) => {
      const patch = updater(existingTask);
      existingTask.phases = patch.phases;
      return { ok: true };
    });

    const res = await recordConfirmedFollowupSent({
      taskId: "task-1",
      waitingFor: "Malone",
      canEditContent: true,
      confirm,
      updateTask,
      toast,
      idGenerator: () => "phase-new-1",
      now: () => 1765650000000,
    });

    expect(res.ok).toBe(true);
    expect(existingTask.phases).toEqual([
      { id: "old-1", date: 1700000000000, text: "První záznam" },
      {
        id: "phase-new-1",
        date: 1765650000000,
        text: `${FOLLOWUP_PHASE_PREFIX} (Malone)`,
      },
    ]);
    expect(typeof existingTask.phases[1].date).toBe("number");
    expect(toast).toHaveBeenCalledWith("Odeslání follow-upu zaznamenáno do průběhu", "success");
  });

  it("při opakovaném kliku během rozběhnuté akce zapíše nejvýše jednou", async () => {
    let resolveConfirm;
    const confirm = vi.fn().mockImplementation(() => new Promise((r) => { resolveConfirm = r; }));
    const updateTask = vi.fn().mockResolvedValue({ ok: true });
    const lockRef = { current: false };

    const p1 = recordConfirmedFollowupSent({
      taskId: "task-1",
      canEditContent: true,
      confirm,
      updateTask,
      lockRef,
    });
    const p2 = recordConfirmedFollowupSent({
      taskId: "task-1",
      canEditContent: true,
      confirm,
      updateTask,
      lockRef,
    });

    resolveConfirm(true);
    const [r1, r2] = await Promise.all([p1, p2]);

    expect(r1.ok).toBe(true);
    expect(r2).toEqual({ ok: false, reason: "in_flight" });
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(updateTask).toHaveBeenCalledTimes(1);
    expect(lockRef.current).toBe(false);
  });

  it("chrání proti přepnutí úkolu nebo zavření detailu během potvrzování", async () => {
    let stillActive = true;
    const confirm = vi.fn().mockImplementation(async () => {
      stillActive = false;
      return true;
    });
    const updateTask = vi.fn();
    const toast = vi.fn();

    const res = await recordConfirmedFollowupSent({
      taskId: "task-1",
      canEditContent: true,
      confirm,
      updateTask,
      isStillActive: () => stillActive,
      toast,
    });

    expect(res).toEqual({ ok: false, reason: "stale" });
    expect(updateTask).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });

  it("respektuje nedostatečná oprávnění (canEditContent = false)", async () => {
    const confirm = vi.fn();
    const updateTask = vi.fn();

    const res = await recordConfirmedFollowupSent({
      taskId: "task-1",
      canEditContent: false,
      confirm,
      updateTask,
    });

    expect(res).toEqual({ ok: false, reason: "forbidden" });
    expect(confirm).not.toHaveBeenCalled();
    expect(updateTask).not.toHaveBeenCalled();
  });

  it("při selhání persistence neoznámí falešný úspěch", async () => {
    const confirm = vi.fn().mockResolvedValueOnce(true);
    const updateTask = vi.fn().mockResolvedValueOnce({ ok: false, error: new Error("DB error") });
    const toast = vi.fn();

    const res = await recordConfirmedFollowupSent({
      taskId: "task-1",
      canEditContent: true,
      confirm,
      updateTask,
      toast,
    });

    expect(res.ok).toBe(false);
    expect(toast).not.toHaveBeenCalled();
  });
});
