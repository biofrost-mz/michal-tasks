export function taskGraph(tasks, edges) {
  const byId = new Map(
    tasks.filter((t) => t.status !== "deleted").map((t) => [t.id, t]),
  );
  const before = new Map(),
    after = new Map(),
    blocked = new Set(),
    ready = new Set();
  for (const { task_id: id, prerequisite_id: prior } of edges) {
    if (!byId.has(id) || !byId.has(prior)) continue;
    if (!before.has(id)) before.set(id, []);
    if (!after.has(prior)) after.set(prior, []);
    before.get(id).push(byId.get(prior));
    after.get(prior).push(byId.get(id));
    if (byId.get(id).status !== "done" && byId.get(prior).status !== "done")
      blocked.add(id);
  }
  for (const id of before.keys())
    if (!blocked.has(id) && byId.get(id).status === "todo") ready.add(id);
  function excluded(id) {
    const seen = new Set(),
      todo = [id];
    while (todo.length) {
      const current = todo.pop();
      if (seen.has(current)) continue;
      seen.add(current);
      for (const t of after.get(current) || []) todo.push(t.id);
    }
    for (const t of before.get(id) || []) seen.add(t.id);
    return seen;
  }
  return { before, after, blocked, ready, excluded };
}
