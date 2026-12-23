import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";

// Přístup k účtu (etapa 7) s falešnou Supabase Auth, žádná živá data.
// Ověřuje: chyby u polí, české hlášky, přihlášení heslem i odkazem, registraci,
// zapomenuté a nové heslo, vypršelý odkaz, pozvánku a návrat na původní stránku.
const fixture = `

const user = {id:"u-me",email:"test@example.invalid",user_metadata:{display_name:"Jan Šíma"}};
const profile = {...user,display_name:"Jan Šíma",onboarded_at:"2026-01-01"};
const DAY = 86400000;
const at = (d, h = 10) => { const x = new Date(); x.setHours(h, 0, 0, 0); return new Date(x.getTime() - d * DAY).toISOString(); };
const day = (d) => at(d).slice(0, 10);
const local = (d) => { const x = new Date(Date.now() - d * DAY); return x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0"); };
const t = (id, project, status, created, extra = {}) => ({ id, title: "Úkol " + id, status, project_id: project, created_at: at(created), completed_at: status === "done" ? at(extra.doneAgo ?? created) : null, workspace_id: "ws-a", owner: user.id, created_by: user.id, position: 0, priority: extra.priority || "medium", due_date: extra.due != null ? local(extra.due) : null, assignee_user_id: extra.who || null });
const tasks = [
  t("a1","p1","done",0,{doneAgo:0,who:"u-me"}), t("a2","p1","todo",1,{due:3,priority:"high",who:"u-eva"}), t("a3","p1","doing",2,{due:-1,who:"u-me"}),
  t("a4","p1","waiting",3,{due:0}), t("a5","p1","done",5,{doneAgo:2,who:"u-eva"}), t("a6","p1","done",16,{doneAgo:15}),
  t("b1","p2","todo",4,{due:6,priority:"high"}), t("b2","p2","done",8,{doneAgo:6}), t("b3","p2","waiting",20), t("b4","p2","todo",0),
  t("c1","p3","done",40,{doneAgo:35}), t("d1",null,"todo",1,{due:1}), t("d2",null,"done",0,{doneAgo:0}),
  {...t("x1","p1","deleted",0)},
];
const data = {
  projects:[{id:"p1",name:"Web Forma",description:"[color:#5ab0ff]",status:"active",workspace_id:"ws-a",owner:user.id,position:0},
            {id:"p2",name:"Kavárna Vlnka s velmi dlouhým názvem projektu",status:"active",workspace_id:"ws-a",owner:user.id,position:1},
            {id:"p3",name:"Podzimní kampaň",status:"archived",workspace_id:"ws-a",owner:user.id,position:2}],
  tasks,
  quick_todos:[{id:"q1",text:"Zavolat účetní",done:false,workspace_id:"ws-a"},{id:"q2",text:"Koupit papír",done:true,workspace_id:"ws-a"},{id:"q3",text:"Vrátit knihu",done:true,workspace_id:"ws-a"}],
  notes:[{id:"n1",title:"Brief webu",content:"<p>Text poznámky</p>",primary_project_id:"p1",workspace_id:"ws-a",status:"draft",tags:["design"]},
         {id:"n2",title:"Menu",content:"Ceník",primary_project_id:"p2",workspace_id:"ws-a",status:"draft",tags:[]}],
  attachments:[
    {id:"f1",name:"Fotografie.jpg",size:5*1048576,task_id:"a2",workspace_id:"ws-a",storage_path:"x/1"},
    {id:"f2",name:"Smlouva.pdf",size:1048576,note_id:"n2",workspace_id:"ws-a",storage_path:"x/2"},
    {id:"f3",name:"Logo.png",size:204800,project_id:"p1",workspace_id:"ws-a",storage_path:"x/3"}],
  tags:[],
};
const spaces=[{id:"ws-a",name:"Studio Forma"}];
const members=[{workspaces:{...spaces[0],created_at:"2026-01-01"},workspace_id:"ws-a",user_id:user.id,role:"owner",joined_at:"2026-01-01"},
               {workspaces:{...spaces[0],created_at:"2026-01-01"},workspace_id:"ws-a",user_id:"u-eva",role:"member",joined_at:"2026-01-01"}];
const profiles=[profile,{id:"u-eva",display_name:"Eva Malá",email:"eva@example.invalid"}];
export const supabase = {
 auth:(()=>{const A=()=>globalThis.__auth;const ls=new Set();const emit=(ev,s)=>ls.forEach(f=>f(ev,s));const log=(n,a)=>{A().calls.push({n,a:JSON.parse(JSON.stringify(a||{}))});};
  return {
  getSession:async()=>({data:{session:A().session},error:null}),
  getUser:async()=>({data:{user:A().session?.user||null}}),
  onAuthStateChange:(f)=>{ls.add(f);return {data:{subscription:{unsubscribe(){ls.delete(f)}}}}},
  signInWithPassword:async(a)=>{log("password",a);await new Promise(r=>setTimeout(r,150));if(a.password!=="SpravneHeslo1")return {data:{},error:{message:"Invalid login credentials",status:400}};A().session={user};emit("SIGNED_IN",A().session);return {data:{session:A().session},error:null};},
  signInWithOtp:async(a)=>{log("otp",a);if(a.email==="neznamy@example.invalid")return {error:{message:"Signups not allowed for otp",status:422}};return {data:{},error:null};},
  signUp:async(a)=>{log("signup",a);if(a.email==="existuje@example.invalid")return {data:{user:{id:"x",identities:[]},session:null},error:null};return {data:{user:{id:"n",identities:[{}]},session:null},error:null};},
  resetPasswordForEmail:async(e,o)=>{log("reset",{e,o});return {data:{},error:null};},
  resend:async(a)=>{log("resend",a);return {error:null};},
  updateUser:async(a)=>{log("update",a);if(!A().session)return {error:{message:"Auth session missing!"}};return {data:{user},error:null};},
  signOut:async()=>{A().session=null;emit("SIGNED_OUT",null);return {error:null};},
  };})(),
 channel(){return {on(){return this},subscribe(){return this}}}, removeChannel(){},
 storage:{from(){return {createSignedUrl:async()=>({data:{signedUrl:"about:blank"},error:null}),createSignedUrls:async(p)=>({data:p.map(()=>({signedUrl:"about:blank"})),error:null}),remove:async()=>({})}}},
 functions:{invoke:async()=>({data:null,error:null})},
 rpc:async(name)=>(globalThis.__boot?.fail&&name!=="current_user_is_system_admin"?{data:null,error:{message:"Failed to fetch"}}:{data:false,error:null}),
 from(table) {
   const f={};
   const rows=()=>{
     if(table==="workspace_members") return members.map(m=>({...m,user_profiles:profiles.find(p=>p.id===m.user_id)}));
     if(table==="user_profiles") return f.in?profiles.filter(p=>f.in.includes(p.id)):[profile];
     if(table==="app_error_logs") return [];
     return data[table]||[];
   };
   return new Proxy({}, {get(target,key,chain){
     if(key==="in") return (k,v)=>{f.in=v;return chain};
     if(key==="then") return async resolve=>{const b=globalThis.__boot||{}; if(table==="tasks"&&b.dataDelay) await new Promise(r=>setTimeout(r,b.dataDelay)); if(b.fail&&table!=="user_profiles") return resolve({data:null,error:{message:"Failed to fetch"}}); resolve({data:rows(),count:rows().length,error:null});};
     if(key==="maybeSingle"||key==="single")return async()=>{const b=globalThis.__boot||{}; if(b.fail&&table!=="user_profiles") return {data:null,error:{message:"Failed to fetch"}}; return {data:rows()[0]??null,error:null};};
     return ()=>chain;
   }});
 }
};`;

