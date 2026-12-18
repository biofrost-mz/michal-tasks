// Živá kontrola client-error-log (etapa 8): server skryje tokeny i od starého klienta.
// Testovací účet C pošle záznam s tokeny; ověří se uložený řádek a pak se smaže.
// Spuštění: SUPABASE_ANON_KEY=… SUPABASE_SERVICE_ROLE_KEY=… node scripts/rls-live/check-error-log-live.mjs
import { TEST_USERS, URL, admin, ensureUser, signIn } from "./lib.mjs";

const results = [];
const check = (name, ok, detail = "") => results.push({ name, ok: Boolean(ok), detail });
const marker = `zslog${Date.now().toString(36)}`;
const fakeJwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ZXN0In0.c2lnbmF0dXJlLXRlc3Q";
const secrets = ["POZVANKA-TAJNA-1", "TOKENHASH-TAJNY-2", "abcdefghijklmnopqrstuv", "ZNTTAJNY123456", fakeJwt.split(".")[0]];

async function post(token, body) {
  const res = await fetch(`${URL}/functions/v1/client-error-log`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: process.env.SUPABASE_ANON_KEY, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  return res.status;
}

const userC = await ensureUser(TEST_USERS.c, "Test C");
try {
  const { token } = await signIn(TEST_USERS.c);
  const anon = await post(null, { message: marker });
  check("bez přihlášení odmítnuto", anon >= 400, `status ${anon}`);
  const status = await post(token, {
    type: "live_check",
    message: `${marker} verify?token_hash=TOKENHASH-TAJNY-2 selhal, Bearer abcdefghijklmnopqrstuv`,
    stack: `at x (https://tasks.zichmichal.cz/?invite=POZVANKA-TAJNA-1) znt_ZNTTAJNY123456`,
    url: `https://tasks.zichmichal.cz/?invite=POZVANKA-TAJNA-1#access_token=${fakeJwt}&type=magiclink`,
    metadata: { note: `access_token=${fakeJwt}` },
  });
  check("přihlášený záznam přijat", status === 200 || status === 201, `status ${status}`);
  const row = (await admin(`/rest/v1/app_error_logs?select=message,stack,url,metadata&user_id=eq.${userC.id}&message=like.${marker}*`)).data?.[0];
  check("záznam je v databázi", Boolean(row));
  const stored = JSON.stringify(row || {});
  for (const s of secrets) check(`uložený záznam neobsahuje ${s.slice(0, 12)}…`, !stored.includes(s));
  check("adresa bez dotazu a hashe", row?.url === "https://tasks.zichmichal.cz/", row?.url);
  check("zpráva zůstala čitelná", row?.message?.includes("token_hash=[skryto]") && row.message.includes("Bearer [skryto]"), row?.message);
} catch (err) {
  check("průchod doběhl", false, err.message);
} finally {
  await admin(`/rest/v1/app_error_logs?user_id=eq.${userC.id}&message=like.${marker}*`, { method: "DELETE" });
  const left = (await admin(`/rest/v1/app_error_logs?select=id&message=like.${marker}*`)).data?.length;
  check("úklid: testovací záznam smazán", left === 0);
}

let failed = 0;
for (const r of results) {
  if (!r.ok) failed += 1;
  console.log(`${r.ok ? "✓" : "✗"} ${r.name}${r.ok || !r.detail ? "" : `  → ${r.detail}`}`);
}
console.log(`\nChybové logy (živě): ${results.length - failed}/${results.length} prošlo.`);
process.exit(failed ? 1 : 0);
