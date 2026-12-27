// In-memory transport for browser fixtures. Real RPC and RLS run in test:databaze.
export const planRpc = `
const previousRpc=supabase.rpc
const events=[]
supabase.rpc=async(method,args)=>{
 if(method!=="patch_work_plan"&&method!=="accept_schedule_proposal")return previousRpc(method,args)
 const {p_user:user_id,p_workspace:workspace_id,p_changes}=args
 if(window.reject||user_id!==user.id)return {error:{code:"42501"}}
 const owner={user_id,workspace_id}
 const table=supabase.from("personal_work_plans")
 const {data:old}=await table.select().match(owner).maybeSingle()
 if(method==="accept_schedule_proposal"&&args.p_revision!==(old?.revision??null))return {error:{code:"PT409"}}
 const plan=structuredClone(old?.plan||{dates:{},exceptions:{}})
 for(const {field,item,after} of p_changes){
   const target=item===null?plan:(plan[field]??={})
   const key=item??field
   events.unshift({id:events.length+1,workspace_id,field,item,old_value:target[key],new_value:after,occurred_at:new Date().toISOString()})
   if(after===null)delete target[key];else target[key]=after
 }
 const payload={...owner,plan,revision:crypto.randomUUID()}
 return old?table.update(payload).match(owner).eq("revision",old.revision).select().maybeSingle():table.insert(payload).select().maybeSingle()
}
`;
