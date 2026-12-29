// Nový obal (etapa 3) v izolovaném kontextu Playwrightu s falešnou Supabase. Žádná živá data.
export const fixture = `
const user = {id:"local-test",email:"test@example.invalid",user_metadata:{display_name:"Jan Šíma"}};
const profile = {...user,display_name:"Jan Šíma",onboarded_at:"2026-01-01"};
const spaces = [{id:"ws-a",name:"Studio Forma"},{id:"ws-b",name:"Domácnost a velmi dlouhý název prostoru"}];
const today = new Date().toISOString().slice(0,10);
const data = {
  "ws-a": {
    projects:[{id:"p1",name:"Web Forma",color:"#5ab0ff",status:"active",workspace_id:"ws-a",owner:user.id}],
    tasks:[{id:"t1",title:"Odeslat nabídku",status:"waiting",priority:"high",due_date:today,project_id:"p1",workspace_id:"ws-a",owner:user.id,position:0,waiting_for:"Potvrzení rozpočtu",description:"Připravit nabídku ke schválení.",subtasks:Array.from({length:10},(_,i)=>({id:"sub"+i,text:"Krok "+(i+1),done:i===0})),phases:[{id:"phase1",text:"Odeslán návrh",date:Date.now()}]},
           {id:"t2",title:"Zkontrolovat faktury",status:"todo",priority:"medium",workspace_id:"ws-a",owner:user.id,position:1}],
    quick_todos:[{id:"q1",text:"Zavolat účetní",done:false,workspace_id:"ws-a",owner:user.id}],
  },
  "ws-b": {
    projects:[], tasks:[{id:"t9",title:"Koupit mléko",status:"todo",priority:"low",workspace_id:"ws-b",owner:user.id,position:0},
      {id:"t8",title:"Pomalý úkol",status:"todo",priority:"low",workspace_id:"ws-b",owner:user.id,position:1}], quick_todos:[],
  },
};
const members = spaces.map(ws=>({workspaces:{...ws,created_at:"2026-01-01"},workspace_id:ws.id,user_id:user.id,role:ws.id==="ws-a"?(innerWidth===320?"viewer":"owner"):"member",joined_at:"2026-01-01"}));
window.writes=[];
export const supabase = {
 auth:{getSession:async()=>({data:{session:{user}}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
 channel(){return {on(){return this},subscribe(){return this}}}, removeChannel(){},
 async rpc(name,args) {
   if(name!=="patch_task_checked")return {data:false};
   const {data,error}=await supabase.from("tasks").update(args.p_patch)
     .eq("id",args.p_task).eq("workspace_id",args.p_space).select("id");
   return {data:!!data?.length,error:error||(!data?.length?{code:"P0002"}:null)};
 },
 from(table) {
   const f={}; let patch;
   const rows=()=>{
     if(f.in&&f.ilike){
       const col=f.ilike?.[0]; const re=f.ilike?new RegExp(f.ilike[1].replace(/^%|%$/g,"").replace(/[.*+?^\${}()|[\]\\]/g,"\\$&"),"i"):null;
       return f.in.flatMap(ws=>data[ws]?.[table]||[]).filter(r=>r.status!=="deleted"&&(!re||re.test(r[col]||"")));
     }
     if(table==="workspace_members") return f.workspace_id?members.filter(m=>m.workspace_id===f.workspace_id).map(m=>({...m,user_profiles:profile})):members;
     if(table==="user_profiles") return [profile];
     const ws=f.workspace_id; const list=ws&&data[ws]?.[table]?data[ws][table]:Object.values(data).flatMap(d=>d[table]||[]); return f.id?list.filter(row=>row.id===f.id):ws?list:[];
   };
   return new Proxy({}, {get(target,key,chain){
     if(key==="update")return v=>{patch=v;return chain};
     if(key==="eq") return (k,v)=>{f[k]=v;return chain};
     if(key==="in") return (k,v)=>{f.in=v;return chain};
     if(key==="ilike") return (k,v)=>{f.ilike=[k,v];window.searchCalls=(window.searchCalls||0)+1;return chain};
     if(key==="limit"&&f.ilike) return async()=>{ if(/pomal/i.test(f.ilike[1])) await new Promise(r=>setTimeout(r,1500)); return {data:rows(),error:null}; };
     if(key==="then") return async resolve=>{const selected=rows();if(patch){window.writes.push({table,filters:{...f},patch});if(window.reject)return resolve({data:[],error:{code:"denied",message:"denied"}});for(const row of selected)Object.assign(row,patch);}return resolve({data:selected,count:selected.length,error:null});};
     if(key==="maybeSingle"||key==="single")return async()=>({data:rows()[0]??null,error:null});
     return ()=>chain;
   }});
 }
};`;
