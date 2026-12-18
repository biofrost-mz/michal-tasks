import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";

// Správa uživatelů (etapa 8) s falešnou Supabase a falešnou funkcí admin-users,
// která uplatňuje stejná pravidla jako server (policy.ts se načte přes Vite).
const fixture = `
import { deleteBlockers, disableBlockers, membershipChangeError, membershipRemoveError } from "/supabase/functions/admin-users/policy.ts";
const user = {id:"u-me",email:"spravce@example.invalid",user_metadata:{display_name:"Jan Šíma"}};
const profile = {...user,display_name:"Jan Šíma",onboarded_at:"2026-01-01"};
const ws = [{id:"w1",name:"Studio Forma"},{id:"w2",name:"Domácnost"},{id:"w3",name:"Kavárna Vlnka"}];
let ms = [
  {workspace_id:"w1",user_id:"u-me",role:"owner"},{workspace_id:"w2",user_id:"u-me",role:"owner"},
  {workspace_id:"w1",user_id:"u-eva",role:"member"},{workspace_id:"w3",user_id:"u-eva",role:"owner"},
  {workspace_id:"w1",user_id:"u-empty",role:"viewer"},
];
let accounts = [
  {id:"u-me",email:user.email,display_name:"Jan Šíma",admin:true},
  {id:"u-eva",email:"eva@example.invalid",display_name:"Eva Malá",owned:{tasks:3,projects:1,notes:0,quick_todos:0,attachments:0,assigned:1}},
  {id:"u-empty",email:"novy-ucet-s-dlouhou-adresou@example.invalid",display_name:null},
  {id:"u-adm2",email:"druhy@example.invalid",display_name:"Druhý správce",admin:true},
];
const none={tasks:0,projects:0,notes:0,quick_todos:0,attachments:0,assigned:0};
window.adminCalls=[];
const res=(status,body)=>({data:null,error:Object.assign(new Error("Edge Function returned a non-2xx status code"),{context:new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json"}})})});
async function fn(body){
  window.adminCalls.push(body);
  if(body.action==="list") return {data:{me:"u-me",workspaces:ws.map(w=>({...w,member_count:ms.filter(m=>m.workspace_id===w.id).length})),
    users:accounts.map(a=>({id:a.id,email:a.email,display_name:a.display_name,created_at:"2026-11-01T10:00:00Z",last_seen_at:new Date().toISOString(),
      task_count:a.owned?.tasks||0,is_system_admin:!!a.admin,is_banned:!!a.banned,
      memberships:ms.filter(m=>m.user_id===a.id).map(m=>({workspace_id:m.workspace_id,workspace_name:ws.find(w=>w.id===m.workspace_id).name,role:m.role})),
      workspace_count:ms.filter(m=>m.user_id===a.id).length}))},error:null};
  const t=accounts.find(a=>a.id===body.user_id);
  if(body.user_id==="u-me") return res(400,{error:"Na vlastní účet tady akce nelze použít."});
  if(body.action==="disable"){const r=disableBlockers({targetIsAdmin:!!t.admin}); if(r.length) return res(409,{error:r.join(" "),reasons:r}); t.banned=true; return {data:{ok:true},error:null};}
  if(body.action==="enable"){t.banned=false;return {data:{ok:true},error:null};}
  if(body.action==="delete"){const r=deleteBlockers({targetIsAdmin:!!t.admin,memberships:ms,userId:t.id,owned:t.owned||none}); if(r.length) return res(409,{error:r.join(" "),reasons:r}); accounts=accounts.filter(a=>a!==t); ms=ms.filter(m=>m.user_id!==t.id); return {data:{ok:true},error:null};}
  const cur=ms.find(m=>m.user_id===t.id&&m.workspace_id===body.workspace_id)||null;
  if(body.action==="remove_from_workspace"){const e=membershipRemoveError({current:cur}); if(e) return res(409,{error:e,reasons:[e]}); ms=ms.filter(m=>m!==cur); return {data:{ok:true},error:null};}
  if(body.action==="add_to_workspace"){const e=membershipChangeError({role:body.role,current:cur,workspaceExists:ws.some(w=>w.id===body.workspace_id)}); if(e) return res(409,{error:e,reasons:[e]}); if(cur) cur.role=body.role; else ms.push({workspace_id:body.workspace_id,user_id:t.id,role:body.role}); return {data:{ok:true},error:null};}
  return res(400,{error:"Unknown"});
}
export const supabase = {
 auth:{getSession:async()=>({data:{session:{user,access_token:"tok"}}}),getUser:async()=>({data:{user}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
 channel(){return {on(){return this},subscribe(){return this}}}, removeChannel(){},
 storage:{from(){return {createSignedUrl:async()=>({data:{signedUrl:"about:blank"}}),remove:async()=>({})}}},
 functions:{invoke:async(name,opts)=>fn(opts?.body||{})},
 rpc:async(name)=>({data:name==="current_user_is_system_admin"?window.__admin!==false:false,error:null}),
 from(table){
   const rows=()=>table==="workspace_members"?[{workspaces:{...ws[0],created_at:"2026-01-01"},workspace_id:"w1",user_id:"u-me",role:"owner",user_profiles:profile}]:table==="user_profiles"?[profile]:[];
   return new Proxy({}, {get(target,key,chain){
     if(key==="then") return async resolve=>resolve({data:rows(),count:rows().length,error:null});
     if(key==="maybeSingle"||key==="single")return async()=>({data:rows()[0]??null,error:null});
     return ()=>chain;
   }});
 }
};`;

