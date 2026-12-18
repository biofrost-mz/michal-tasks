// Isolated live proof of the additive task detail fields under current workspace RLS.
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {admin,as,findUserByEmail,setMember,signIn,TEST_USERS} from "./lib.mjs";
const owner=await findUserByEmail(TEST_USERS.a),viewer=await findUserByEmail(TEST_USERS.b),member=await findUserByEmail(TEST_USERS.c);
assert(owner&&viewer&&member,"Existing RLS fixture identities required");
const A=as(await signIn(TEST_USERS.a)),B=as(await signIn(TEST_USERS.b)),C=as(await signIn(TEST_USERS.c));
const workspace=randomUUID(),id=randomUUID();let checks=0;
const headers={Prefer:"return=representation"};
function ok(response,message){assert(response.status>=200&&response.status<300,`${message} (${response.status})`);checks++;return response.data;}
const path=`tasks?id=eq.${id}&workspace_id=eq.${workspace}`;
const context={people:["Eva Malá","Jan Šíma"],reason:"Potvrzení návrhu",summary:"Eva Malá, Jan Šíma: Potvrzení návrhu"};
const read=async client=>(await client.rest(path)).data?.[0];
try{
 ok(await A.rest("workspaces",{method:"POST",body:{id:workspace,name:`Task detail test ${workspace}`,created_by:owner.id}}),"create workspace");
 ok(await A.rest("workspace_members",{method:"POST",body:{workspace_id:workspace,user_id:owner.id,role:"owner"}}),"claim workspace");
 ok(await setMember(workspace,viewer.id,"viewer"),"add viewer");ok(await setMember(workspace,member.id,"member"),"add editor");
 ok(await A.rest("tasks",{method:"POST",body:{id,workspace_id:workspace,owner:owner.id,created_by:owner.id,title:"Synthetic detail",status:"todo",waiting_for:"Legacy waiting"}}),"create legacy task");
 const prev=await read(C);assert.equal(prev.waiting_for,"Legacy waiting");assert.equal(prev.estimate_minutes,null);checks++;
 ok(await C.rest(path,{method:"PATCH",headers,body:{estimate_minutes:45,waiting_for:context.summary,waiting_context:context,status:"waiting"}}),"editor saves detail");
 const saved=await read(A);assert.equal(saved.estimate_minutes,45);assert.deepEqual(saved.waiting_context,context);checks++;
 const denied=await B.rest(path,{method:"PATCH",headers,body:{estimate_minutes:90}});assert(denied.status>=400||denied.data?.length===0);checks++;
 assert.equal((await read(C)).estimate_minutes,45);checks++;
 const invalid=await C.rest(path,{method:"PATCH",headers,body:{estimate_minutes:0}});assert(invalid.status>=400);checks++;
 const invalidContext=await C.rest(path,{method:"PATCH",headers,body:{waiting_context:{}}});assert(invalidContext.status>=400);checks++;
 ok(await C.rest(path,{method:"PATCH",headers,body:{waiting_for:null,waiting_context:null,estimate_minutes:null,status:"doing"}}),"clear waiting and estimate");
 const cleared=await read(A);assert.equal(cleared.waiting_context,null);assert.equal(cleared.estimate_minutes,null);checks++;
 console.log(`TASK DETAIL LIVE OK ${checks} checks`);
}finally{
 for(const table of ["tasks","workspace_members"])await admin(`/rest/v1/${table}?workspace_id=eq.${workspace}`,{method:"DELETE"});
 const response=await admin(`/rest/v1/workspaces?id=eq.${workspace}`,{method:"DELETE"});assert(response.status<300,"cleanup failed");console.log("Fixture workspace cleaned");
}
