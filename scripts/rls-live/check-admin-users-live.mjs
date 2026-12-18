// Živá kontrola Edge funkce admin-users (etapa 8). Testovací účet A je po dobu
// běhu dočasně systémovým správcem; v `finally` se mu to vždy odebere.
// Pracuje jen s dočasnými účty D/E a dočasným prostorem; skutečné účty nemění.
// Spuštění: SUPABASE_ANON_KEY=… SUPABASE_SERVICE_ROLE_KEY=… node scripts/rls-live/check-admin-users-live.mjs
import { TEST_USERS, URL, admin, ensureTestWorkspace, ensureUser, setMember, signIn } from "./lib.mjs";

const results = [];
const check = (name, ok, detail = "") => results.push({ name, ok: Boolean(ok), detail });
const stamp = Date.now().toString(36);
const emailD = `zentero-test-d-${stamp}@example.invalid`;
const emailE = `zentero-test-e-${stamp}@example.invalid`;

async function fn(token, body, method = "POST") {
  const res = await fetch(`${URL}/functions/v1/admin-users`, {
    method,
    headers: { "Content-Type": "application/json", apikey: process.env.SUPABASE_ANON_KEY, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: method === "POST" && body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { data = null; }
  return { status: res.status, data };
}

const userA = await ensureUser(TEST_USERS.a, "Test A (owner)");
const userC = await ensureUser(TEST_USERS.c, "Test C");
const sharedWs = await ensureTestWorkspace(userA.id);
const created = { users: [], tasks: [], workspace: null, admin: false };

try {
  const ins = await admin("/rest/v1/app_admins", { method: "POST", headers: { Prefer: "return=minimal" }, body: { user_id: userA.id } });
  if (ins.status >= 300) throw new Error(`Dočasný správce: ${ins.status} ${JSON.stringify(ins.data)}`);
  created.admin = true;

  const d = await ensureUser(emailD, "Test D (dočasný)");
  const e = await ensureUser(emailE, "Test E (dočasný)");
  created.users.push(d.id, e.id);
  const tempWs = (await admin("/rest/v1/workspaces", { method: "POST", headers: { Prefer: "return=representation" }, body: { name: `Zentero – test správy ${stamp.slice(-4)}`, created_by: e.id } })).data?.[0]?.id;
  created.workspace = tempWs;
  await setMember(tempWs, e.id, "owner");
  const task = (await admin("/rest/v1/tasks", { method: "POST", headers: { Prefer: "return=representation" }, body: { title: `Správa ${stamp}`, status: "todo", workspace_id: tempWs, owner: e.id, created_by: e.id } })).data?.[0];
  created.tasks.push(task.id);

  const { token: tokA } = await signIn(TEST_USERS.a);
  const { token: tokC } = await signIn(TEST_USERS.c);

  // Přístup
  check("bez přihlášení odmítnuto", (await fn(null, { action: "list" })).status === 401);
  check("neadmin (C) dostane 403", (await fn(tokC, { action: "list" })).status === 403);

  // Seznam
  for (const [label, r] of [["POST bez těla", await fn(tokA, undefined)], ["action:list", await fn(tokA, { action: "list" })]]) {
    const users = r.data?.users || [];
    const meD = users.find((u) => u.id === d.id);
    const meE = users.find((u) => u.id === e.id);
    check(`seznam (${label}) vrací účty, prostory a me`, r.status === 200 && users.length >= 5 && Array.isArray(r.data.workspaces) && r.data.me === userA.id, `status ${r.status}`);
    check(`seznam (${label}) ukazuje členství s rolí`, meE?.memberships?.some((m) => m.workspace_id === tempWs && m.role === "owner") && meD?.memberships?.length === 0);
    check(`seznam (${label}) označí správce`, users.find((u) => u.id === userA.id)?.is_system_admin === true && meD?.is_system_admin === false);
  }

  // Ochrany
  const delE = await fn(tokA, { action: "delete", user_id: e.id });
  check("smazání účtu s daty odmítnuto 409 s důvody", delE.status === 409 && delE.data.reasons?.length === 2
    && delE.data.reasons[0].startsWith("Účet vlastní 1 úkol") && /jediným vlastníkem/.test(delE.data.reasons[1]), JSON.stringify(delE.data));
  check("úkol účtu E zůstal", (await admin(`/rest/v1/tasks?select=id&id=eq.${task.id}`)).data?.length === 1);
  check("vlastní účet odmítnut", (await fn(tokA, { action: "disable", user_id: userA.id })).status === 400);
  const demote = await fn(tokA, { action: "add_to_workspace", user_id: e.id, workspace_id: tempWs, role: "member" });
  check("vlastníka nejde přepsat na člena", demote.status === 409);
  check("vlastníka nejde odebrat", (await fn(tokA, { action: "remove_from_workspace", user_id: e.id, workspace_id: tempWs })).status === 409);
  check("roli owner nejde přidělit", (await fn(tokA, { action: "add_to_workspace", user_id: d.id, workspace_id: tempWs, role: "owner" })).status === 409);
  const roleE = (await admin(`/rest/v1/workspace_members?select=role&workspace_id=eq.${tempWs}&user_id=eq.${e.id}`)).data?.[0]?.role;
  check("vlastník E má pořád roli owner", roleE === "owner", roleE);

  // Členství
  check("přidání D do prostoru jako člen", (await fn(tokA, { action: "add_to_workspace", user_id: d.id, workspace_id: tempWs, role: "member" })).status === 200);
  check("změna role D na pozorovatele", (await fn(tokA, { action: "add_to_workspace", user_id: d.id, workspace_id: tempWs, role: "viewer" })).status === 200
    && (await admin(`/rest/v1/workspace_members?select=role&workspace_id=eq.${tempWs}&user_id=eq.${d.id}`)).data?.[0]?.role === "viewer");
  check("odebrání D z prostoru", (await fn(tokA, { action: "remove_from_workspace", user_id: d.id, workspace_id: tempWs })).status === 200
    && (await admin(`/rest/v1/workspace_members?select=role&workspace_id=eq.${tempWs}&user_id=eq.${d.id}`)).data?.length === 0);

  // Zakázání a smazání prázdného účtu
  check("zakázání D", (await fn(tokA, { action: "disable", user_id: d.id })).status === 200);
  check("seznam ukazuje D jako zakázaný", (await fn(tokA, { action: "list" })).data.users.find((u) => u.id === d.id)?.is_banned === true);
  check("povolení D", (await fn(tokA, { action: "enable", user_id: d.id })).status === 200);
  check("smazání prázdného účtu D", (await fn(tokA, { action: "delete", user_id: d.id })).status === 200);
  check("D v Auth neexistuje", (await admin(`/auth/v1/admin/users/${d.id}`)).status === 404);
  check("neznámá metoda 405", (await fn(tokA, undefined, "PUT")).status === 405);
  check("sdílený testovací prostor beze změny", (await admin(`/rest/v1/workspace_members?select=user_id&workspace_id=eq.${sharedWs}&user_id=eq.${userA.id}`)).data?.length === 1);
} catch (err) {
  check("průchod doběhl", false, err.message);
} finally {
  if (created.admin) await admin(`/rest/v1/app_admins?user_id=eq.${userA.id}`, { method: "DELETE" });
  for (const id of created.tasks) await admin(`/rest/v1/tasks?id=eq.${id}`, { method: "DELETE" });
  if (created.workspace) {
    await admin(`/rest/v1/workspace_members?workspace_id=eq.${created.workspace}`, { method: "DELETE" });
    await admin(`/rest/v1/workspaces?id=eq.${created.workspace}`, { method: "DELETE" });
  }
  for (const id of created.users) await admin(`/auth/v1/admin/users/${id}`, { method: "DELETE" });
  const still = (await admin(`/rest/v1/app_admins?select=user_id&user_id=eq.${userA.id}`)).data?.length;
  check("úklid: A už není správce", still === 0);
}

let failed = 0;
for (const r of results) {
  if (!r.ok) failed += 1;
  console.log(`${r.ok ? "✓" : "✗"} ${r.name}${r.ok || !r.detail ? "" : `  → ${r.detail}`}`);
}
console.log(`\nSpráva účtů (živě): ${results.length - failed}/${results.length} prošlo.`);
process.exit(failed ? 1 : 0);
