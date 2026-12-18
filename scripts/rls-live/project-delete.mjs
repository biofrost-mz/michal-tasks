// Isolated live proof of project deletion rights and linked task preservation.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { admin, as, findUserByEmail, setMember, signIn, TEST_USERS } from "./lib.mjs";

const owner = await findUserByEmail(TEST_USERS.a);
const administrator = await findUserByEmail(TEST_USERS.b);
const member = await findUserByEmail(TEST_USERS.c);
assert(owner && administrator && member);
const A = as(await signIn(TEST_USERS.a));
const B = as(await signIn(TEST_USERS.b));
const C = as(await signIn(TEST_USERS.c));
const workspace = randomUUID();
const project = randomUUID(), task = randomUUID();
const headers = { Prefer: "return=representation" };
let checks = 0;
const path = `projects?id=eq.${project}&workspace_id=eq.${workspace}`;
function success(response) {
  assert(response.status >= 200 && response.status < 300, JSON.stringify(response));
  checks++;
  return response.data;
}
try {
  success(await A.rest("workspaces", {method:"POST",body:{id:workspace,name:"Synthetic deletion test",created_by:owner.id}}));
  success(await A.rest("workspace_members",{method:"POST",body:{workspace_id:workspace,user_id:owner.id,role:"owner"}}));
  success(await setMember(workspace,administrator.id,"admin"));
  success(await setMember(workspace,member.id,"member"));
  const create = () => A.rest("projects",{method:"POST",body:{id:project,workspace_id:workspace,owner:owner.id,created_by:owner.id,name:"Synthetic project",status:"active"}});
  success(await create());
  success(await A.rest("tasks",{method:"POST",body:{id:task,workspace_id:workspace,owner:owner.id,created_by:owner.id,title:"Synthetic task",status:"todo",project_id:project}}));
  assert.equal(success(await C.rest(path,{method:"PATCH",headers,body:{name:"Member edit",status:"archived"}}))[0].status,"archived");
  assert((await C.rest(path,{method:"PATCH",headers,body:{status:"deleted"}})).status >= 400); checks++;
  const denied = await C.rest(path,{method:"DELETE",headers});
  assert(denied.status >= 400 || denied.data?.length === 0); checks++;
  assert.equal(success(await A.rest(path))[0].status,"archived");
  assert.equal(success(await B.rest(path,{method:"PATCH",headers,body:{status:"deleted"}}))[0].status,"deleted");
  assert.equal(success(await C.rest(path,{method:"PATCH",headers,body:{status:"active"}}))[0].status,"active");
  assert.equal(success(await A.rest(path,{method:"PATCH",headers,body:{status:"deleted"}}))[0].status,"deleted");
  assert.equal(success(await B.rest(path,{method:"DELETE",headers}))[0].id,project);
  assert.equal(success(await A.rest(`tasks?id=eq.${task}`))[0].project_id,null);
  success(await create());
  assert.equal(success(await A.rest(path,{method:"DELETE",headers}))[0].id,project);
  console.log(`PROJECT DELETE LIVE OK ${checks} checks`);
} finally {
  for (const table of ["tasks","projects","workspace_members"]) await admin(`/rest/v1/${table}?workspace_id=eq.${workspace}`,{method:"DELETE"});
  const response = await admin(`/rest/v1/workspaces?id=eq.${workspace}`,{method:"DELETE"});
  assert(response.status < 300,"cleanup failed");
  console.log("Fixture workspace cleaned");
}
