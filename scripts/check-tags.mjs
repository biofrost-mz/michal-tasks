import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";

// Only the isolated Playwright context receives this module. No requests to a live account.
const fixture = `
const user = {id:"local-test",email:"test@example.invalid",user_metadata:{display_name:"Staré jméno"}};
const profile = {...user,display_name:localStorage.getItem("mock-name")||(innerWidth===1024?null:"Jan Šíma"),onboarded_at:"2026-01-01"};
const ws = {id:"demo",name:"Studio Forma"};
const member = {workspaces:ws,workspace_id:ws.id,user_id:user.id,role:innerWidth===320?"viewer":innerWidth===1024?"member":innerWidth===768?"admin":"owner"};
const members=[member,{user_id:"eva",role:"member",workspace_id:"demo",joined_at:"2026-03-01"},{user_id:"adam",role:"admin",workspace_id:"demo"},{user_id:"dan",role:"viewer",workspace_id:"demo"}];
const profiles=[profile,{id:"eva",email:"eva@example.invalid",display_name:"Eva Malá"},{id:"adam",display_name:"Adam Starý"},{id:"dan",display_name:"Daniel Černý"}]
const tasks=[{id:"task1",title:"Předat návrh",status:"todo",workspace_id:"demo",assignee_user_id:"eva"},{id:"task2",title:"Doladit výběr",status:"doing",workspace_id:"demo",assignee_user_id:"eva"}];
const tags=[{id:"blue",name:"Návrhy",color:"#2563eb",workspace_id:ws.id},{id:"red",name:"Revize",color:"#f00a45",workspace_id:ws.id}];
const links=[{task_id:"task1",tag_id:"blue",owner:user.id}];
window.writes=[]
let directory=[];
export const supabase = {
 auth:{getSession:async()=>({data:{session:{user}}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
 channel(){return {on(){return this},subscribe(){return this}}}, removeChannel(){},
 rpc:async(name,args)=>{
   if(name!=="save_directory_entry")return {data:false};
   const {p_space,p_id,p_entry}=args;
   directory=directory.filter(e=>e.id!==p_id);
   if(p_entry) directory.push({...p_entry,id:p_id,workspace_id:p_space,revision:"v1"});
   window.directory=directory;
   return {data:p_entry?"v1":null};
 },
 from(table) {
   const rows = ({workspace_members:members,user_profiles:profiles,tasks,tags,task_tags:links,directory_entries:directory,
     directory_links:directory.flatMap(e=>e.tasks.map(task_id=>({workspace_id:e.workspace_id,entry_id:e.id,task_id,directory_entries:{revision:e.revision}})))})[table]||[];
   const filters={}
   let patch,remove,create
   function result(){
     const selected=rows.filter(row=>Object.entries(filters).every(([key,v])=>row[key]===v))
     if ((patch||remove||create)&&["tags","task_tags"].includes(table)){
       window.writes.push({table,filters,patch,remove,create})
       if(window.reject||table==="tags"&&!create&&filters.workspace_id!==ws.id)return {data:[],error:{code:"denied"}}
       if(create){const items=[].concat(create);rows.push(...items);return {data:items}}
       for(const row of selected)if(remove)rows.splice(rows.indexOf(row),1);else Object.assign(row,patch)
     }
     return {data:selected,count:1,error:null}
   }
   return new Proxy({}, {get(target,key,chain){
     if(key==="eq")return (k,v)=>{filters[k]=v;return chain};
     if(key==="update")return data=>{patch=data;return chain};
     if(key==="insert")return data=>{create=data;return chain};
     if(key==="delete")return ()=>{remove=true;return chain};
     if(key==="then")return async resolve=>resolve(result());
     if(key==="maybeSingle"||key==="single")return async()=>{const r=result();return {...r,data:r.data[0]??null}};
     return ()=>chain;
   }});
 }
};`;
const dir = "scratch/etapa2-tags";
await mkdir(dir, { recursive: true });
const server = await createServer({
  server: { host: "127.0.0.1", port: 0, open: false },
  logLevel: "error",
});
let browser;
try {
  await server.listen();
  const origin = new URL(server.resolvedUrls.local[0]).origin;
  browser = await chromium.launch({
    executablePath:
      process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
  });
  const errors = [];
  for (const width of [1440, 390, 320, 767, 768, 1024]) {
    const context = await browser.newContext({
      viewport: { width, height: 950 },
      colorScheme: width === 390 || width === 1024 ? "dark" : "light",
      hasTouch: width < 768,
      serviceWorkers: "block",
    });
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === "/src/supabase.js")
        return route.fulfill({
          contentType: "application/javascript",
          body: fixture,
        });
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(16000);
    page.setDefaultNavigationTimeout(45000);
    page.on("console", (m) => {
      if (m.type() === "error" && !m.text().includes("Failed to load resource"))
        errors.push(m.text().slice(0, 320));
    });
    page.on("pageerror", (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    const button = (name, p = page) =>
      p.getByRole("button", { name, exact: true });
    const snap = async (label) => {
      await page.locator(".boot").waitFor({ state: "detached" });
      await page.evaluate(() => document.fonts.ready);

      await page.waitForTimeout(200);
      await page.screenshot({ path: dir + "/" + label + width + ".png" });
      const overflow = await page
        .locator(
          ".tg-body,.tg-row,.tg-filters,.tg-detail,.tg-panel,.tg-main,.tg-body>header,.zt-dialog,.zt-body,.tg-stack",
        )
        .evaluateAll((els) =>
          els
            .filter(
              (e) =>
                e.scrollWidth > e.clientWidth + 1 ||
                e.getBoundingClientRect().right > innerWidth + 1,
            )
            .map((e) => [e.className, e.scrollWidth, e.clientWidth]),
        );
      assert.deepEqual(overflow, [], label + width + JSON.stringify(overflow));
    };

    const root = page.locator(".tg-root");
    const dialog = page.getByRole("dialog");
    const row = (name) => root.locator(".tg-main").filter({ hasText: name });
    const hide = () => dialog.waitFor({ state: "detached" });
    const close = async () => {
      await button("Zavřít", dialog).click();
      await hide();
    };
    await page.goto(origin + "/#tags");
    await row("Návrhy").waitFor();
    await snap("app");
    if ([1440,390,320].includes(width)) {
      const press=async el=>width<768?el.tap():el.click();
      await press(button("Lidé a firmy"));
      await dialog.getByPlaceholder("Hledat jméno, firmu nebo štítek").waitFor();
      if(width===320) assert.equal(await button("Nový kontakt").count(),0);
      else {
        await press(dialog.locator(".dir-row").filter({hasText:"Návrhy"}));
        await dialog.getByLabel("Název nebo jméno").fill("Studio Forma");
        await press(dialog.getByRole("radiogroup",{name:"Typ kontaktu"}).getByText("Firma",{exact:true}));
        await press(dialog.locator(".dir-row[aria-pressed=true]").first());
        await dialog.getByText("Úkoly · 0").waitFor();
        await dialog.getByPlaceholder("Vyhledat další úkol nebo poznámku").fill("Předat");
        await press(dialog.locator(".dir-row[aria-pressed=false]").first());
        await dialog.getByPlaceholder("Vyhledat další úkol nebo poznámku").fill("");
        await press(dialog.locator(".dir-style summary"));
        await press(button("Piktogram · Vývoj",dialog));
        await press(button("Barva · Fialová",dialog));
        await snap("directory-edit");
        const image = await page.evaluate(() => {
          const canvas = document.createElement("canvas");
          canvas.getContext("2d").fillRect(0,0,50,50);
          return canvas.toDataURL().split(",")[1];
        });
        await dialog.locator(".dir-style input[type=file]").setInputFiles({
          name: "logo.png", mimeType: "image/png", buffer: Buffer.from(image,"base64"),
        });
        await dialog.getByText("Změnit obrázek").waitFor();
        await press(button("Odebrat obrázek",dialog));
        await press(button("Piktogram · Vývoj",dialog));
        await press(button("Vytvořit a propojit"));
        await dialog.getByText("Předat návrh",{exact:true}).waitFor();
        await dialog.locator(".dir-role .lucide-code-xml").waitFor();
        assert.equal(await dialog.locator(".dir-role .dir-mark").evaluate(el=>el.style.getPropertyValue("--dir-tone")), "#7552cf");
        await snap("directory");
        await press(button("Připravit na schůzku"));
        await dialog.locator(".dir-agenda").filter({hasText:"Předat návrh"}).waitFor();
        await press(button("Zpět",dialog));
        await press(dialog.getByRole("button",{name:/Vrátit vytvoření/}));
        await dialog.getByText("Adresář je zatím prázdný.").waitFor();
        await press(button("Nový kontakt"));
        const name = dialog.getByLabel("Název nebo jméno");
        await name.fill("Eva Nová");
        const chooseCompany = async () => {
          await press(dialog.getByRole("combobox").filter({hasText:"Bez firmy"}));
          if(width===390) {
            const row = page.locator(".zt-choice:visible").first();
            await row.waitFor();
            assert.ok(await row.evaluate(el=>parseFloat(getComputedStyle(el).paddingInlineStart)>=12));
            await snap("company-options");
          }
          await press(page.getByRole("option",{name:"Nová firma"}));
        };
        await chooseCompany();
        await dialog.getByLabel("Název firmy").fill("Studio Iris");
        await press(button("Vytvořit a vybrat"));
        await dialog.getByRole("combobox").filter({hasText:"Studio Iris"}).waitFor();
        assert.equal(await name.inputValue(),"Eva Nová");
        await press(button("Uložit"));
        await dialog.locator(".dir-role").waitFor();
        const saved = await page.evaluate(()=>window.directory);
        assert.equal(saved.length,2);
        assert.equal(saved[1].company_id,saved[0].id);
        assert.equal(saved[0].kind,"company");
        await snap("company-person");
      }
      await press(button("Zavřít",dialog));
      await hide();
    }
    await root.getByLabel("Hledat štítek").fill("navrh");
    assert.equal(await root.locator(".tg-main").count(), 1);
    await row("Návrhy").click();
    await root.getByText("Předat návrh", { exact: true }).waitFor();
    if (width === 320) {
      assert.equal(await button("Nový štítek").count(), 0);
      assert.equal(await button("Upravit").count(), 0);
      assert.equal(await button("Přiřadit").count(), 0);
    } else {
      await button("Přiřadit").click();
      await dialog.getByText("Doladit výběr").click();
      await button("Přiřadit", dialog).click();
      await hide();
      assert.match(await row("Návrhy").innerText(), /2×/);
      await button("Nový štítek").click();
      const input = dialog.getByLabel("Název štítku", { exact: true });
      await input.fill(" NAVRHY ");
      assert(await button("Uložit", dialog).isDisabled());
      await input.fill("Porady");
      await button("Káva", dialog).click();
      await button("Žlutá", dialog).click();
      await snap("editor");
      if (width === 1440) {
        await page.evaluate(() => (window.reject = true));
        await button("Uložit", dialog).click();
        await dialog.getByRole("alert").waitFor();
        assert.equal(await input.inputValue(), "Porady");
        await page.evaluate(() => (window.reject = false));
      }
      await button("Uložit", dialog).click();
      await hide();
      await row("Porady").waitFor();
      await button("Možnosti · Porady").click();
      await button("Upravit štítek", dialog).click();
      await input.fill("Setkání");
      await button("Uložit", dialog).click();
      await hide();
      await row("Setkání").waitFor();
      await button("Možnosti · Setkání").click();
      await button("Smazat štítek", dialog).click();
      await button("Smazat pro všechny", dialog).click();
      await hide();
      assert.equal(await row("Setkání").count(), 0);
      const writes = await page.evaluate(() => window.writes);
      assert.equal(writes[0].create.tag_id, "blue");
      assert.equal(writes[0].create.task_id, "task2");
      assert.deepEqual(writes.at(-1).filters, {
        id: writes[1].create[0].id,
        workspace_id: "demo",
      });
      assert(!writes.some((w) => w.table === "task_tags" && w.remove));
    }
    await page.goto(origin + "/?tags-demo=1");
    await row("Design").waitFor();
    await snap("demo");
    await row("Design").click();
    await root
      .locator(".zt-segments label")
      .filter({ hasText: "Přehled" })
      .click();
    await snap("overview");
    if (await dialog.count()) await close();
    await button("Kombinace").click();
    await button("Design", dialog).click();
    await button("Web", dialog).click();
    await dialog.getByText("Otevřené úkoly · 3").waitFor();
    await dialog.getByLabel("Název kombinace").fill("Webdesign");
    await dialog.getByRole("switch").click();
    await snap("combo");
    await button("Uložit kombinaci").click();
    await hide();
    await page.reload();
    await button("Webdesign").waitFor();
    await button("Knihovna sad").click();
    await snap("library");
    await dialog.getByText("Kreativní studio").click();
    await dialog.getByRole("button", { name: /Přidat štítky/ }).click();
    await hide();
    await row("Brief").waitFor();
    await button("Možnosti · Brief").click();
    await button("Archivovat u mě").click();
    await hide();
    await button("Archiv").click();
    await row("Brief").waitFor();
    await button("Možnosti · Brief").click();
    await button("Vrátit z archivu").click();
    await hide();
    await button("Všechny").click();
    await row("Brief").waitFor();
    await context.close();
    console.log(width, "OK");
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