const dir = "scratch/etapa8-users";
await mkdir(dir, { recursive: true });
const server = await createServer({ server: { host: "127.0.0.1", port: 0, open: false }, logLevel: "error" });
let browser;
const passed = [];
const ok = (n) => passed.push(n);
try {
  await server.listen();
  const origin = new URL(server.resolvedUrls.local[0]).origin;
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  const errors = [];
  const open = async (width, admin = true) => {
    const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: width === 390 ? "dark" : "light", hasTouch: width < 768, serviceWorkers: "block" });
    await context.addInitScript((a) => {
      window.__admin = a;
      localStorage.setItem("lastWorkspaceId", "w1");
      localStorage.setItem("onboardingDone", "1");
      localStorage.setItem("mt3:onboarding_done", "1");
    }, admin);
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === "/src/supabase.js") return route.fulfill({ contentType: "application/javascript", body: fixture });
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(16000);
    page.setDefaultNavigationTimeout(45000);
    page.on("console", (m) => { if (m.type() === "error" && !m.text().includes("Failed to load resource")) errors.push(`${width}: ${m.text().slice(0, 300)}`); });
    page.on("pageerror", (e) => errors.push(`${width}: ${e.message}`));
    await page.goto(`${origin}/#admin-users`);
    await page.locator(".splash-overlay").waitFor({ state: "detached" }).catch(() => {});
    return { context, page };
  };

  {
    const { context, page } = await open(1240, false);
    await page.waitForTimeout(1200);
    assert.equal(await page.getByRole("heading", { name: "Správa uživatelů" }).count(), 0);
    assert.equal(await page.evaluate(() => window.adminCalls?.length || 0), 0, "neadmin volal admin-users");
    ok("neadmin: #admin-users nic nenačte ani nezobrazí");
    await context.close();
  }

  for (const width of [1440, 900, 390, 320]) {
    const { context, page } = await open(width);
    await page.getByRole("heading", { name: "Správa uživatelů" }).waitFor();
    const row = (name) => page.locator(".au-row", { hasText: name });
    await row("Eva Malá").waitFor();
    assert.equal(await page.locator(".au-row").count(), 4);
    assert.match(await page.locator(".au-stat", { hasText: "Správců" }).innerText(), /2/);
    ok(`${width}: přímé otevření #admin-users načte účty`);

    // Prostory a role
    await row("Eva Malá").locator(".au-ws-toggle").click();
    const list = page.getByRole("list", { name: /Prostory účtu Eva Malá/ });
    await list.waitFor();
    assert.equal(await list.locator("li").count(), 2);
    assert.equal(await list.locator("li", { hasText: "Kavárna Vlnka" }).getByText("Vlastník").count(), 1);
    assert.equal(await list.locator("li", { hasText: "Kavárna Vlnka" }).getByRole("combobox").count(), 0, "vlastníkovi jde měnit roli");
    await list.getByRole("combobox", { name: "Role v prostoru Studio Forma" }).selectOption("viewer");
    await page.getByText("Role změněna").waitFor();
    assert.equal(await page.getByRole("list", { name: /Prostory účtu Eva Malá/ }).getByRole("combobox", { name: "Role v prostoru Studio Forma" }).inputValue(), "viewer");
    ok(`${width}: prostory účtu, vlastník chráněn, změna role`);

    // Smazání s daty je odmítnuto s důvody
    await row("Eva Malá").getByRole("button", { name: "Akce pro Eva Malá" }).click();
    await page.getByRole("menuitem", { name: "Smazat účet…" }).click();
    const dlg = page.getByRole("dialog", { name: "Smazat účet?" });
    await dlg.getByRole("button", { name: "Smazat natrvalo" }).click();
    await dlg.getByRole("alert").waitFor();
    const reasons = await dlg.getByRole("alert").locator("li").allInnerTexts();
    assert.deepEqual(reasons, [
      "Účet vlastní 3 úkoly, 1 projekt. Smazáním by zmizely i ve sdílených prostorech.",
      "Je řešitelem 1 úkolu.",
      "Je jediným vlastníkem 1 prostoru.",
    ]);
    await snap(page, width, "odmitnuto");
    await dlg.getByRole("button", { name: "Zavřít" }).click();
    assert.equal(await row("Eva Malá").count(), 1);
    ok(`${width}: smazání účtu s daty odmítnuto i s důvody`);

    // Správce a vlastní účet: bez zakázání a smazání
    await row("Druhý správce").getByRole("button", { name: "Akce pro Druhý správce" }).click();
    assert.equal(await page.getByRole("menuitem", { name: /Zakázat|Smazat/ }).count(), 0);
    await page.getByText("Systémového správce nelze zakázat ani smazat.").waitFor();
    await page.keyboard.press("Escape");
    await row("Jan Šíma").getByRole("button", { name: "Akce pro Jan Šíma" }).click();
    await page.getByText("Vlastní účet tady měnit nelze.").waitFor();
    await page.keyboard.press("Escape");
    ok(`${width}: správce a vlastní účet chráněné`);

    // Přidání do prostoru nabízí jen chybějící prostory
    const empty = row("novy-ucet-s-dlouhou-adresou");
    await empty.getByRole("button", { name: /Akce pro novy-ucet/ }).click();
    await page.getByRole("menuitem", { name: "Přidat do prostoru" }).click();
    const add = page.getByRole("dialog", { name: "Přidat do prostoru" });
    const opts = await add.getByRole("combobox").first().locator("option").allInnerTexts();
    assert.deepEqual(opts.map((o) => o.split(" · ")[0]), ["Domácnost", "Kavárna Vlnka"]);
    await snap(page, width, "pridat");
    await add.getByRole("button", { name: "Přidat" }).click();
    await page.getByText("Účet přidán do prostoru").waitFor();
    assert.equal(await empty.locator(".au-ws-toggle").innerText(), "2");
    ok(`${width}: přidání do prostoru jen mezi chybějícími`);

    // Odebrání z prostoru a smazání prázdného účtu
    await empty.locator(".au-ws-toggle").click();
    await page.getByRole("button", { name: /^Odebrat novy-ucet.* z prostoru Studio Forma$/ }).click();
    await page.getByRole("dialog", { name: "Odebrat z prostoru?" }).getByRole("button", { name: "Odebrat" }).click();
    await page.getByText("Účet odebrán z prostoru").waitFor();
    await empty.getByRole("button", { name: /Akce pro novy-ucet/ }).click();
    await page.getByRole("menuitem", { name: "Zakázat účet" }).click();
    await empty.getByText("Zakázán").waitFor();
    await empty.getByRole("button", { name: /Akce pro novy-ucet/ }).click();
    await page.getByRole("menuitem", { name: "Smazat účet…" }).click();
    await page.getByRole("dialog", { name: "Smazat účet?" }).getByRole("button", { name: "Smazat natrvalo" }).click();
    await page.getByText("Účet smazán").waitFor();
    assert.equal(await page.locator(".au-row").count(), 3);
    ok(`${width}: odebrání, zakázání a smazání prázdného účtu`);

    await page.getByRole("textbox", { name: "Hledat účet" }).fill("vlnka");
    assert.equal(await page.locator(".au-row").count(), 1);
    await page.getByRole("textbox", { name: "Hledat účet" }).fill("");
    await snap(page, width, "ucty");
    ok(`${width}: hledání i podle prostoru`);
    await context.close();
  }
  assert.deepEqual(errors, []);
  ok("bez chyb v konzoli");
} finally {
  await browser?.close();
  await server.close();
}

async function snap(page, width, label) {
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${dir}/${label}${width}.png` });
  const bad = await page.evaluate(() => [...document.querySelectorAll(".admin-users-page *, .au-modal, .au-modal *")]
    .filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1); })
    .map((e) => String(e.className?.baseVal ?? e.className)).slice(0, 5));
  assert.deepEqual(bad, [], `${label}${width} přetéká: ${bad.join(", ")}`);
  assert.ok(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), `${label}${width} vodorovný posuv`);
}

for (const p of passed) console.log(`✓ ${p}`);
console.log(`\nSpráva uživatelů: ${passed.length} kontrol prošlo.`);
