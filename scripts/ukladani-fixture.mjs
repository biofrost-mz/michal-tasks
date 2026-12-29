// Smyšlená data a stavová náhrada databáze pro check-ukladani.mjs. Žádný živý účet.
// `window.__db` je „server“, `window.__net.fail` napodobí výpadek spojení.
export default String.raw`
const user={id:"local-test",email:"test@example.invalid",user_metadata:{display_name:"Jan Šíma"}};
const W="ws-a";const iso=(d=0)=>{const x=new Date();x.setDate(x.getDate()+d);return x.toISOString()};const day=d=>iso(d).slice(0,10);
const base={workspace_id:W,owner:user.id};const N=8;
const titles=["Odeslat nabídku","Zkontrolovat faktury","Objednat materiál na plot","Připravit podklady pro účetní","Zavolat do servisu","Naplánovat dovolenou","Opravit kapající kohoutek","Napsat zprávu z jednání"];
const db=window.__db={
 workspaces:[{id:W,name:"Osobní",created_at:iso(-90),owner:user.id,is_personal:true}],
 workspace_members:[{workspaces:{id:W,name:"Osobní",created_at:iso(-90),is_personal:true},user_profiles:{...user,display_name:"Jan Šíma"},workspace_id:W,user_id:user.id,role:"owner",joined_at:iso(-90)}],
 user_profiles:[{id:user.id,email:user.email,display_name:"Jan Šíma",onboarded_at:iso(-90)}],
 projects:[["p1","Rekonstrukce chaty","#5ab0ff"],["p2","Domácnost","#17aa84"],["p3","Práce","#f5a623"]].map(([id,name,color],i)=>({...base,id,name,color,status:"active",position:i,created_at:iso(-40),updated_at:iso(-1)})),
 tasks:Array.from({length:N},(_,i)=>({...base,id:"t"+i,title:titles[i%8]+(i>7?" "+(i+1):""),description:i%3?"":"Popis úkolu s podrobnostmi.",status:i%9===8?"done":i%5===2?"doing":i%7===6?"waiting":"todo",priority:["high","medium","low",null][i%4],due_date:i%4===3?null:day(i%6-2),project_id:[ "p1","p2","p3",null][i%4],position:(i+1)*1000,created_at:iso(-20+i%15),updated_at:iso(-1),completed_at:i%9===8?iso(-1):null,estimate_minutes:i%3?30:null,recurrence:i===0?"weekly":null,subtasks:i===0?[{id:"s1",text:"Doplnit cenu",done:true},{id:"s2",text:"Poslat ke kontrole",done:false}]:[]})),
 tags:[{...base,id:"g1",name:"Rychlé",color:"#17aa84",created_at:iso(-9)}],task_tags:[{task_id:"t0",tag_id:"g1",owner:user.id}],
 notes:[{...base,id:"n1",title:"Schůzka s řemeslníkem",content:"<h2>Zadání</h2><p>Probrat rozpočet a termíny.</p>",status:"active",pinned:true,tags:["Chata"],created_at:iso(-3),updated_at:iso(-1)},{...base,id:"n2",title:"Nápady na dárky",content:"<p>Kniha, hrnek, výlet.</p>",status:"active",created_at:iso(-8),updated_at:iso(-5)}],
 quick_todos:[{...base,id:"q1",text:"Koupit žárovky",done:false,created_at:iso(-1)},{...base,id:"q2",text:"Zavolat mámě",done:false,created_at:iso(-2)}],
};
window.__net={calls:[],fail:null};
const chans=window.__chans=[];
const q=table=>{const rows=db[table]||(db[table]=[]);const f=[];let op="select",val,one=false,lim;
 const run=async()=>{const n=window.__net;n.calls.push({op,table,t:Math.round(performance.now()),val:op==="select"?undefined:val});

  if(n.fail&&n.fail(op,table,val))return {data:null,error:{message:"TypeError: Failed to fetch",code:""}};
  let sel=rows.filter(r=>f.every(t=>t(r)));

  if(op==="insert"||op==="upsert"){sel=[].concat(val).map(v=>{const o=rows.find(r=>r.id&&r.id===v.id);if(o&&op==="upsert"){Object.assign(o,v);return o}const c={created_at:iso(),updated_at:iso(),...v};rows.push(c);return c})}

  if(op==="update")sel.forEach(r=>Object.assign(r,val));if(op==="delete")sel.forEach(r=>rows.splice(rows.indexOf(r),1));

  if(lim)sel=sel.slice(0,lim);sel=structuredClone(sel);return one?{data:sel[0]??null,error:null}:{data:sel,count:sel.length,error:null}};
 const p=new Proxy({},{get(_,k,c){

  if(k==="eq")return(a,b)=>{f.push(r=>r[a]===b);return c};if(k==="neq")return(a,b)=>{f.push(r=>r[a]!==b);return c};if(k==="in")return(a,b)=>{f.push(r=>b.includes(r[a]));return c};

  if(k==="is")return(a,b)=>{f.push(r=>(r[a]??null)===b);return c};if(k==="limit")return n=>{lim=n;return c};

  if(["insert","upsert","update"].includes(k))return v=>{op=k;val=v;return c};if(k==="delete")return()=>{op=k;return c};

  if(k==="single"||k==="maybeSingle")return()=>{one=true;return c};if(k==="then")return(a,b)=>run().then(a,b);return()=>c}});return p};
export const supabase={auth:{getSession:async()=>({data:{session:{user,access_token:"x"}}}),getUser:async()=>({data:{user}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),signOut:async()=>({})},
 channel(name){const c={name,h:[],on(_e,_f,h){c.h.push(h);return c},subscribe(cb){cb?.("SUBSCRIBED");return c}};chans.push(c);return c},removeChannel(){},
 rpc:async (m,args)=>{
  if(m==="patch_task_checked"){
    const {data,error}=await q("tasks").update(args.p_patch).eq("id",args.p_task).eq("workspace_id",args.p_space);
    return {data:!!data?.length,error:error||(!data?.length?{code:"P0002"}:null)};
  }
  return {data:m==="current_user_is_system_admin"?false:null,error:null}},from:q,functions:{invoke:async(n,o)=>window.__ai?.(o?.body)??{data:null,error:{message:"off"}}},
 storage:{from:()=>({createSignedUrl:async()=>({data:null,error:{message:"off"}})})}};
`;
