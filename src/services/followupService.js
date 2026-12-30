import { parseAiJsonResult } from "../utils/aiErrors.js";
import { checkOn } from "../communication/review.js";
import { getPragueDateKey } from "./taskStatsService.js";
import { reviewDay } from "../communication/replies.js";
import { uuid4 } from "../utils.js";

export const FOLLOWUP_CONFIRM_MESSAGE = "Už byla zpráva skutečně odeslána?";
export const FOLLOWUP_CONFIRM_LABEL = "Ano, odeslána";
export const FOLLOWUP_PHASE_PREFIX = "Odeslání follow-upu potvrzeno uživatelem";

export function formatFollowupClipboardText(draft) {
  if (!draft || typeof draft.body !== "string") return "";
  const body = draft.body.trim();
  if (!body) return "";
  const subject = typeof draft.subject === "string" ? draft.subject.trim() : "";
  return subject ? `Předmět: ${subject}\n\n${body}` : body;
}

export async function copyFollowupMessage({
  draft,
  clipboard = typeof navigator !== "undefined" ? navigator.clipboard : null,
  toast,
}) {
  const text = formatFollowupClipboardText(draft);
  if (!text) return { ok: false, reason: "empty" };

  if (!clipboard || typeof clipboard.writeText !== "function") {
    toast?.("Kopírování do schránky není v tomto prohlížeči dostupné.", "error");
    return { ok: false, reason: "unavailable" };
  }

  try {
    await clipboard.writeText(text);
    toast?.("Zpráva zkopírována do schránky", "success");
    return { ok: true };
  } catch (error) {
    toast?.("Nepodařilo se zkopírovat do schránky.", "error");
    return { ok: false, reason: "clipboard_error", error };
  }
}

export function buildFollowupSentPhaseEntry({
  waitingFor = "",
  id = uuid4(),
  now = () => Date.now(),
} = {}) {
  const context = typeof waitingFor === "string" ? waitingFor.trim() : "";
  return {
    id,
    date: now(),
    text: context ? `${FOLLOWUP_PHASE_PREFIX} (${context})` : FOLLOWUP_PHASE_PREFIX,
  };
}

export async function requestFollowupDraft({
  invokeFn,
  task,
  waitingFor = "",
  tone = "friendly",
  isStillActive = () => true,
  toast,
}) {
  if (!task || typeof invokeFn !== "function") {
    return { ok: false, reason: "invalid" };
  }

  const stamp = task.updatedAt || task.createdAt || Date.now();
  const daysWaiting = Math.max(0, Math.floor((Date.now() - stamp) / 86400000));
  const recentPhases = (task.phases || [])
    .slice(-5)
    .map((p) => String(p?.text || "").trim())
    .filter(Boolean);

  try {
    const { data, error } = await invokeFn("ai-task-assist", {
      body: {
        action: "followup_message",
        waitingFor: String(waitingFor || "").trim() || task.waitingFor || "",
        collaborators: task.collaborators || [],
        recentPhases,
        daysWaiting,
        tone,
        task: {
          title: task.title,
          description: task.description,
          dueDate: task.dueDate,
        },
      },
    });

    if (!isStillActive()) {
      return { ok: false, stale: true };
    }

    if (error || data?.error) {
      toast?.(data?.error || error?.message || "Nepodařilo se vygenerovat follow-up.", "error");
      return { ok: false, reason: "ai_error", error: error || data?.error };
    }

    const parsed = parseAiJsonResult(data?.result);
    if (!parsed || typeof parsed !== "object" || !parsed.body) {
      toast?.("AI vrátilo neplatný návrh zprávy.", "error");
      return { ok: false, reason: "invalid_response" };
    }

    return {
      ok: true,
      draft: {
        subject: typeof parsed.subject === "string" ? parsed.subject.trim() : "",
        body: String(parsed.body).trim(),
      },
    };
  } catch (error) {
    if (!isStillActive()) {
      return { ok: false, stale: true };
    }
    toast?.(error?.message || "Chyba při generování follow-upu", "error");
    return { ok: false, reason: "exception", error };
  }
}

export async function recordConfirmedFollowupSent({
  taskId,
  waitingFor = "",
  canEditContent = false,
  confirm,
  updateTask,
  isStillActive = () => true,
  toast,
  lockRef,
  idGenerator,
  now,
}) {
  if (!canEditContent) {
    return { ok: false, reason: "forbidden" };
  }
  if (!taskId || typeof confirm !== "function" || typeof updateTask !== "function") {
    return { ok: false, reason: "invalid" };
  }
  if (lockRef?.current) {
    return { ok: false, reason: "in_flight" };
  }

  if (lockRef) lockRef.current = true;
  try {
    const confirmed = await confirm(FOLLOWUP_CONFIRM_MESSAGE, {
      confirmLabel: FOLLOWUP_CONFIRM_LABEL,
      confirmColor: "var(--accent)",
    });

    if (!confirmed) {
      return { ok: false, reason: "cancelled" };
    }

    if (isStillActive && !isStillActive()) {
      return { ok: false, reason: "stale" };
    }

    const entry = buildFollowupSentPhaseEntry({
      waitingFor,
      id: typeof idGenerator === "function" ? idGenerator() : uuid4(),
      now,
    });

    const res = await updateTask(
      taskId,
      (latestTask) => ({
        ...(checkOn(latestTask) && checkOn(latestTask) <= getPragueDateKey(entry.date)
          ? {waitingContext:{...latestTask.waitingContext,checkOn:reviewDay("",getPragueDateKey(entry.date),2)}}
          : {}),
        phases: [
          ...(Array.isArray(latestTask?.phases) ? latestTask.phases : []),
          entry,
        ],
      }),
      { silent: true },
    );

    if (!res?.ok) {
      return { ok: false, reason: res?.reason || "persist_failed", error: res?.error };
    }

    if (isStillActive && !isStillActive()) {
      return { ok: true, entry, staleAfterSave: true };
    }

    toast?.("Odeslání follow-upu zaznamenáno do průběhu", "success");
    return { ok: true, entry };
  } finally {
    if (lockRef) lockRef.current = false;
  }
}
