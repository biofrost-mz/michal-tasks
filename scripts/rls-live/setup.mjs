// Idempotentně založí testovací účty A, B, C a testovací prostor (A = owner, B = admin, C = member).
import { TEST_USERS, ensureUser, ensureTestWorkspace, setMember } from "./lib.mjs";

const a = await ensureUser(TEST_USERS.a, "Test A (owner)");
const b = await ensureUser(TEST_USERS.b, "Test B");
const c = await ensureUser(TEST_USERS.c, "Test C");
const wsId = await ensureTestWorkspace(a.id);
await setMember(wsId, b.id, "admin");
await setMember(wsId, c.id, "member");
console.log(JSON.stringify({ a: a.id, b: b.id, c: c.id, workspace: wsId }, null, 2));
