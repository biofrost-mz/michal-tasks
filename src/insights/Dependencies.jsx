import { useEffect, useState, useMemo } from "react";
import { Link2, X } from "lucide-react";
import { readEdges, writeEdge } from "../services/dependencies.js";
import { taskGraph } from "./graph.js";
import "./insights.css";

export function useGraph(app,shared) {
  const space = app.activeWorkspaceId;
  const [state, set] = useState(null);
  const enabled = !shared && space && app.userId && !app.demo;
  useEffect(() => {
    if (!enabled) return;
    let generation = 0;
    function load() {
      const n = ++generation;
      readEdges(space)
        .then((edges) => {
          if (n === generation) set({ space, edges });
        })
        .catch(() => {
          if (n === generation)
            set((old) => ({
              space,
              error: true,
              edges: old?.space === space ? old.edges : [],
            }));
        });
    }
    load();
    const events = ["focus", "online", "zentero:edges"];
    events.forEach((e) => window.addEventListener(e, load));
    const timer = setInterval(() => {
      if (!document.hidden) load();
    }, 60000);
    return () => {
      generation++;
      clearInterval(timer);
      events.forEach((e) => window.removeEventListener(e, load));
    };
  }, [enabled, space]);
  return useMemo(
    () => shared || ({
      ...taskGraph(
        app.tasks || [],
        state?.space === space ? state?.edges || [] : [],
      ),
      error: state?.space === space && state?.error,
      loaded: !!enabled && state?.space === space,
    }),
    [app.tasks, state, space, enabled,shared],
  );
}

export function Dependencies({ app, task, graph:shared }) {
  const graph = useGraph(app,shared);
  const [busy, setBusy] = useState(false),
    [error, warn] = useState("");
  const prior = graph.before.get(task.id) || [],
    next = graph.after.get(task.id) || [];
  const skip = graph.excluded(task.id);
  const save = async (id, remove) => {
    setBusy(true);
    warn("");
    try {
      await writeEdge(app.activeWorkspaceId, task.id, id, remove);
    } catch (e) {
      warn(
        e.message?.includes("cycle")
          ? "Tím by vznikl kruh."
          : "Vazbu se nepodařilo uložit. Zkus to znovu.",
      );
    } finally {
      setBusy(false);
    }
  };
  if (!graph.loaded) return null;
  return (
    <details className="zi-panel">
      <summary>
        <Link2 size={16} />{" "}
        {graph.blocked.has(task.id)
          ? "Blokováno · " + prior.filter((t) => t.status !== "done").length
          : graph.ready.has(task.id)
            ? "Připraveno k řešení"
            : "Návaznosti úkolu"}
      </summary>
      {graph.error && <small>Vazby se nepodařilo načíst.</small>}
      {error && <small role="alert">{error}</small>}
      {[...prior, ...next].map((t) => (
        <div key={t.id} className="zi-line">
          <button onClick={() => app.setTaskDetail(t.id)}>
            {prior.includes(t)
              ? t.status === "done"
                ? "✓ Splněno"
                : "Nejdřív"
              : "Potom"}{" "}
            · {t.title}
          </button>
          {prior.includes(t) && app.canEditContent && (
            <button
              disabled={busy}
              aria-label={"Odpojit " + t.title}
              onClick={() => save(t.id, true)}
            >
              <X size={15} />
            </button>
          )}
        </div>
      ))}
      {app.canEditContent && !graph.error && (
        <select
          aria-label="Přidat předchozí úkol"
          disabled={busy}
          value=""
          onChange={(e) => save(e.target.value, false)}
        >
          <option value="" disabled>
            Nejdřív musím dokončit…
          </option>
          {app.tasks
            .filter(
              (t) => !skip.has(t.id) && !["deleted", "done"].includes(t.status),
            )
            .map((t) => (
              <option key={t.id} value={t.id}>
                {[app.projects.find((p) => p.id === t.projectId)?.name, t.title]
                  .filter(Boolean)
                  .join(" · ")}
              </option>
            ))}
        </select>
      )}
    </details>
  );
}
