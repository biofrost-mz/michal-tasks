// Živé ověření správy týmu: admin vs. admin, odebrání člena s předáním úkolů
// a odvolání osobního tokenu znt_* (inbox-webhook). Jen testovací účty A/B/C.
// Spuštění: SUPABASE_ANON_KEY=… SUPABASE_SERVICE_ROLE_KEY=… node scripts/rls-live/check-team.mjs
import {
  TEST_USERS, URL, admin, as, ensureTestWorkspace, ensureUser, setMember, signIn,
} from "./lib.mjs";

const results = [];
const check = (name, ok, detail = "") => results.push({ name, ok: Boolean(ok), detail });
const rows = (r) => (Array.isArray(r.data) ? r.data : []);

const userA = await ensureUser(TEST_USERS.a, "Test A (owner)");
const userB = await ensureUser(TEST_USERS.b, "Test B");
const userC = await ensureUser(TEST_USERS.c, "Test C");
const wsId = await ensureTestWorkspace(userA.id);
const A = as(await signIn(TEST_USERS.a));
const B = as(await signIn(TEST_USERS.b));
const C = as(await signIn(TEST_USERS.c));

const roleOf = async (userId) => {
  const r = await admin(`/rest/v1/workspace_members?select=role&workspace_id=eq.${wsId}&user_id=eq.${userId}`);
  return r.data?.[0]?.role ?? null;
};
const patchRole = (client, userId, role) => client.rest(
  `workspace_members?workspace_id=eq.${wsId}&user_id=eq.${userId}`,
  { method: "PATCH", body: { role } },
);
const removeMember = (client, userId) => client.rest(
  `workspace_members?workspace_id=eq.${wsId}&user_id=eq.${userId}`,
  { method: "DELETE" },
);
async function webhook(token, title) {
  const res = await fetch(`${URL}/functions/v1/inbox-webhook`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": token },
    body: JSON.stringify({ title }),
  });
  return res.status;
}

