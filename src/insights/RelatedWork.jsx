import { CheckCircle2, Circle, FileText, Layers } from "lucide-react";
import { useWorkspaceSearch } from "./useWorkspaceSearch.js";
import "./relatedWork.css";

export function RelatedWork({ app, task, open }) {
  const source = "task/" + task.id;
  const { rows, hits } = useWorkspaceSearch(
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
  if (!matches.length) return null;
  return (
    <details className="zr-work">
      <summary>
        <Layers size={16} />
        Související práce <span>{matches.length}</span>
      </summary>
      {["Otevřené", "Hotové", "Poznámky"].map((group) => {
        const list = matches.filter((r) => r.group === group);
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
      })}
    </details>
  );
}
