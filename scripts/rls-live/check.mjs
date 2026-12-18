// Integrační testy RLS proti živé Supabase (pozvánky, profily, členství, izolace).
// Pracuje jen s testovacími účty A/B a testovacím prostorem; po sobě uklízí.
// Spuštění: SUPABASE_ANON_KEY=… SUPABASE_SERVICE_ROLE_KEY=… node scripts/rls-live/check.mjs
import {
  TEST_USERS, admin, as, ensureTestWorkspace, ensureUser, setMember, signIn,
} from "./lib.mjs";

const results = [];
function check(name, ok, detail = "") {
  results.push({ name, ok: Boolean(ok), detail });
}

const userA = await ensureUser(TEST_USERS.a, "Test A (owner)");
const userB = await ensureUser(TEST_USERS.b, "Test B");
const userC = await ensureUser(TEST_USERS.c, "Test C");
const wsId = await ensureTestWorkspace(userA.id);
const A = as(await signIn(TEST_USERS.a));
const B = as(await signIn(TEST_USERS.b));

const created = { invites: new Set(), workspaces: new Set(), tasks: new Set() };
const rows = (r) => (Array.isArray(r.data) ? r.data : []);

async function invite(client, role) {
  const r = await client.rpc("create_workspace_invite", { p_workspace_id: wsId, p_role: role });
  if (r.status < 300) {
    const list = await admin(`/rest/v1/workspace_invites?select=id,role&workspace_id=eq.${wsId}&order=created_at.desc&limit=1`);
    const row = list.data?.[0];
    if (row) created.invites.add(row.id);
    return { ok: true, token: r.data, id: row?.id };
  }
  return { ok: false, code: r.data?.code, status: r.status };
}

async function inviteRow(id) {
  const r = await admin(`/rest/v1/workspace_invites?select=id,revoked_at,accepted_at&id=eq.${id}`);
  return r.data?.[0] || null;
}

