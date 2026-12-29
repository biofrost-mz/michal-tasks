import { useState } from "react";
import { TaskTips } from "./TaskTips.jsx";
import { CheckCircle2, Circle, FileText, Layers } from "lucide-react";
import { useWorkspaceSearch } from "./useWorkspaceSearch.js";
import "./relatedWork.css";

export function RelatedWork({ app, task, open, ...actions }) {
  const [expanded, setExpanded] = useState(false);
  const source = "task/" + task.id;
  const { rows, hits, ready } = useWorkspaceSearch(
    app,
    task.title || "",
    "all",
    undefined,
    0,
    source,
  );
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const matches = (hits || []).flatMap((hit) => {
    const r = byKey.get(hit.key);
    if (
      !r ||
      r.key === source ||
      !["task", "note"].includes(r.type) ||
      hit.score < 0.18
    )
      return [];
    return [
      {
        ...r,
        reason: hit.reason,
        group:
          r.type === "note"
            ? "Poznámky"
            : r.status === "done"
              ? "Hotové"
              : "Otevřené",
      },
    ];
  });
  const active = ready && task.status !== "done" && app.userId && !app.demo;
  if (!active && !matches.length) return null;
  const renderMatches = (skip) =>
    ["Otevřené", "Hotové", "Poznámky"]
      .map((group) => {
        const list = matches.filter(
          (r) =>
            r.group === group && !(r.type === "task" && skip.includes(r.id)),
        );
        if (!list.length) return null;
        const Icon =
          group === "Poznámky"
            ? FileText
            : group === "Hotové"
              ? CheckCircle2
              : Circle;
        return (
          <section key={group}>
            <strong>{group}</strong>
            {list.map((r) => (
              <button type="button" key={r.key} onClick={() => open(r)}>
                <Icon size={16} />
                <span>
                  {r.title}
                  <small>{r.reason}</small>
                </span>
              </button>
            ))}
          </section>
        );
      })
      .filter(Boolean);
  return (
    <details
      className="zr-work"
      onToggle={(e) => setExpanded(e.currentTarget.open)}
    >
      <summary>
        <Layers size={16} />
        {active ? "Souvislosti a tipy" : "Související práce"}
        <span aria-hidden="true">{expanded ? "−" : "+"}</span>
      </summary>
      {expanded && active ? (
        <TaskTips
          key={JSON.stringify([app.userId, app.activeWorkspaceId, task.id])}
          app={app}
          task={task}
          open={open}
          rows={rows}
          {...actions}
        >
          {renderMatches}
        </TaskTips>
      ) : (
        renderMatches([])
      )}
    </details>
  );
}
