// Počítáme jen potvrzené vazby v aktuálním výběru. Štítek je důvod, nikoli nový podklad.
export function sharedSources(edges, space, allowed, tags, chosen, direct) {
  if (!space || !edges.length || !chosen.length) return [];
  const labels = new Map((tags || []).filter(t => !t.workspaceId || t.workspaceId === space)
    .map(t => [t.id, t.name]));
  const byItem = new Map();
  for (const e of edges) {
    if (e.workspace_id !== space) continue;
    const contact = e.relation === "linked_to";
    const item = contact ? e.target_kind + "/" + e.target_id : e.source_kind + "/" + e.source_id;
    const row = allowed.get(item);
    if (!row || !["task","note"].includes(row.type)) continue;
    const link = contact ? "contact/" + e.source_id : e.target_kind + "/" + e.target_id;
    let label, weight;
    if (contact && allowed.has(link)) {
      label = (e.source_kind === "company" ? "Firma " : "Kontakt ") + allowed.get(link).title;
      weight = 4;
    } else if (e.relation === "tagged" && labels.get(e.target_id)) {
      label = "#" + labels.get(e.target_id);
      weight = 2;
    } else if (e.relation === "belongs_to" && allowed.has(link)) {
      label = "Projekt " + allowed.get(link).title;
      weight = 1;
    } else continue;
    if (!byItem.has(item)) byItem.set(item, new Map());
    byItem.get(item).set(link, { label, weight });
  }
  const skip = new Set([...chosen.map(r => r.key), ...direct.map(r => r.row.key)]);
  const best = new Map();
  for (const root of chosen) {
    const links = byItem.get(root.key);
    if (!links || links.size < 2) continue;
    for (const [key, other] of byItem) {
      if (skip.has(key)) continue;
      const common = [];
      for (const [id, info] of links) if (other.has(id)) common.push(info);
      if (common.length < 2) continue;
      common.sort((a,b) => b.weight - a.weight);
      const score = common.reduce((n, item) => n + item.weight, 0);
      if (best.has(key) && best.get(key).score >= score) continue;
      const why = common.slice(0, 3).map(x => x.label).join(" · ");
      best.set(key, { row: allowed.get(key), score, reason: why + " · Společné s „" + root.title + "“" });
    }
  }
  return [...best.values()].sort((a,b) => b.score - a.score ||
    Number(a.row.status === "done") - Number(b.row.status === "done") ||
    (b.row.updated || 0) - (a.row.updated || 0) || a.row.key.localeCompare(b.row.key)).slice(0, 3);
}
