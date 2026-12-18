// Idempotentně založí testovací účty A, B a testovací prostor (A = owner, B = admin).
import { TEST_USERS, ensureUser, ensureTestWorkspace, setMember } from "./lib.mjs";

const a = await ensureUser(TEST_USERS.a, "Test A (owner)");
const b = await ensureUser(TEST_USERS.b, "Test B");
const wsId = await ensureTestWorkspace(a.id);
await setMember(wsId, b.id, "admin");
console.log(JSON.stringify({ a: a.id, b: b.id, workspace: wsId }, null, 2));
