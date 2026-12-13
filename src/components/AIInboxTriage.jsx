import React, { useEffect, useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { useToast } from "./Toast.jsx";
import Icon from "./Icon.jsx";
import { supabase } from "../supabase.js";
import { formatDateKey } from "../locale.js";
import { startOfToday } from "../utils.js";
import { parseAiJsonResult } from "../utils/aiErrors.js";

const PRIORITY_LABELS = {
  high: { label: "Vysoká", color: "#ef4444" },
  medium: { label: "Střední", color: "#f59e0b" },
  low: { label: "Nízká", color: "#22c55e" },
};
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export default function AIInboxTriage({ onClose }) {
  const { tasks, projects, tags, updateTask } = useApp();
  const toast = useToast();

  const [loading, setLoading] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [hasAnalyzed, setHasAnalyzed] = useState(false);

  const candidates = useMemo(() => (
    tasks
      .filter((t) => t.status !== "done" && t.status !== "deleted" && (!t.projectId || !t.priority))
      .slice(0, 15)
  ), [tasks]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const handleAnalyze = async () => {
    if (!candidates.length || loading) return;
    setLoading(true);
    try {
      const todayDate = formatDateKey(startOfToday());
      const activeProjects = projects.filter((p) => p.status !== "deleted");
      const { data, error } = await supabase.functions.invoke("ai-task-assist", {
        body: {
          action: "triage_inbox",
          todayDate,
          availableProjects: activeProjects.map((p) => p.name),
          availableTags: tags.map((tg) => tg.name),
          tasks: candidates.map((t) => ({
            id: t.id,
            title: t.title,
            description: (t.description || "").slice(0, 400),
            dueDate: t.dueDate || "",
            priority: t.priority || "",
            hasProject: Boolean(t.projectId),
          })),
        },
      });

      if (error || data?.error) {
        toast(data?.error || error?.message || "Nepodařilo se načíst AI roztřídění.", "error");
        return;
      }

      const parsed = parseAiJsonResult(data?.result);
      if (!Array.isArray(parsed)) {
        toast("AI vrátilo neplatný formát návrhů.", "error");
        return;
      }

      const taskMap = new Map(candidates.map((t) => [t.id, t]));
      const projByName = new Map(activeProjects.map((p) => [p.name.trim().toLowerCase(), p]));
      const tagByName = new Map(tags.map((tg) => [tg.name.trim().toLowerCase(), tg]));

      const mapped = parsed.map((row) => {
        const orig = taskMap.get(row?.id);
        if (!orig) return null;

        const patch = {};
        const badges = [];

        if (!orig.projectId && typeof row?.suggestedProject === "string" && row.suggestedProject.trim()) {
          const matchedProj = projByName.get(row.suggestedProject.trim().toLowerCase());
          if (matchedProj) {
            patch.projectId = matchedProj.id;
            badges.push({ label: matchedProj.name, color: matchedProj.color || "var(--accent)" });
          }
        }

        if (!orig.priority && typeof row?.priority === "string") {
          const prio = row.priority.trim().toLowerCase();
          if (PRIORITY_LABELS[prio]) {
            patch.priority = prio;
            badges.push({ label: `Priorita: ${PRIORITY_LABELS[prio].label}`, color: PRIORITY_LABELS[prio].color });
          }
        }

        if (!orig.dueDate && typeof row?.dueDate === "string" && DATE_RE.test(row.dueDate.trim())) {
          const due = row.dueDate.trim();
          patch.dueDate = due;
          badges.push({ label: `Termín: ${due}`, color: "var(--accent)" });
        }

        if (Array.isArray(row?.suggestedTags) && row.suggestedTags.length > 0) {
          const existingTags = Array.isArray(orig.tagIds) ? orig.tagIds : [];
          const addedTags = [];
          for (const rawTag of row.suggestedTags) {
            const matched = tagByName.get(String(rawTag || "").trim().toLowerCase());
            if (matched && !existingTags.includes(matched.id) && !addedTags.some((a) => a.id === matched.id)) {
              addedTags.push(matched);
            }
          }
          if (addedTags.length > 0) {
            patch.tagIds = [...existingTags, ...addedTags.map((a) => a.id)];
            addedTags.forEach((tg) => badges.push({ label: `#${tg.name}`, color: tg.color || "var(--text-2)" }));
          }
        }

        return {
          id: orig.id,
          title: orig.title || "Bez názvu",
          reason: typeof row?.reason === "string" ? row.reason.trim() : "",
          patch,
          badges,
          hasChanges: Object.keys(patch).length > 0,
        };
      }).filter(Boolean);

      setSuggestions(mapped);
      setSelectedIds(new Set(mapped.filter((m) => m.hasChanges).map((m) => m.id)));
      setHasAnalyzed(true);
    } catch (err) {
      toast(err?.message || "Chyba při AI analýze", "error");
    } finally {
      setLoading(false);
    }
  };

  const toggleSelect = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const actionableSelected = suggestions.filter((s) => s.hasChanges && selectedIds.has(s.id));

  const handleApply = () => {
    if (!actionableSelected.length) return;
    actionableSelected.forEach((item) => {
      updateTask(item.id, item.patch);
    });
    toast(`Roztříděno ${actionableSelected.length} úkolů`, "success");
    onClose?.();
  };

  return (
    <div
      onClick={(e) => { if (e.target === e.currentTarget) onClose?.(); }}
      style={{
        position: "fixed", inset: 0, zIndex: 900,
        background: "rgba(0,0,0,0.65)", backdropFilter: "blur(6px)",
        display: "flex", alignItems: "center", justifyContent: "center", padding: 16,
      }}
    >
      <div
        className="pop"
        style={{
          background: "var(--bg-2)", border: "1px solid var(--border)",
          borderRadius: 16, width: "100%", maxWidth: 640, maxHeight: "88vh",
          display: "flex", flexDirection: "column",
          boxShadow: "0 24px 64px rgba(0,0,0,0.5)", overflow: "hidden",
        }}
      >
        <div style={{
          padding: "20px 24px 16px", borderBottom: "1px solid var(--border-soft)",
          display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexShrink: 0,
        }}>
          <div>
            <div style={{ fontSize: 19, fontWeight: 800, color: "var(--text)", marginBottom: 4, display: "flex", alignItems: "center", gap: 8 }}>
              <Icon name="sparkles" size={18} color="var(--accent)" />
              AI roztřídění Inboxu
            </div>
            <div style={{ fontSize: 13, color: "var(--text-3)", lineHeight: 1.5 }}>
              {candidates.length === 0
                ? "Všechny aktivní úkoly mají přiřazený projekt i prioritu."
                : `${candidates.length} úkolů bez projektu nebo priority připraveno k automatickému návrhu.`}
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0, marginLeft: 12 }}>
            {candidates.length > 0 && (
              <button
                type="button"
                className="btn primary"
                onClick={handleAnalyze}
                disabled={loading}
                style={{ fontSize: 12 }}
              >
                {loading ? "Analyzuji…" : `Analyzovat pomocí AI (${candidates.length} úkolů)`}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              style={{
                background: "var(--input)", border: "1px solid var(--border)", borderRadius: 8,
                width: 32, height: 32, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer",
              }}
            >
              <Icon name="x" size={15} color="var(--text-2)" />
            </button>
          </div>
        </div>

        <div style={{ overflowY: "auto", flex: 1, padding: "12px 20px" }}>
          {candidates.length === 0 ? (
            <div style={{ textAlign: "center", padding: "36px 0", color: "var(--text-3)" }}>
              <div style={{ fontSize: 15, fontWeight: 600, color: "var(--text-2)" }}>Všechny úkoly jsou už roztříděné</div>
              <div style={{ fontSize: 13, marginTop: 6 }}>Není potřeba nic doplňovat.</div>
            </div>
          ) : !hasAnalyzed ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {candidates.map((t) => (
                <div key={t.id} style={{
                  padding: "10px 12px", borderRadius: 10, border: "1px solid var(--border-soft)",
                  background: "var(--input)", fontSize: 13, color: "var(--text)",
                  display: "flex", justifyContent: "space-between", gap: 10,
                }}>
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.title || "Bez názvu"}</span>
                  <span style={{ fontSize: 11, color: "var(--text-3)", flexShrink: 0 }}>
                    {!t.projectId && !t.priority ? "chybí projekt + priorita" : !t.projectId ? "chybí projekt" : "chybí priorita"}
                  </span>
                </div>
              ))}
            </div>
          ) : suggestions.length === 0 ? (
            <div style={{ textAlign: "center", padding: "32px 0", color: "var(--text-3)", fontSize: 13 }}>
              AI nevrátilo žádné konkrétní návrhy změn.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {suggestions.map((item) => {
                const checked = item.hasChanges && selectedIds.has(item.id);
                return (
                  <label
                    key={item.id}
                    style={{
                      display: "flex", alignItems: "flex-start", gap: 10,
                      padding: "10px 12px", borderRadius: 10,
                      border: `1px solid ${checked ? "var(--accent)" : "var(--border-soft)"}`,
                      background: "var(--input)",
                      cursor: item.hasChanges ? "pointer" : "default",
                      opacity: item.hasChanges ? 1 : 0.65,
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!item.hasChanges}
                      onChange={() => toggleSelect(item.id)}
                      style={{ marginTop: 3 }}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 600, color: "var(--text)" }}>{item.title}</div>
                      {item.badges.length > 0 ? (
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 5 }}>
                          {item.badges.map((b, idx) => (
                            <span
                              key={idx}
                              style={{
                                padding: "2px 8px", borderRadius: 999, fontSize: 11, fontWeight: 600,
                                background: "var(--bg-2)", border: "1px solid var(--border)", color: b.color,
                              }}
                            >
                              {b.label}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <div style={{ fontSize: 11.5, color: "var(--text-3)", marginTop: 4 }}>Žádné nové doplnění</div>
                      )}
                      {item.reason && (
                        <div style={{ fontSize: 12, color: "var(--text-2)", marginTop: 5 }}>{item.reason}</div>
                      )}
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        <div style={{
          padding: "12px 24px", borderTop: "1px solid var(--border-soft)",
          display: "flex", gap: 8, justifyContent: "flex-end", flexShrink: 0,
        }}>
          <button type="button" className="btn" onClick={onClose}>Zavřít</button>
          {hasAnalyzed && actionableSelected.length > 0 && (
            <button type="button" className="btn primary" onClick={handleApply}>
              Použít vybrané ({actionableSelected.length})
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