const dir = "scratch/etapa7-prihlaseni";
await mkdir(dir, { recursive: true });
const server = await createServer({ server: { host: "127.0.0.1", port: 0, open: false }, logLevel: "error" });
let browser;
const passed = [];
const ok = (name) => { passed.push(name); console.log("✓ " + name); };
const SIZES = [{ name: "desktop", width: 1440, height: 900 }, { name: "iphone", width: 390, height: 844, mobile: true }];

try {
  await server.listen();
  const origin = new URL(server.resolvedUrls.local[0]).origin;
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  const errors = [];

  const open = async (size, path = "/", { session = false, theme = "dark" } = {}) => {
    const context = await browser.newContext({
      viewport: { width: size.width, height: size.height }, hasTouch: Boolean(size.mobile), isMobile: Boolean(size.mobile),
      deviceScaleFactor: 2, serviceWorkers: "block",
    });
    await context.addInitScript(({ session, theme }) => {
      globalThis.__auth = { session: session ? { user: { id: "u-me", email: "test@example.invalid", user_metadata: {} } } : null, calls: [] };
      localStorage.setItem("lastWorkspaceId", "ws-a");
      localStorage.setItem("mt3:onboarding_done", "1");
      localStorage.setItem("mt3:settings", JSON.stringify({ themeMode: theme }));
    }, { session, theme });
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === "/src/supabase.js") return route.fulfill({ contentType: "application/javascript", body: fixture });
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    page.on("pageerror", (e) => errors.push(`${size.name}: ${e.message}`));
    await page.goto(origin + path);
    return { context, page };
  };
  const shot = async (page, name) => { await page.waitForTimeout(300); await page.screenshot({ path: `${dir}/${name}.png` }); };
  const calls = (page) => page.evaluate(() => globalThis.__auth.calls);
  const card = (page) => page.locator(".ag-card");
  const inApp = (page) => page.locator(".boot").waitFor({ state: "detached" }).then(() => page.locator(".ag-root").waitFor({ state: "detached" }));
  const noOverflow = async (page, label) => {
    const over = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    assert.ok(!over, `vodorovné přetečení: ${label}`);
  };

  for (const size of SIZES) {
    const S = size.name;
    // 1) Přihlášení heslem: chyby u polí, špatné heslo, úspěch a návrat na #tasks
    {
      const { context, page } = await open(size, "/#tasks");
      await card(page).getByRole("heading", { name: "Vítej zpátky" }).waitFor();
      await shot(page, `${S}-1-prihlaseni`);
      await noOverflow(page, `${S} přihlášení`);
      assert.equal(await page.locator(".ag-brand").count(), S === "desktop" ? 1 : 0, "panel značky jen na desktopu");
      if (S === "desktop") {
        const btn = page.getByRole("button", { name: "Přihlásit se", exact: true });
        await btn.hover();
        const st = await btn.evaluate((el) => { const c = getComputedStyle(el); return { img: c.backgroundImage, shadow: c.boxShadow }; });
        assert.equal(st.img, "none", "primární tlačítko má pod myší přechod ze starého stylu");
        assert.doesNotMatch(st.shadow, /227, 168, 80/, "stín ze starého jantarového stylu");
        ok("primární tlačítko v novém stylu i pod myší (bez starého přechodu)");
        await page.mouse.move(0, 0);
      }
      await page.getByRole("button", { name: "Přihlásit se", exact: true }).click();
      await page.getByText("Vyplň e-mail.").waitFor();
      await page.getByText("Vyplň heslo.").waitFor();
      assert.equal(await page.evaluate(() => document.activeElement?.id), "ag-email", "fokus na první chybě");
      ok(`${S}: prázdné přihlášení ukáže chyby u polí a zaměří e-mail`);
      await page.getByLabel("E-mail", { exact: true }).fill("spatny-email");
      await page.getByLabel("Heslo", { exact: true }).fill("x");
      await page.getByRole("button", { name: "Přihlásit se", exact: true }).click();
      await page.getByText("Zadej e-mail ve tvaru jmeno@domena.cz.").waitFor();
      await page.getByLabel("E-mail", { exact: true }).fill("Test@Example.invalid ");
      await page.getByRole("button", { name: "Přihlásit se", exact: true }).click();
      await page.getByText("Chybný e-mail nebo heslo.").waitFor();
      await shot(page, `${S}-1-spatne-heslo`);
      ok(`${S}: neplatný e-mail u pole, špatné heslo česky pod tlačítkem`);
      await page.getByRole("button", { name: "Zobrazit heslo" }).click();
      assert.equal(await page.getByLabel("Heslo", { exact: true }).getAttribute("type"), "text");
      await page.getByRole("button", { name: "Skrýt heslo" }).click();
      await page.getByLabel("Heslo", { exact: true }).fill("SpravneHeslo1");
      await page.getByRole("button", { name: "Přihlásit se", exact: true }).click();
      await inApp(page);
      const c = (await calls(page)).filter((x) => x.n === "password").pop();
      assert.equal(c.a.email, "test@example.invalid", "e-mail normalizovaný");
      await page.waitForTimeout(400);
      assert.match(page.url(), /#tasks$/, "zůstal na #tasks");
      ok(`${S}: přihlášení heslem otevře aplikaci na původní stránce`);
      await context.close();
    }

    // 2) Odkazem e-mailem: neznámý účet, úspěch, adresa s návratem
    {
      const { context, page } = await open(size, "/#project-detail?id=p1");
      await page.getByRole("button", { name: "Přihlásit se odkazem" }).click();
      await page.getByLabel("E-mail", { exact: true }).fill("neznamy@example.invalid");
      await page.getByRole("button", { name: "Poslat přihlašovací odkaz" }).click();
      await page.getByText(/nemáme účet/).waitFor();
      await page.getByRole("button", { name: "Vytvořit účet s tímto e-mailem" }).waitFor();
      ok(`${S}: odkaz na neexistující účet nabídne registraci`);
      await page.getByLabel("E-mail", { exact: true }).fill("test@example.invalid");
      await page.getByRole("button", { name: "Poslat přihlašovací odkaz" }).click();
      await card(page).getByRole("heading", { name: "Zkontroluj e-mail" }).waitFor();
      await page.getByText("test@example.invalid").waitFor();
      assert.ok(await page.getByRole("button", { name: /Poslat znovu za \d+ s/ }).isDisabled());
      await shot(page, `${S}-2-odkaz-odeslan`);
      const otp = (await calls(page)).filter((x) => x.n === "otp").pop();
      assert.equal(otp.a.options.shouldCreateUser, false);
      assert.equal(new URL(otp.a.options.emailRedirectTo).searchParams.get("next"), "project-detail?id=p1");
      ok(`${S}: odkaz e-mailem: obrazovka odeslání, odpočet, návrat na projekt v adrese odkazu`);
      await context.close();
    }

    // 3) Registrace: pravidla hesla, existující účet, úspěch
    {
      const { context, page } = await open(size, "/?invite=tok123");
      await page.getByText("Máš pozvánku do sdíleného prostoru").waitFor();
      ok(`${S}: pozvánka v adrese ukáže vysvětlení`);
      await page.getByRole("button", { name: "Zaregistrovat se", exact: true }).click();
      await card(page).getByRole("heading", { name: "Vytvoř si účet" }).waitFor();
      await page.getByLabel("Heslo", { exact: true }).fill("kratke");
      await shot(page, `${S}-3-registrace`);
      await page.getByRole("button", { name: "Vytvořit účet", exact: true }).click();
      await page.getByText("Vyplň jméno.").waitFor();
      await page.getByText("Heslo ještě nesplňuje pravidla níže.").waitFor();
      assert.equal(await page.evaluate(() => document.activeElement?.id), "ag-name");
      await page.getByLabel("Jméno a příjmení").fill("Jan Novák");
      await page.getByLabel("E-mail", { exact: true }).fill("existuje@example.invalid");
      await page.getByLabel("Heslo", { exact: true }).fill("DostatecneDlouhe1");
      await page.getByLabel("Heslo znovu").fill("DostatecneDlouhe1");
      assert.equal(await page.locator(".ag-rules li[data-ok]").count(), 3);
      await page.getByRole("button", { name: "Vytvořit účet", exact: true }).click();
      await page.getByText(/Účet s tímto e-mailem už existuje/).waitFor();
      ok(`${S}: registrace hlídá jméno a heslo a pozná existující účet`);
      await page.getByLabel("E-mail", { exact: true }).fill("novy@example.invalid");
      await page.getByRole("button", { name: "Vytvořit účet", exact: true }).click();
      await card(page).getByRole("heading", { name: "Potvrď e-mail" }).waitFor();
      const su = (await calls(page)).filter((x) => x.n === "signup").pop();
      assert.equal(su.a.options.data.display_name, "Jan Novák");
      assert.equal(new URL(su.a.options.emailRedirectTo).searchParams.get("invite"), "tok123", "pozvánka v potvrzovacím odkazu");
      await shot(page, `${S}-3-potvrd-email`);
      ok(`${S}: registrace odešle potvrzení se jménem a zachová pozvánku`);
      await context.close();
    }

    // 4) Zapomenuté heslo
    {
      const { context, page } = await open(size, "/");
      await page.getByRole("button", { name: "Zapomenuté heslo?" }).click();
      await card(page).getByRole("heading", { name: "Zapomenuté heslo" }).waitFor();
      await page.getByLabel("E-mail", { exact: true }).fill("test@example.invalid");
      await shot(page, `${S}-4-zapomenute`);
      await page.getByRole("button", { name: "Poslat odkaz pro obnovu" }).click();
      await page.getByText(/Pokud k adrese existuje účet/).waitFor();
      const r = (await calls(page)).filter((x) => x.n === "reset").pop();
      assert.equal(new URL(r.a.o.redirectTo).searchParams.get("reset"), "1");
      await page.getByRole("button", { name: "Použít jiný e-mail" }).click();
      await card(page).getByRole("heading", { name: "Zapomenuté heslo" }).waitFor();
      await page.getByRole("button", { name: "Zpět na přihlášení" }).click();
      await card(page).getByRole("heading", { name: "Vítej zpátky" }).waitFor();
      ok(`${S}: zapomenuté heslo pošle odkaz s reset=1 a jde se vrátit`);
      await context.close();
    }

    // 5) Nové heslo z odkazu: platný a vypršelý
    {
      const { context, page } = await open(size, "/?reset=1", { session: true });
      await card(page).getByRole("heading", { name: "Nové heslo" }).waitFor();
      await page.getByLabel("Nové heslo").fill("slabe");
      await page.getByRole("button", { name: "Uložit nové heslo" }).click();
      await page.getByText("Heslo ještě nesplňuje pravidla níže.").waitFor();
      await shot(page, `${S}-5-nove-heslo`);
      await page.getByLabel("Nové heslo").fill("NoveSilneHeslo2");
      await page.getByRole("button", { name: "Uložit nové heslo" }).click();
      await inApp(page);
      await page.waitForTimeout(300);
      assert.ok(!page.url().includes("reset=1"), "reset=1 zůstal v adrese");
      ok(`${S}: nové heslo z odkazu otevře aplikaci a uklidí adresu`);
      await context.close();
      const exp = await open(size, "/?reset=1");
      await exp.page.getByText("Odkaz už neplatí").waitFor();
      await shot(exp.page, `${S}-5-odkaz-vyprsel`);
      await exp.page.getByRole("button", { name: "Poslat nový odkaz" }).click();
      await card(exp.page).getByRole("heading", { name: "Zapomenuté heslo" }).waitFor();
      ok(`${S}: vypršelý odkaz pro obnovu nabídne nový`);
      await exp.context.close();
    }

    // 6) Chyba odkazu z e-mailu (vypršel)
    {
      const { context, page } = await open(size, "/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired");
      await page.getByText("Odkaz nefunguje").waitFor();
      await page.getByText(/vypršel nebo už byl použit/).waitFor();
      await shot(page, `${S}-6-chyba-odkazu`);
      ok(`${S}: vypršelý odkaz z e-mailu má srozumitelné vysvětlení`);
      await context.close();
    }
  }

  // 7) Světlý motiv
  {
    const { context, page } = await open(SIZES[0], "/", { theme: "light" });
    await card(page).waitFor();
    const bg = await page.evaluate(() => getComputedStyle(document.querySelector(".ag-root")).backgroundColor);
    assert.equal(bg, "rgb(248, 250, 249)");
    await shot(page, "desktop-7-svetly");
    const m = await open(SIZES[1], "/", { theme: "light" });
    await card(m.page).waitFor();
    await shot(m.page, "iphone-7-svetly");
    await m.context.close();
    ok("světlý motiv podle tokenů");
    await context.close();
  }

  // 8) Návrat po přihlášení z e-mailu (?next=)
  {
    const { context, page } = await open(SIZES[0], "/?next=notes", { session: true });
    await inApp(page);
    await page.waitForTimeout(500);
    const u = new URL(page.url());
    assert.equal(u.hash, "#notes");
    assert.equal(u.searchParams.get("next"), null);
    ok("po otevření odkazu z e-mailu otevře původní stránku a uklidí adresu");
    await context.close();
  }

  assert.deepEqual(errors, [], errors.join("\n"));
  console.log(`\nPřístup k účtu: ${passed.length} kontrol prošlo.`);
} finally {
  await browser?.close();
  await server.close();
}
