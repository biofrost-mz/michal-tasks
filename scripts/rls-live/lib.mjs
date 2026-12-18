// Sdílená vrstva pro integrační testy RLS proti živé Supabase.
// Testovací účty nemají heslo: relaci získáme jednorázovým magic-link tokenem
// z administrátorského API (generate_link nic neodesílá) a jeho ověřením.
//
// Proměnné prostředí:
//   SUPABASE_URL               (výchozí: produkční projekt)
//   SUPABASE_ANON_KEY
//   SUPABASE_SERVICE_ROLE_KEY  (jen lokálně, nikdy necommitovat)

export const URL = process.env.SUPABASE_URL || "https://kdzztkclpfgnjjqovkns.supabase.co";
const ANON = process.env.SUPABASE_ANON_KEY;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!ANON || !SERVICE) {
  console.error("Chybí SUPABASE_ANON_KEY nebo SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(2);
}

export const TEST_USERS = {
  a: "zentero-test-a@example.invalid",
  b: "zentero-test-b@example.invalid",
  c: "zentero-test-c@example.invalid",
};
export const TEST_WORKSPACE_NAME = "Zentero – test RLS";

async function http(path, { method = "GET", token, apikey = ANON, body, headers = {} } = {}) {
  const res = await fetch(URL + path, {
    method,
    headers: {
      apikey,
      Authorization: `Bearer ${token || apikey}`,
      "Content-Type": "application/json",
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: res.status, data };
}

export const admin = (path, opts = {}) => http(path, { ...opts, apikey: SERVICE, token: SERVICE });

export async function findUserByEmail(email) {
  for (let page = 1; page < 50; page += 1) {
    const { data } = await admin(`/auth/v1/admin/users?page=${page}&per_page=200`);
    const users = data?.users || [];
    const hit = users.find((u) => u.email === email);
    if (hit) return hit;
    if (users.length < 200) return null;
  }
  return null;
}

export async function ensureUser(email, displayName) {
  let user = await findUserByEmail(email);
  if (!user) {
    const res = await admin("/auth/v1/admin/users", {
      method: "POST",
      body: { email, email_confirm: true, user_metadata: { display_name: displayName, zentero_test: true } },
    });
    if (res.status >= 300) throw new Error(`Založení ${email} selhalo: ${res.status} ${JSON.stringify(res.data)}`);
    user = res.data;
  }
  await admin("/rest/v1/user_profiles?on_conflict=id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: { id: user.id, email, display_name: displayName, onboarded_at: new Date().toISOString() },
  });
  return user;
}

export async function signIn(email) {
  const link = await admin("/auth/v1/admin/generate_link", {
    method: "POST",
    body: { type: "magiclink", email },
  });
  const hash = link.data?.hashed_token || link.data?.properties?.hashed_token;
  if (!hash) throw new Error(`generate_link selhal: ${link.status}`);
  const verify = await http("/auth/v1/verify", {
    method: "POST",
    body: { type: "magiclink", token_hash: hash },
  });
  if (!verify.data?.access_token) throw new Error(`verify selhal: ${verify.status}`);
  return { token: verify.data.access_token, userId: verify.data.user.id, session: verify.data };
}

/** Klient s identitou přihlášeného uživatele (respektuje RLS). */
export function as(session) {
  return {
    rest: (path, opts = {}) => http(`/rest/v1/${path}`, { ...opts, token: session.token }),
    rpc: (fn, args) => http(`/rest/v1/rpc/${fn}`, { method: "POST", token: session.token, body: args }),
    userId: session.userId,
  };
}

/** Prostor vlastněný účtem A; B je jeho členem s požadovanou rolí. */
export async function ensureTestWorkspace(ownerId) {
  const found = await admin(`/rest/v1/workspaces?select=id&name=eq.${encodeURIComponent(TEST_WORKSPACE_NAME)}&created_by=eq.${ownerId}`);
  let wsId = found.data?.[0]?.id;
  if (!wsId) {
    const created = await admin("/rest/v1/workspaces", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: { name: TEST_WORKSPACE_NAME, created_by: ownerId },
    });
    wsId = created.data?.[0]?.id;
    if (!wsId) throw new Error(`Založení prostoru selhalo: ${JSON.stringify(created.data)}`);
  }
  await setMember(wsId, ownerId, "owner");
  return wsId;
}

export async function setMember(wsId, userId, role) {
  if (!role) {
    return admin(`/rest/v1/workspace_members?workspace_id=eq.${wsId}&user_id=eq.${userId}`, { method: "DELETE" });
  }
  return admin("/rest/v1/workspace_members?on_conflict=workspace_id,user_id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: { workspace_id: wsId, user_id: userId, role },
  });
}
