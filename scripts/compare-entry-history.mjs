import { execFileSync, spawnSync } from "node:child_process";
import { defaults } from "../src/context/workspacePreferences.js";
import * as current from "../src/components/quickadd/suggestions.js";

const dump = process.argv[2];
if (!dump) throw new Error("Zadej cestu k soukromé záloze databáze.");
const baselinePath = "src/components/quickadd/suggestions.js";
const baselineSource = execFileSync(
  "git",
  ["show", "00b1746:" + baselinePath],
  { encoding: "utf8" },
).replace(
  /from "(\.\.[^"]+)";/g,
  (_, path) =>
    'from "' +
    new URL(path, new URL("../" + baselinePath, import.meta.url)).href +
    '";',
);
const baseline = await import(
  "data:text/javascript;base64," +
    Buffer.from(baselineSource).toString("base64")
);

const restore = spawnSync(
  process.env.PG_RESTORE || "pg_restore",
  [
    "-a",
    "-f",
    "-",
    "-n",
    "public",
    "-t",
    "tasks",
    "-t",
    "projects",
    "-t",
    "tags",
    "-t",
    "task_tags",
    dump,
  ],
  {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "ignore"],
  },
);
if (restore.status !== 0) {
  throw new Error(
    "Zálohu se nepodařilo načíst. Ověř cestu a dostupnost pg_restore.",
  );
}
const tables = {};
const copy = { n: "\n", t: "\t", r: "\r", "\\": "\\" };
for (const [, table, names, data] of restore.stdout.matchAll(
  /^COPY public\.(\w+) \(([^\n]+)\) FROM stdin;\n([\s\S]*?)^\\\.$/gm,
)) {
  const keys = names.replaceAll('"', "").split(", ");
  tables[table] = data
    .split("\n")
    .filter(Boolean)
    .map((line) =>
      Object.fromEntries(
        line
          .split("\t")
          .map((value, i) => [
            keys[i],
            value === "\\N"
              ? null
              : value.replace(/\\([ntr\\])/g, (_, char) => copy[char]),
          ]),
      ),
    );
}

const tagIds = new Map();
for (const link of tables.task_tags) {
  if (!tagIds.has(link.task_id)) tagIds.set(link.task_id, []);
  tagIds.get(link.task_id).push(link.tag_id);
}
const tasks = tables.tasks
  .filter(
    (t) =>
      t.status !== "deleted" &&
      t.title?.trim() &&
      t.workspace_id &&
      t.created_at,
  )
  .map((t) => ({
    id: t.id,
    title: t.title,
    projectId: t.project_id,
    tagIds: tagIds.get(t.id) || [],
    status: t.status,
    workspaceId: t.workspace_id,
    createdBy: t.created_by || t.owner,
    createdAt: Date.parse(t.created_at),
  }))
  .sort((a, b) => a.createdAt - b.createdAt);
const scoped = (table, workspace, time) =>
  table
    .filter(
      (row) =>
        row.workspace_id === workspace && Date.parse(row.created_at) <= time,
    )
    .map((row) => ({
      id: row.id,
      name: row.name,
      workspaceId: workspace,
      status: row.status,
    }));
const scores = [baseline, current].map(() => ({
  projectShown: 0,
  projectCorrect: 0,
  tagShown: 0,
  tagCorrect: 0,
}));
const differences = {
  restoredProjects: 0,
  addedWrongProjects: 0,
  additionalCorrectTags: 0,
  additionalWrongTags: 0,
};
let evaluated = 0,
  withProject = 0,
  withTags = 0;
for (const t of tasks) {
  if (!t.createdBy) continue;
  const earlier = tasks.filter(
    (task) =>
      task.workspaceId === t.workspaceId && task.createdAt < t.createdAt,
  );
  if (!earlier.some((task) => task.createdBy === t.createdBy)) continue;
  const projects = scoped(tables.projects, t.workspaceId, t.createdAt);
  if (
    t.projectId &&
    !projects.some((p) => p.status === "active" && p.id === t.projectId)
  )
    continue;
  const tags = scoped(tables.tags, t.workspaceId, t.createdAt);
  const targetTags = new Set(
    t.tagIds.filter((id) => tags.some((tag) => tag.id === id)),
  );
  evaluated++;
  if (t.projectId) withProject++;
  if (targetTags.size) withTags++;
  const [before, after] = [baseline, current].map((model, i) => {
    const index = model.entryIndex(
      earlier,
      projects,
      tags,
      t.createdBy,
      t.workspaceId,
    );
    const result = model.suggest(index, defaults, { title: t.title });
    const project = result?.project?.id;
    const predictedTags = (result?.tags || []).map((tag) => tag.id);
    scores[i].projectShown += Number(Boolean(project));
    scores[i].projectCorrect += Number(
      Boolean(project) && project === t.projectId,
    );
    scores[i].tagShown += predictedTags.length;
    scores[i].tagCorrect += predictedTags.filter((id) =>
      targetTags.has(id),
    ).length;
    return { project, predictedTags };
  });
  if (after.project && !before.project)
    differences[
      after.project === t.projectId ? "restoredProjects" : "addedWrongProjects"
    ]++;
  for (const id of after.predictedTags.filter(
    (id) => !before.predictedTags.includes(id),
  )) {
    differences[
      targetTags.has(id) ? "additionalCorrectTags" : "additionalWrongTags"
    ]++;
  }
}
console.log(
  JSON.stringify(
    {
      evaluated,
      withProject,
      withTags,
      baseline: scores[0],
      candidate: scores[1],
      differences,
    },
    null,
    2,
  ),
);
