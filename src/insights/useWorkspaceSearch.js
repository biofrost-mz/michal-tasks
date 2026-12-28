import { score } from "../navigation/search.js";
import { useMemo } from "react";
import { useSpaceSettings } from "../context/workspacePreferences.js";
import { contextSources } from "./context.js";
import { relationships } from "./intelligence.js";
import { useVectorHits } from "./useVectorHits.js";

const empty = [],
  graph = { before: new Map(), after: new Map() };
export function useWorkspaceSearch(
  app,
  query,
  scope,
  entries = empty,
  attempt = 0,
  source = null,
) {
  const { activeWorkspaceId, userId, projects, tasks, notes } = app;
  const { value, unreadable } = useSpaceSettings(userId, activeWorkspaceId);
  const enabled = !!(
    activeWorkspaceId &&
    value.features.ai &&
    !unreadable &&
    query.length >= 3 &&
    ["all", "project", "task", "person", "note"].includes(scope)
  );
  const rows = useMemo(() => {
    if (!enabled) return empty;
    const allowed = contextSources(
      {
        activeWorkspaceId,
        projects: projects || [],
        tasks: tasks || [],
        notes,
      },
      value,
      "workspace",
      null,
      entries,
      graph,
    );
    if (source && !allowed.some((r) => r.key === source)) return empty;
    return allowed;
  }, [
    enabled,
    activeWorkspaceId,
    projects,
    tasks,
    notes,
    value,
    entries,
    source,
  ]);
  const links = useMemo(
    () => relationships(rows, entries, graph),
    [rows, entries],
  );
  const ready = enabled && !!rows.length;
  const result = useVectorHits(
    rows,
    empty,
    entries,
    links,
    query.slice(0, 300),
    scope === "person" ? "contact" : scope,
    ready,
    ready ? attempt : 0,
    userId && !app.demo ? JSON.stringify([userId, activeWorkspaceId]) : null,
  );
  return { ...result, rows, ready };
}

export function additionalMatches(search, items, local) {
  const known = new Set(
    local.groups.flatMap((g) => g.items.map((i) => i.kind + "/" + i.id)),
  );
  const byKey = new Map(items.map((i) => [i.kind + "/" + i.id, i]));
  for (const row of search.rows)
    if (row.type === "contact")
      byKey.set(row.key, {
        kind: "person",
        directory: true,
        title: row.title,
        id: row.id,
      });
  return (search.deeper || search.hits || [])
    .flatMap(({ key, reason }) => {
      const item = byKey.get(key);
      // Even if only the first six direct matches are visible, their group
      // already counts the rest. Never count them again as extra results.
      const direct =
        item &&
        !item.directory &&
        local.q &&
        score(item.title, local.q, [item.meta, item.extra].join(" ")) >
          (item.done ? 15 : 0);
      return !item || direct || known.has(item.kind + "/" + item.id)
        ? []
        : [{ ...item, meta: [reason, item.meta].filter(Boolean).join(" · ") }];
    })
    .slice(0, 12);
}