try {
  // ── Admin vs. admin ─────────────────────────────────────────────────────
  await setMember(wsId, userB.id, "admin");
  await setMember(wsId, userC.id, "admin");
  await patchRole(B, userC.id, "member");
  check("admin nesmí změnit roli jiného správce", (await roleOf(userC.id)) === "admin");
  await removeMember(B, userC.id);
  check("admin nesmí odebrat jiného správce", (await roleOf(userC.id)) === "admin");
  await patchRole(A, userC.id, "member");
  check("owner smí změnit roli správce", (await roleOf(userC.id)) === "member");
  await patchRole(B, userC.id, "admin");
  check("admin nesmí povýšit člena na správce", (await roleOf(userC.id)) === "member");
  await patchRole(B, userC.id, "viewer");
  check("admin smí změnit roli člena", (await roleOf(userC.id)) === "viewer");
  await removeMember(B, userC.id);
  check("admin smí odebrat člena", (await roleOf(userC.id)) === null);
  await setMember(wsId, userC.id, "member");
  await removeMember(C, userA.id);
  check("člen nesmí odebrat vlastníka", (await roleOf(userA.id)) === "owner");

  // ── Odebrání člena s předáním otevřených úkolů (tok applyTeamChange) ────
  const ids = { open1: crypto.randomUUID(), open2: crypto.randomUUID(), done: crypto.randomUUID() };
  for (const [key, id] of Object.entries(ids)) {
    await A.rest("tasks", {
      method: "POST",
      body: {
        id, owner: userA.id, workspace_id: wsId, title: `Předání ${key}`,
        status: key === "done" ? "done" : "todo", assignee_user_id: userC.id,
      },
    });
  }
  const openOf = async (client, userId) => rows(await client.rest(
    `tasks?select=id&workspace_id=eq.${wsId}&assignee_user_id=eq.${userId}&status=neq.done&status=neq.deleted`,
  ));
  check("kontrola otevřených úkolů najde úkoly člena", (await openOf(A, userC.id)).length === 2);
  for (const id of [ids.open1, ids.open2]) {
    await A.rest(`tasks?id=eq.${id}`, { method: "PATCH", body: { assignee_user_id: userB.id } });
  }
  check("po předání nemá člen otevřené úkoly", (await openOf(A, userC.id)).length === 0);
  check("nový řešitel vidí předané úkoly", (await openOf(B, userB.id)).length === 2);
  await removeMember(A, userC.id);
  check("owner odebere člena po předání", (await roleOf(userC.id)) === null);
  const cTasks = rows(await C.rest(`tasks?select=id&workspace_id=eq.${wsId}`));
  check("odebraný člen nevidí úkoly prostoru", cTasks.length === 0, JSON.stringify(cTasks));
  const doneTask = rows(await A.rest(`tasks?select=assignee_user_id&id=eq.${ids.done}`))[0];
  check("hotové úkoly zůstávají v historii u původního řešitele", doneTask?.assignee_user_id === userC.id);

  // ── Osobní token znt_* ──────────────────────────────────────────────────
  await setMember(wsId, userC.id, "member");
  const created = await C.rpc("create_inbox_webhook_token", { p_workspace_id: wsId, p_name: "RLS test" });
  const token = created.data?.token;
  const tokenId = created.data?.id;
  check("člen smí vytvořit token znt_*", typeof token === "string" && token.startsWith("znt_"), `${created.status}`);
  const s1 = await webhook(token, "RLS webhook 1");
  check("platný token zapisuje", s1 >= 200 && s1 < 300, `${s1}`);
  check("cizí uživatel token nevidí", rows(await B.rest(`user_api_tokens?select=id&id=eq.${tokenId}`)).length === 0);
  await B.rest(`user_api_tokens?id=eq.${tokenId}`, { method: "PATCH", body: { revoked_at: new Date().toISOString() } });
  const s2 = await webhook(token, "RLS webhook 2");
  check("cizí uživatel token neodvolá", s2 >= 200 && s2 < 300, `${s2}`);
  await C.rest(`user_api_tokens?id=eq.${tokenId}&user_id=eq.${userC.id}`, {
    method: "PATCH", body: { revoked_at: new Date().toISOString() },
  });
  check("odvolaný token je odmítnut (401)", (await webhook(token, "RLS webhook 3")) === 401);

  const second = await C.rpc("create_inbox_webhook_token", { p_workspace_id: wsId, p_name: "RLS test 2" });
  const token2 = second.data?.token;
  await setMember(wsId, userC.id, "viewer");
  check("po snížení na viewer token nezapisuje (403)", (await webhook(token2, "RLS webhook 4")) === 403);
  await setMember(wsId, userC.id, null);
  check("po odebrání z prostoru token nezapisuje (403)", (await webhook(token2, "RLS webhook 5")) === 403);
  await setMember(wsId, userC.id, "viewer");
  const viewerToken = await C.rpc("create_inbox_webhook_token", { p_workspace_id: wsId, p_name: "viewer" });
  check("viewer nesmí vytvořit token", viewerToken.status >= 400, `${viewerToken.status}`);
  check("neplatný token je odmítnut (401)", (await webhook("znt_neexistuje", "x")) === 401);

  // ── Vlastní obsah autora po snížení role a po odebrání ──────────────────
  // Starší pravidla *_own (owner = auth.uid()) nesmí obejít členství v prostoru.
  await setMember(wsId, userC.id, "member");
  const own = { task: crypto.randomUUID(), project: crypto.randomUUID(), tag: crypto.randomUUID() };
  await C.rest("projects", { method: "POST", body: { id: own.project, owner: userC.id, workspace_id: wsId, name: "C projekt", status: "active" } });
  await C.rest("tags", { method: "POST", body: { id: own.tag, owner: userC.id, workspace_id: wsId, name: "c-štítek", color: "#333333" } });
  await C.rest("tasks", { method: "POST", body: { id: own.task, owner: userC.id, workspace_id: wsId, title: "C úkol", status: "todo" } });
  const aTask = crypto.randomUUID();
  await A.rest("tasks", { method: "POST", body: { id: aTask, owner: userA.id, workspace_id: wsId, title: "A úkol", status: "todo" } });
  const aTag = crypto.randomUUID();
  await A.rest("tags", { method: "POST", body: { id: aTag, owner: userA.id, workspace_id: wsId, name: "a-štítek", color: "#111111" } });
  const exists = async (table, id) => (await admin(`/rest/v1/${table}?select=id&id=eq.${id}`)).data?.length === 1;
  const changed = async (client, table, id, body) => rows(await client.rest(`${table}?id=eq.${id}`, {
    method: "PATCH", body, headers: { Prefer: "return=representation" },
  })).length > 0;
  check("autor (member) vytvoří úkol, projekt i štítek", await exists("tasks", own.task) && await exists("projects", own.project) && await exists("tags", own.tag));

  await setMember(wsId, userC.id, "viewer");
  check("viewer nesmí upravit vlastní úkol", !(await changed(C, "tasks", own.task, { title: "viewer" })));
  check("viewer nesmí upravit vlastní projekt", !(await changed(C, "projects", own.project, { name: "viewer" })));
  check("viewer nesmí upravit vlastní štítek", !(await changed(C, "tags", own.tag, { name: "viewer" })));
  const viewerInsert = await C.rest("tasks", { method: "POST", body: { id: crypto.randomUUID(), owner: userC.id, workspace_id: wsId, title: "viewer insert", status: "todo" } });
  check("viewer nesmí vložit úkol", viewerInsert.status >= 400, `${viewerInsert.status}`);

  await setMember(wsId, userC.id, null);
  check("odebraný autor nevidí svůj úkol", rows(await C.rest(`tasks?select=id&id=eq.${own.task}`)).length === 0);
  check("odebraný autor nevidí svůj projekt", rows(await C.rest(`projects?select=id&id=eq.${own.project}`)).length === 0);
  check("odebraný autor nevidí svůj štítek", rows(await C.rest(`tags?select=id&id=eq.${own.tag}`)).length === 0);
  check("odebraný autor nesmí upravit svůj úkol", !(await changed(C, "tasks", own.task, { title: "po odebrání" })));
  await C.rest(`tasks?id=eq.${own.task}`, { method: "DELETE" });
  await C.rest(`projects?id=eq.${own.project}`, { method: "DELETE" });
  await C.rest(`tags?id=eq.${own.tag}`, { method: "DELETE" });
  check("odebraný autor nesmí smazat svůj obsah", await exists("tasks", own.task) && await exists("projects", own.project) && await exists("tags", own.tag));
  const strangerTask = await C.rest("tasks", { method: "POST", body: { id: crypto.randomUUID(), owner: userC.id, workspace_id: wsId, title: "cizí vložení", status: "todo" } });
  check("nečlen nesmí vložit úkol do cizího prostoru", strangerTask.status >= 400, `${strangerTask.status}`);
  const strangerProject = await C.rest("projects", { method: "POST", body: { id: crypto.randomUUID(), owner: userC.id, workspace_id: wsId, name: "cizí", status: "active" } });
  check("nečlen nesmí vložit projekt do cizího prostoru", strangerProject.status >= 400, `${strangerProject.status}`);
  const strangerTag = await C.rest("tags", { method: "POST", body: { id: crypto.randomUUID(), owner: userC.id, workspace_id: wsId, name: "cizí", color: "#000000" } });
  check("nečlen nesmí vložit štítek do cizího prostoru", strangerTag.status >= 400, `${strangerTag.status}`);
  const strangerLink = await C.rest("task_tags", { method: "POST", body: { task_id: aTask, tag_id: aTag, owner: userC.id } });
  check("nečlen nesmí štítkovat cizí úkol", strangerLink.status >= 400, `${strangerLink.status}`);
} finally {
  await admin(`/rest/v1/user_api_tokens?workspace_id=eq.${wsId}`, { method: "DELETE" });
  const wsTasks = rows(await admin(`/rest/v1/tasks?select=id&workspace_id=eq.${wsId}`));
  if (wsTasks.length) await admin(`/rest/v1/task_tags?task_id=in.(${wsTasks.map((t) => t.id).join(",")})`, { method: "DELETE" });
  await admin(`/rest/v1/tasks?workspace_id=eq.${wsId}`, { method: "DELETE" });
  await admin(`/rest/v1/projects?workspace_id=eq.${wsId}`, { method: "DELETE" });
  await admin(`/rest/v1/tags?workspace_id=eq.${wsId}`, { method: "DELETE" });
  await admin(`/rest/v1/quick_todos?workspace_id=eq.${wsId}`, { method: "DELETE" });
  await setMember(wsId, userB.id, "admin");
  await setMember(wsId, userC.id, "member");
}

const failed = results.filter((r) => !r.ok);
for (const r of results) console.log(`${r.ok ? "✓" : "✗"} ${r.name}${r.detail ? ` (${r.detail})` : ""}`);
console.log(`\n${results.length - failed.length}/${results.length} prošlo`);
process.exit(failed.length ? 1 : 0);
