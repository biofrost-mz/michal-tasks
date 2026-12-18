// Real UI smoke test against an isolated, generated workspace. Reuses the RLS
// fixture identity and never changes the shared test workspace or Michal's data.
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {chromium} from "playwright";
import {createServer} from "vite";
import {admin,as,findUserByEmail,signIn,TEST_USERS} from "./lib.mjs";
const owner=await findUserByEmail(TEST_USERS.a);
assert(owner,"Existing RLS fixture identity required");
const auth=await signIn(TEST_USERS.a),A=as(auth),workspace=randomUUID(),project=randomUUID();
const stamp=workspace.slice(0,8),scope={workspace_id:workspace,owner:owner.id,created_by:owner.id};
let browser,server,checks=0;
function ok(response,message){assert(response.status>=200&&response.status<300,`${message} (${response.status})`);return response.data;}
async function waitFor(fn){for(let i=0;i<50;i++){const value=await fn();if(value)return value;await new Promise(r=>setTimeout(r,300));}throw Error("Database confirmation timed out");}
try{
 ok(await A.rest("workspaces",{method:"POST",body:{id:workspace,name:`Zentero phase4 ${stamp}`,created_by:owner.id}}),"create workspace");
 ok(await A.rest("workspace_members",{method:"POST",body:{workspace_id:workspace,user_id:owner.id,role:"owner"}}),"claim workspace");
 ok(await A.rest("projects",{method:"POST",body:{...scope,id:project,name:"Synthetic project",status:"active"}}),"seed project");
 server=await createServer({server:{host:"127.0.0.1",port:0,open:false},logLevel:"error"});await server.listen();const origin=new URL(server.resolvedUrls.local[0]).origin;
 browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined});
 const context=await browser.newContext({viewport:{width:390,height:900},hasTouch:true,serviceWorkers:"block"});
 await context.addInitScript(([session,space])=>{if(!localStorage.getItem("sb-kdzztkclpfgnjjqovkns-auth-token"))localStorage.setItem("sb-kdzztkclpfgnjjqovkns-auth-token",JSON.stringify(session));localStorage.setItem("lastWorkspaceId",space);localStorage.setItem("mt3:onboarding_done","1");},[auth.session,workspace]);
 const page=await context.newPage();page.setDefaultTimeout(45000);
 await page.goto(`${origin}/#quick-todos`,{waitUntil:"domcontentloaded",timeout:90000});
 const quick=page.locator(".qq-root");await quick.waitFor();await page.locator(".splash-overlay").waitFor({state:"detached"});
 const title=`Live quick ${stamp}`;
 await quick.getByRole("textbox",{name:"Co potřebuješ udělat?"}).fill(`${title} zítra !!!`);
 await quick.getByRole("button",{name:"Přidat položky",exact:true}).click();
 const row=await waitFor(async()=>ok(await A.rest(`quick_todos?workspace_id=eq.${workspace}&text=eq.${encodeURIComponent(title)}`),"read quick")?.[0]);assert.equal(row.priority,"high");checks++;
 await quick.locator(".quick-todo-swipe-card").filter({hasText:title}).getByRole("button",{name:"Označit jako hotové"}).click();
 await waitFor(async()=>ok(await A.rest(`quick_todos?id=eq.${row.id}`),"read archive")?.[0]?.done);checks++;
 await quick.getByRole("button",{name:/Archiv/}).click();await quick.getByRole("button",{name:"Obnovit",exact:true}).click();
 await waitFor(async()=>ok(await A.rest(`quick_todos?id=eq.${row.id}`),"read restored")?.[0]?.done===false);checks++;
 await page.evaluate(()=>location.hash="#notes");const library=page.locator(".nl-library");await library.waitFor();await library.getByRole("button",{name:"Nová poznámka"}).click();
 const dialog=page.getByRole("dialog");await dialog.getByText("Prázdná poznámka",{exact:true}).click();const noteTitle=`Live note ${stamp}`;await dialog.getByLabel("Název",{exact:true}).fill(noteTitle);await dialog.locator(".note-ce").fill("Synthetic note template");await dialog.getByRole("button",{name:"Vytvořit poznámku"}).click();
 await page.locator('input[placeholder="Nová poznámka"]').waitFor();await waitFor(async()=>ok(await A.rest(`notes?workspace_id=eq.${workspace}&title=eq.${encodeURIComponent(noteTitle)}`),"read note")?.[0]?.content?.includes("Synthetic note template"));checks++;
 await page.locator(".note-ce").last().fill("Synthetic immediate edit");await page.evaluate(()=>location.hash="#tasks");await waitFor(async()=>ok(await A.rest(`notes?workspace_id=eq.${workspace}&title=eq.${encodeURIComponent(noteTitle)}`),"check saved note")?.[0]?.content?.includes("Synthetic immediate edit"));checks++;
 console.log(`PHASE 4 LIVE OK ${checks} checks`);
}finally{
 await browser?.close();await server?.close();
 // Only records with the generated workspace id are eligible for cleanup.
 for(const table of ["quick_todos","notes","tasks","tags","projects","workspace_members"])await admin(`/rest/v1/${table}?workspace_id=eq.${workspace}`,{method:"DELETE"});
 ok(await admin(`/rest/v1/workspaces?id=eq.${workspace}`,{method:"DELETE"}),"fixture cleanup");console.log("Fixture workspace cleaned");
}
