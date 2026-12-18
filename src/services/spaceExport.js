export function spaceExport(
  { tasks, projects, notes, tags, quickTodos },
  active,
  format,
  projectId = "",
  exportedAt = new Date().toISOString(),
) {
  const wsName = active?.name || "workspace";
  const slug =
    wsName
      .toLowerCase()
      .replace(/[^a-z0-9]+/gi, "-")
      .replace(/^-|-$/g, "") || "zentero";
  const stamp = exportedAt.slice(0, 10);
  const activeTasks = (tasks || []).filter(
    (t) => t.status !== "deleted" && (!projectId || t.projectId === projectId),
  );
  const activeProjects = (projects || []).filter(
    (p) => p.status !== "deleted" && (!projectId || p.id === projectId),
  );
  const activeNotes = (notes || []).filter(
    (n) =>
      n.status !== "deleted" &&
      (!projectId || n.primaryProjectId === projectId),
  );

  let content = "";
  let mime = "application/json;charset=utf-8";
  let ext = "json";

  if (format === "json") {
    content = JSON.stringify(
      {
        exportedAt,
        workspace: { id: active.id, name: wsName },
        projects: activeProjects,
        tasks: activeTasks,
        notes: activeNotes,
        ...(projectId
          ? {}
          : { tags: tags || [], quickTodos: quickTodos || [] }),
      },
      null,
      2,
    );
  } else {
    mime = "text/markdown;charset=utf-8";
    ext = "md";
    const projMap = new Map(activeProjects.map((p) => [p.id, p.name]));
    const lines = [`# ${wsName} — Export (${stamp})`, "", "## Projekty"];
    activeProjects.forEach((p) => lines.push(`- **${p.name}** (${p.status})`));
    lines.push("", "## Úkoly");
    activeTasks.forEach((t) => {
      const mark = t.status === "done" ? "x" : " ";
      const proj = t.projectId
        ? ` [${projMap.get(t.projectId) || "Projekt"}]`
        : "";
      const due = t.dueDate ? ` · termín ${t.dueDate}` : "";
      const prio = t.priority ? ` · ${t.priority}` : "";
      lines.push(
        `- [${mark}] **${t.title || "Bez názvu"}**${proj}${due}${prio}`,
      );
      if (t.description)
        lines.push(`  > ${t.description.replace(/\n+/g, " ").slice(0, 300)}`);
      if (Array.isArray(t.subtasks)) {
        t.subtasks.forEach((s) =>
          lines.push(`  - [${s.done ? "x" : " "}] ${s.text || s.title || ""}`),
        );
      }
    });
    lines.push("", "## Poznámky");
    activeNotes.forEach((n) => {
      lines.push(`### ${n.title || "Bez názvu"}`, "", n.content || "", "");
    });
    content = lines.join("\n");
  }

  const counts = {
    Projekty: activeProjects.length,
    Úkoly: activeTasks.length,
    Poznámky: activeNotes.length,
  };
  if (!projectId && format === "json")
    Object.assign(counts, {
      Štítky: tags?.length || 0,
      "Rychlé úkoly": quickTodos?.length || 0,
    });
  return {
    counts,
    content,
    mime,
    ext,
    filename: `${slug}-${projectId ? "projekt" : "export"}-${stamp}.${ext}`,
  };
}
export function downloadExport({ content, mime, filename }) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