try {
  // ── Výchozí stav: A owner, B admin ──────────────────────────────────────
  await setMember(wsId, userB.id, "admin");

  const ownerAdminInvite = await invite(A, "admin");
  check("owner smí vytvořit admin pozvánku", ownerAdminInvite.ok);
  const ownerMemberInvite = await invite(A, "member");
  check("owner smí vytvořit member pozvánku", ownerMemberInvite.ok);
  const adminMemberInvite = await invite(B, "member");
  check("admin smí vytvořit member pozvánku", adminMemberInvite.ok);
  const adminAdminInvite = await invite(B, "admin");
  check("admin nesmí vytvořit admin pozvánku", !adminAdminInvite.ok, adminAdminInvite.code);

  const adminSees = rows(await B.rest(`workspace_invites?select=id&workspace_id=eq.${wsId}`));
  check("admin vidí pozvánky svého prostoru", adminSees.length >= 3, `${adminSees.length} řádků`);

  // invites_update: admin nesmí zrušit pozvánku na správce
  await B.rest(`workspace_invites?id=eq.${ownerAdminInvite.id}`, {
    method: "PATCH", body: { revoked_at: new Date().toISOString() }, headers: { Prefer: "return=representation" },
  });
  check("admin nesmí zrušit (update) pozvánku na správce", !(await inviteRow(ownerAdminInvite.id))?.revoked_at);

  // invites_delete: admin nesmí smazat pozvánku na správce
  await B.rest(`workspace_invites?id=eq.${ownerAdminInvite.id}`, { method: "DELETE" });
  check("admin nesmí smazat pozvánku na správce", Boolean(await inviteRow(ownerAdminInvite.id)));

  // admin smí zrušit / smazat member pozvánku
  await B.rest(`workspace_invites?id=eq.${ownerMemberInvite.id}`, {
    method: "PATCH", body: { revoked_at: new Date().toISOString() },
  });
  check("admin smí zrušit member pozvánku", Boolean((await inviteRow(ownerMemberInvite.id))?.revoked_at));
  await B.rest(`workspace_invites?id=eq.${adminMemberInvite.id}`, { method: "DELETE" });
  check("admin smí smazat member pozvánku", !(await inviteRow(adminMemberInvite.id)));

  // owner smí smazat pozvánku na správce
  const toDelete = await invite(A, "admin");
  await A.rest(`workspace_invites?id=eq.${toDelete.id}`, { method: "DELETE" });
  check("owner smí smazat pozvánku na správce", !(await inviteRow(toDelete.id)));

  // admin nesmí měnit vlastníka
  await B.rest(`workspace_members?workspace_id=eq.${wsId}&user_id=eq.${userA.id}`, {
    method: "PATCH", body: { role: "member" },
  });
  const ownerRow = await admin(`/rest/v1/workspace_members?select=role&workspace_id=eq.${wsId}&user_id=eq.${userA.id}`);
  check("admin nesmí změnit roli vlastníka", ownerRow.data?.[0]?.role === "owner");
  await B.rest(`workspace_members?workspace_id=eq.${wsId}&user_id=eq.${userA.id}`, { method: "DELETE" });
  const ownerStill = await admin(`/rest/v1/workspace_members?select=role&workspace_id=eq.${wsId}&user_id=eq.${userA.id}`);
  check("admin nesmí odebrat vlastníka", ownerStill.data?.length === 1);

  // ── B jako member ───────────────────────────────────────────────────────
  await setMember(wsId, userB.id, "member");
  const memberSees = rows(await B.rest(`workspace_invites?select=id&workspace_id=eq.${wsId}`));
  check("member nevidí pozvánky prostoru", memberSees.length === 0, `${memberSees.length} řádků`);
  const memberInvite = await invite(B, "viewer");
  check("member nesmí vytvořit pozvánku", !memberInvite.ok, memberInvite.code);
  await B.rest(`workspace_invites?id=eq.${ownerAdminInvite.id}`, { method: "DELETE" });
  check("member nesmí smazat pozvánku", Boolean(await inviteRow(ownerAdminInvite.id)));
  await B.rest(`workspace_members?workspace_id=eq.${wsId}&user_id=eq.${userA.id}`, {
    method: "PATCH", body: { role: "viewer" },
  });
  const ownerAfterMember = await admin(`/rest/v1/workspace_members?select=role&workspace_id=eq.${wsId}&user_id=eq.${userA.id}`);
  check("member nesmí měnit role", ownerAfterMember.data?.[0]?.role === "owner");

  // ── Profily ─────────────────────────────────────────────────────────────
  const profilesAsMember = rows(await B.rest("user_profiles?select=id"));
  const visible = new Set(profilesAsMember.map((p) => p.id));
  check("člen vidí profil spolučlena", visible.has(userA.id));
  check("člen vidí vlastní profil", visible.has(userB.id));
  const shared = new Set([userA.id, userB.id, userC.id]);
  const foreign = [...visible].filter((id) => !shared.has(id));
  check("člen nevidí profily lidí mimo společné prostory", foreign.length === 0, `${foreign.length} cizích profilů`);
  const ownProfileUpdate = await B.rest(`user_profiles?id=eq.${userB.id}`, {
    method: "PATCH", body: { display_name: "Test B" }, headers: { Prefer: "return=representation" },
  });
  check("uživatel smí upravit vlastní profil", rows(ownProfileUpdate).length === 1);
  const foreignUpdate = await B.rest(`user_profiles?id=eq.${userA.id}`, {
    method: "PATCH", body: { display_name: "hacked" }, headers: { Prefer: "return=representation" },
  });
  check("uživatel nesmí upravit cizí profil", rows(foreignUpdate).length === 0);

  // ── Odebrání z prostoru, izolace dat a přijetí pozvánky ─────────────────
  const taskId = crypto.randomUUID();
  const taskInsert = await A.rest("tasks", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: { id: taskId, owner: userA.id, workspace_id: wsId, title: "RLS test úkol", status: "todo" },
  });
  if (taskInsert.status < 300) created.tasks.add(taskId);
  check("owner smí vytvořit úkol v prostoru", taskInsert.status < 300, `${taskInsert.status}`);
  check("člen vidí úkol prostoru", rows(await B.rest(`tasks?select=id&id=eq.${taskId}`)).length === 1);

  await setMember(wsId, userB.id, null);
  check("po odebrání člen nevidí úkol prostoru", rows(await B.rest(`tasks?select=id&id=eq.${taskId}`)).length === 0);
  const tasksAll = rows(await B.rest("tasks?select=workspace_id&limit=1000"));
  const bWs = new Set(rows(await B.rest(`workspace_members?select=workspace_id&user_id=eq.${userB.id}`)).map((m) => m.workspace_id));
  check("uživatel vidí jen úkoly svých prostorů", tasksAll.every((t) => bWs.has(t.workspace_id)), `${tasksAll.length} úkolů`);
  const profilesAfterRemoval = rows(await B.rest(`user_profiles?select=id&id=eq.${userA.id}`));
  check("po odebrání nevidí profil bývalého spolučlena", profilesAfterRemoval.length === 0);
  const updAfterRemoval = await B.rest(`tasks?id=eq.${taskId}`, {
    method: "PATCH", body: { title: "cizí zápis" }, headers: { Prefer: "return=representation" },
  });
  check("po odebrání nesmí upravit úkol prostoru", rows(updAfterRemoval).length === 0);

  const viewerInvite = await invite(A, "viewer");
  const accept = await B.rpc("accept_workspace_invite", { invite_token: viewerInvite.token });
  check("přijetí platné pozvánky", accept.status < 300 && accept.data === wsId, `${accept.status}`);
  const bRole = await admin(`/rest/v1/workspace_members?select=role&workspace_id=eq.${wsId}&user_id=eq.${userB.id}`);
  check("přijetí nastaví roli z pozvánky", bRole.data?.[0]?.role === "viewer");
  const reaccept = await B.rpc("accept_workspace_invite", { invite_token: viewerInvite.token });
  check("přijatou pozvánku nejde použít znovu", reaccept.status >= 400);
  const viewerWrite = await B.rest(`tasks?id=eq.${taskId}`, {
    method: "PATCH", body: { title: "viewer zápis" }, headers: { Prefer: "return=representation" },
  });
  check("viewer nesmí upravit úkol", rows(viewerWrite).length === 0);

  const revoked = await invite(A, "member");
  await A.rest(`workspace_invites?id=eq.${revoked.id}`, { method: "PATCH", body: { revoked_at: new Date().toISOString() } });
  await setMember(wsId, userB.id, null);
  const acceptRevoked = await B.rpc("accept_workspace_invite", { invite_token: revoked.token });
  check("zrušenou pozvánku nejde přijmout", acceptRevoked.status >= 400);

  // ── Založení nového prostoru (stejný tok jako workspaceService.createWorkspace) ─
  const newWs = crypto.randomUUID();
  const wsIns = await B.rest("workspaces", { method: "POST", body: { id: newWs, name: "RLS dočasný", created_by: userB.id } });
  if (wsIns.status < 300) created.workspaces.add(newWs);
  const memIns = await B.rest("workspace_members", { method: "POST", body: { workspace_id: newWs, user_id: userB.id, role: "owner" } });
  check("uživatel smí založit vlastní prostor", wsIns.status < 300 && memIns.status < 300, `${wsIns.status}/${memIns.status}`);
  const hijack = await B.rest("workspace_members", { method: "POST", body: { workspace_id: wsId, user_id: userB.id, role: "owner" } });
  check("nelze se přihlásit jako owner do cizího prostoru", hijack.status >= 400, `${hijack.status}`);

  // Přejmenování prostoru: jen owner (shodně s canEditWorkspace v UI)
  await setMember(wsId, userB.id, "admin");
  const adminRename = await B.rest(`workspaces?id=eq.${wsId}`, {
    method: "PATCH", body: { name: "Zentero – test RLS" }, headers: { Prefer: "return=representation" },
  });
  check("admin nesmí přejmenovat prostor", rows(adminRename).length === 0);
  const ownerRename = await A.rest(`workspaces?id=eq.${wsId}`, {
    method: "PATCH", body: { name: "Zentero – test RLS" }, headers: { Prefer: "return=representation" },
  });
  check("owner smí přejmenovat prostor", rows(ownerRename).length === 1);
} finally {
  for (const id of created.tasks) await admin(`/rest/v1/tasks?id=eq.${id}`, { method: "DELETE" });
  for (const id of created.invites) await admin(`/rest/v1/workspace_invites?id=eq.${id}`, { method: "DELETE" });
  await admin(`/rest/v1/workspace_invites?workspace_id=eq.${wsId}`, { method: "DELETE" });
  for (const id of created.workspaces) {
    await admin(`/rest/v1/workspace_members?workspace_id=eq.${id}`, { method: "DELETE" });
    await admin(`/rest/v1/workspaces?id=eq.${id}`, { method: "DELETE" });
  }
  await setMember(wsId, userB.id, "admin");
}

const failed = results.filter((r) => !r.ok);
for (const r of results) console.log(`${r.ok ? "✓" : "✗"} ${r.name}${r.detail ? ` (${r.detail})` : ""}`);
console.log(`\n${results.length - failed.length}/${results.length} prošlo`);
process.exit(failed.length ? 1 : 0);
