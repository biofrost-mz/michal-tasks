// Živá kontrola přístupu k účtu (etapa 7) proti produkční Supabase Auth.
// Nic neodesílá e-mailem: odkazy vytváří administrátorské generate_link a kontroluje se,
// kam server přesměruje (povolené adresy, návrat na stránku, vypršelý odkaz, obnova hesla).
// Testovací účet C dostane dočasné heslo, na konci náhodné neznámé.
// Spuštění: SUPABASE_ANON_KEY=… SUPABASE_SERVICE_ROLE_KEY=… node scripts/rls-live/check-auth-live.mjs
import { randomBytes } from "node:crypto";
import { TEST_USERS, URL, admin, ensureUser, signIn } from "./lib.mjs";
import { authErrorMessage, cleanedAfterLogin, parseAuthUrl } from "../../src/auth/authLogic.js";

const SITE = "https://tasks.zichmichal.cz/";
const ANON = process.env.SUPABASE_ANON_KEY;
const results = [];
const check = (name, ok, detail = "") => results.push({ name, ok: Boolean(ok), detail });

async function anon(path, body) {
  const res = await fetch(URL + path, { method: "POST", headers: { apikey: ANON, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}
const asError = (r) => ({ status: r.status, message: r.data?.msg || r.data?.message || r.data?.error_description || "", code: r.data?.error_code || r.data?.code });

async function follow(actionLink) {
  const res = await fetch(actionLink, { redirect: "manual" });
  return res.headers.get("location") || "";
}

async function link(type, email, redirectTo) {
  const r = await admin("/auth/v1/admin/generate_link", { method: "POST", body: { type, email, redirect_to: redirectTo } });
  return r.data?.action_link || r.data?.properties?.action_link;
}

const userC = await ensureUser(TEST_USERS.c, "Test C");
const tempPassword = `Zt-${randomBytes(9).toString("base64url")}9a`;
try {
  // 1) Heslo: špatné → česká hláška, správné → relace
  await admin(`/auth/v1/admin/users/${userC.id}`, { method: "PUT", body: { password: tempPassword } });
  const bad = await anon("/auth/v1/token?grant_type=password", { email: TEST_USERS.c, password: "SpatneHeslo123" });
  check("špatné heslo odmítnuto", bad.status === 400, `status ${bad.status}`);
  check("špatné heslo → „Chybný e-mail nebo heslo.“", authErrorMessage(asError(bad), "signin") === "Chybný e-mail nebo heslo.", JSON.stringify(asError(bad)));
  const good = await anon("/auth/v1/token?grant_type=password", { email: TEST_USERS.c, password: tempPassword });
  check("správné heslo vrátí relaci", Boolean(good.data?.access_token), `status ${good.status}`);

  // 2) Odkaz e-mailem na neexistující účet: nový účet nevznikne, hláška nabídne registraci
  const ghost = `zentero-neexistuje-${Date.now()}@example.invalid`;
  const otp = await anon("/auth/v1/otp", { email: ghost, create_user: false });
  check("odkaz pro neexistující účet odmítnut", otp.status >= 400, `status ${otp.status}`);
  check("hláška „nemáme účet“", /nemáme účet/.test(authErrorMessage(asError(otp), "magic")), JSON.stringify(asError(otp)));
  const ghostUser = (await admin(`/auth/v1/admin/users?page=1&per_page=200`)).data?.users?.find((u) => u.email === ghost);
  check("účet nevznikl", !ghostUser);

  // 3) Přihlašovací odkaz s návratem na stránku a pozvánkou
  const redirect = `${SITE}?invite=test-pozvanka&next=project-detail%3Fid%3Dabc-123`;
  const loc = await follow(await link("magiclink", TEST_USERS.c, redirect));
  const locUrl = loc ? new globalThis.URL(loc) : null;
  check("přesměrování zůstalo na tasks.zichmichal.cz", locUrl?.origin === "https://tasks.zichmichal.cz", loc.split("#")[0]);
  check("odkaz nese next a pozvánku", locUrl?.searchParams.get("next") === "project-detail?id=abc-123" && locUrl?.searchParams.get("invite") === "test-pozvanka", locUrl?.search);
  check("odkaz nese relaci v hashi", /access_token=/.test(locUrl?.hash || ""));
  const after = cleanedAfterLogin(loc);
  check("aplikace otevře projekt a pozvánku nechá ke zpracování", after.next === "project-detail?id=abc-123" && after.url === "/?invite=test-pozvanka#project-detail?id=abc-123", JSON.stringify(after));

  // 4) Stejný odkaz podruhé: skutečný formát chyby a česká hláška
  const reusedLink = await link("magiclink", TEST_USERS.c, SITE);
  await follow(reusedLink);
  const again = await follow(reusedLink);
  const parsedAgain = parseAuthUrl(again);
  check("použitý odkaz vrátí chybu v adrese", /error/.test(again), again.replace(/access_token=[^&]+/, "access_token=…"));
  check("chyba odkazu → „vypršel nebo už byl použit“", /vypršel nebo už byl použit/.test(parsedAgain.linkError || ""), parsedAgain.linkError);

  // 5) Obnova hesla: odkaz vede na ?reset=1 a nese type=recovery
  const rec = await follow(await link("recovery", TEST_USERS.c, `${SITE}?reset=1&next=tasks`));
  const recParsed = parseAuthUrl(rec);
  check("odkaz pro obnovu otevře nastavení hesla", recParsed.reset === true && recParsed.next === "tasks", rec.split("#")[0]);

  // 6) Cizí adresa přesměrování se nepoužije
  const evil = await follow(await link("magiclink", TEST_USERS.c, "https://zlo.example/ukradni"));
  check("cizí adresa přesměrování odmítnuta", !evil.startsWith("https://zlo.example"), evil.split("#")[0]);

  // 7) Neplatná pozvánka: zpráva serveru odpovídá tomu, co aplikace rozpozná
  const { token } = await signIn(TEST_USERS.c);
  const inv = await fetch(`${URL}/rest/v1/rpc/accept_workspace_invite`, {
    method: "POST",
    headers: { apikey: ANON, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ invite_token: `neplatna-${Date.now()}` }),
  }).then((r) => r.json());
  check("neplatná pozvánka rozpoznána jako „už neplatí“", /invalid or expired|není platná/i.test(inv?.message || ""), inv?.message);
} catch (err) {
  check("průchod doběhl", false, err.message);
} finally {
  // Dočasné heslo nahradit náhodným, které nikdo nezná.
  await admin(`/auth/v1/admin/users/${userC.id}`, { method: "PUT", body: { password: randomBytes(24).toString("base64url") } });
  const relog = await anon("/auth/v1/token?grant_type=password", { email: TEST_USERS.c, password: tempPassword });
  check("úklid: dočasné heslo už neplatí", relog.status === 400);
}

let failed = 0;
for (const r of results) {
  if (!r.ok) failed += 1;
  console.log(`${r.ok ? "✓" : "✗"} ${r.name}${r.ok || !r.detail ? "" : `  → ${r.detail}`}`);
}
console.log(`\nPřístup k účtu (živě): ${results.length - failed}/${results.length} prošlo.`);
process.exit(failed ? 1 : 0);
