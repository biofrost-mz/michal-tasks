// Živá kontrola serverového hledání (etapa 3, rozsah „Všechny prostory“).
// Stejný dotaz jako aplikace (src/services/searchQuery.js) přes supabase-js s identitou
// testovacího účtu. Do seznamu prostorů záměrně podstrčí i cizí prostor: vrátit ho smí jen RLS chyba.
// Pracuje jen s testovacími účty a dočasným prostorem; po sobě uklízí.
import { createClient } from "@supabase/supabase-js";
import { searchSpacesWith } from "../../src/services/searchQuery.js";
import { TEST_USERS, URL, admin, ensureTestWorkspace, ensureUser, setMember, signIn } from "./lib.mjs";

const results = [];
const check = (name, ok, detail = "") => results.push({ name, ok: Boolean(ok), detail });
const clientFor = (session) => createClient(URL, process.env.SUPABASE_ANON_KEY, {
  global: { headers: { Authorization: `Bearer ${session.token}` } },
  auth: { persistSession: false, autoRefreshToken: false },
});

const marker = `zshledani${Date.now().toString(36)}`;
const userA = await ensureUser(TEST_USERS.a, "Test A (owner)");
const userC = await ensureUser(TEST_USERS.c, "Test C");
const sharedWs = await ensureTestWorkspace(userA.id);
const created = { rows: [], workspace: null };

try {
  await setMember(sharedWs, userC.id, "member");
  const ws = await admin("/rest/v1/workspaces", {
    method: "POST", headers: { Prefer: "return=representation" },
    body: { name: "Zentero – test hledání (dočasný)", created_by: userA.id },
  });
  const privateWs = ws.data?.[0]?.id;
  if (!privateWs) throw new Error(`Dočasný prostor nevznikl: ${JSON.stringify(ws.data)}`);
  created.workspace = privateWs;
  await setMember(privateWs, userA.id, "owner");

  const insert = async (table, body) => {
    const r = await admin(`/rest/v1/${table}`, { method: "POST", headers: { Prefer: "return=representation" }, body });
    const row = r.data?.[0];
    if (!row) throw new Error(`${table}: ${JSON.stringify(r.data)}`);
    created.rows.push([table, row.id]);
    return row;
  };
  const shared = await insert("tasks", { title: `Sdílený ${marker}`, status: "todo", workspace_id: sharedWs, owner: userA.id, created_by: userA.id });
  const sharedDeleted = await insert("tasks", { title: `Smazaný ${marker}`, status: "deleted", workspace_id: sharedWs, owner: userA.id, created_by: userA.id });
  const privTask = await insert("tasks", { title: `Soukromý ${marker}`, status: "todo", workspace_id: privateWs, owner: userA.id, created_by: userA.id });
  const privProject = await insert("projects", { name: `Projekt ${marker}`, status: "active", workspace_id: privateWs, owner: userA.id, created_by: userA.id });
  const privNote = await insert("notes", { id: crypto.randomUUID(), title: `Poznámka ${marker}`, status: "draft", workspace_id: privateWs, owner: userA.id, created_by: userA.id });

  const C = clientFor(await signIn(TEST_USERS.c));
  const A = clientFor(await signIn(TEST_USERS.a));

  const asC = await searchSpacesWith(C, marker, [sharedWs, privateWs]);
  const idsC = asC.map((x) => x.id);
  check("C najde úkol ve sdíleném prostoru", idsC.includes(shared.id), JSON.stringify(idsC));
  check("C nenajde úkol cizího prostoru ani s podstrčeným ID prostoru", !idsC.includes(privTask.id));
  check("C nenajde projekt cizího prostoru", !idsC.includes(privProject.id));
  check("C nenajde poznámku cizího prostoru", !idsC.includes(privNote.id));
  check("smazané (Koš) se nehledá", !idsC.includes(sharedDeleted.id));
  check("výsledky C patří jen do sdíleného prostoru", asC.every((x) => x.workspaceId === sharedWs));

  const asA = await searchSpacesWith(A, marker, [sharedWs, privateWs]);
  const idsA = asA.map((x) => x.id);
  check("A (člen obou) najde úkol, projekt i poznámku ve svém prostoru",
    [privTask.id, privProject.id, privNote.id, shared.id].every((id) => idsA.includes(id)), JSON.stringify(idsA));

  const onlyShared = await searchSpacesWith(A, marker, [sharedWs]);
  check("seznam prostorů omezí výsledky i pro člena obou", onlyShared.every((x) => x.workspaceId === sharedWs) && onlyShared.length === 1);

  const wild = await searchSpacesWith(C, "%_", [sharedWs, privateWs]);
  check("zástupné znaky v dotazu nevrátí všechno", wild.length === 0, JSON.stringify(wild.map((x) => x.title)));

  await setMember(sharedWs, userC.id, null);
  const removed = await searchSpacesWith(C, marker, [sharedWs, privateWs]);
  check("po odebrání z prostoru C nenajde nic", removed.length === 0, JSON.stringify(removed.map((x) => x.id)));
} finally {
  for (const [table, id] of created.rows.reverse()) await admin(`/rest/v1/${table}?id=eq.${id}`, { method: "DELETE" });
  if (created.workspace) {
    await admin(`/rest/v1/workspace_members?workspace_id=eq.${created.workspace}`, { method: "DELETE" });
    await admin(`/rest/v1/workspaces?id=eq.${created.workspace}`, { method: "DELETE" });
  }
  await setMember(sharedWs, userC.id, "member");
}

let failed = 0;
for (const r of results) {
  if (!r.ok) failed += 1;
  console.log(`${r.ok ? "✓" : "✗"} ${r.name}${r.ok || !r.detail ? "" : `  → ${r.detail}`}`);
}
console.log(`\nHledání (živě): ${results.length - failed}/${results.length} prošlo.`);
process.exit(failed ? 1 : 0);
