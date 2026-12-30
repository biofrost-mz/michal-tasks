import { checkOn } from "../communication/review.js";
import { useAssistantDay } from "./useAssistantDay.js";
import { useState } from "react";
import { Mail } from "lucide-react";
import { allowed } from "../context/workspacePreferences.js";
import { invokeAiFunction } from "../services/aiService.js";
import {
  requestFollowupDraft,
  formatFollowupClipboardText,
  FOLLOWUP_PHASE_PREFIX,
} from "../services/followupService.js";
import { useToast } from "../components/Toast.jsx";

export function GroupMessage({ group, app, settings }) {
  const [picked, set] = useState([]),
    [draft, write] = useState(""),
    [busy, wait] = useState(false);
  const toast = useToast();
  const today = useAssistantDay();
  if (
    !app.canEditContent ||
    !settings?.ai ||
    group.tasks.length < 2 ||
    group.label === "Bez upřesnění"
  )
    return null;
  const eligible = group.tasks.filter((t) =>
    allowed(settings, "follow", t.projectId) && (!checkOn(t) || checkOn(t) <= today),
  );
  if (!eligible.length) return null;
  const selected = eligible.filter((t) => picked.includes(t.id));
  const project = (t) => app.projects.find((p) => p.id === t.projectId)?.name;
  const lines = selected
    .map((t) => [project(t), t.title, t.dueDate].filter(Boolean).join(" · "))
    .join("\n");
  const latest = Math.max(
    0,
    ...group.tasks.flatMap((t) =>
      (t.phases || [])
        .filter((p) => p.text?.startsWith(FOLLOWUP_PHASE_PREFIX))
        .map((p) => +new Date(p.date) || 0),
    ),
  );
  async function generate() {
    wait(true);
    try {
      const res = await requestFollowupDraft({
        invokeFn: invokeAiFunction,
        toast,
        waitingFor: group.label,
        task: {
          title: "Společné připomenutí všech vybraných bodů",
          description: lines,
        },
      });
      if (res.ok) write(formatFollowupClipboardText(res.draft));
    } finally {
      wait(false);
    }
  }
  return (
    <details className="zi-panel">
      <summary>
        <Mail size={16} /> Společná zpráva · {group.tasks.length}
      </summary>
      <small>
        Projektů ·{" "}
        {new Set(group.tasks.map((t) => t.projectId).filter(Boolean)).size}
        {latest
          ? " · Připomenuto " + new Date(latest).toLocaleDateString("cs-CZ")
          : ""}
      </small>
      <small>
        AI dostane jméno, vybrané názvy úkolů, projekty a termíny. Zprávu si
        před odesláním zkontroluj.
      </small>
      {eligible.length !== group.tasks.length && (
        <small>Body s vypnutou AI nebo budoucí kontrolou jsou vynechané.</small>
      )}
      {eligible.map((t) => (
        <label key={t.id} className="zi-line">
          <input
            type="checkbox"
            disabled={busy}
            checked={picked.includes(t.id)}
            onChange={(e) => {
              set(
                e.target.checked
                  ? [...picked, t.id]
                  : picked.filter((id) => id !== t.id),
              );
              write("");
            }}
          />
          {t.title}
        </label>
      ))}
      <button
        disabled={busy || !selected.length || lines.length > 600}
        onClick={generate}
      >
        {busy ? "Připravuji…" : "Připravit návrh · " + selected.length}
      </button>
      {lines.length > 600 && <small>Vyber méně bodů.</small>}
      {draft && (
        <>
          <textarea
            aria-label="Návrh zprávy"
            rows={8}
            value={draft}
            onChange={(e) => write(e.target.value)}
          />
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(draft);
                toast("Zkopírováno", "success");
              } catch {
                toast("Vyber a zkopíruj text ručně.", "warning");
              }
            }}
          >
            Kopírovat zprávu
          </button>
        </>
      )}
    </details>
  );
}
