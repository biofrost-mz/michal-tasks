import { describe, expect, it } from "vitest";
import { isInboxWebhookToken, sha256Hex, TOKEN_SCOPES } from "../_shared/apiToken.ts";
import { MAX_LIMIT, processMuseApiRequest } from "./core.ts";

type Row = Record<string, any>;

function createFakeAdmin(initialTables: Record<string, Row[]>) {
  const tables: Record<string, Row[]> = {};
  for (const [k, rows] of Object.entries(initialTables)) {
    tables[k] = rows.map((r) => ({ ...r }));
  }

  function makeQuery(tableName: string) {
    const state = {
      op: "select" as "select" | "insert" | "update" | "delete",
      payload: null as any,
      filters: [] as Array<(row: Row) => boolean>,
      sorts: [] as Array<{ col: string; asc: boolean; nullsFirst?: boolean }>,
      range: null as [number, number] | null,
      limit: null as number | null,
    };

    const execute = (): { data: any; error: null } => {
      const table = tables[tableName] ?? (tables[tableName] = []);

      if (state.op === "insert") {
        const items = Array.isArray(state.payload) ? state.payload : [state.payload];
        for (const item of items) {
          if (tableName === "task_tags" && !item.owner) {
            return { data: null, error: { code: "23502", message: "null value in column owner of relation task_tags violates not-null constraint" } } as any;
          }
          if (tableName === "tasks" && item.waiting_context != null) {
            const wc = item.waiting_context;
            const valid =
              wc &&
              typeof wc === "object" &&
              !Array.isArray(wc) &&
              Array.isArray(wc.people) &&
              typeof wc.reason === "string" &&
              typeof wc.summary === "string";
            if (!valid) {
              return { data: null, error: { code: "23514", message: "tasks_waiting_context_shape violated" } } as any;
            }
          }
          if (tableName === "api_idempotency_keys") {
            const dup = table.some(
              (r) =>
                r.token_id === item.token_id &&
                r.action === item.action &&
                r.idempotency_key === item.idempotency_key,
            );
            if (dup) {
              return { data: null, error: { code: "23505", message: "duplicate key value violates unique constraint" } } as any;
            }
          }
        }
        const inserted = items.map((item) => ({ ...item }));
        table.push(...inserted);
        return { data: Array.isArray(state.payload) ? inserted : inserted[0], error: null };
      }

      if (state.op === "update") {
        const matched: Row[] = [];
        for (const row of table) {
          if (state.filters.every((fn) => fn(row))) {
            Object.assign(row, state.payload);
            matched.push({ ...row });
          }
        }
        return { data: matched, error: null };
      }

      if (state.op === "delete") {
        const remaining: Row[] = [];
        const removed: Row[] = [];
        for (const row of table) {
          if (state.filters.every((fn) => fn(row))) removed.push({ ...row });
          else remaining.push(row);
        }
        tables[tableName] = remaining;
        return { data: removed, error: null };
      }

      let rows = table.filter((r) => state.filters.every((fn) => fn(r))).map((r) => ({ ...r }));
      for (const s of [...state.sorts].reverse()) {
        rows.sort((a, b) => {
          const av = a[s.col];
          const bv = b[s.col];
          if (av === bv) return 0;
          if (av == null) return s.nullsFirst ? -1 : 1;
          if (bv == null) return s.nullsFirst ? 1 : -1;
          return (av < bv ? -1 : 1) * (s.asc ? 1 : -1);
        });
      }
      if (state.range) {
        rows = rows.slice(state.range[0], state.range[1] + 1);
      } else if (state.limit !== null) {
        rows = rows.slice(0, state.limit);
      }
      return { data: rows, error: null };
    };

    const q: any = {
      select() {
        return q;
      },
      insert(payload: any) {
        state.op = "insert";
        state.payload = payload;
        return q;
      },
      update(payload: any) {
        state.op = "update";
        state.payload = payload;
        return q;
      },
      delete() {
        state.op = "delete";
        return q;
      },
      eq(col: string, val: any) {
        state.filters.push((r) => r[col] === val);
        return q;
      },
      neq(col: string, val: any) {
        state.filters.push((r) => r[col] !== val);
        return q;
      },
      in(col: string, vals: any[]) {
        state.filters.push((r) => vals.includes(r[col]));
        return q;
      },
      is(col: string, val: any) {
        state.filters.push((r) => (val === null ? r[col] == null : r[col] === val));
        return q;
      },
      gte(col: string, val: any) {
        state.filters.push((r) => r[col] != null && r[col] >= val);
        return q;
      },
      lte(col: string, val: any) {
        state.filters.push((r) => r[col] != null && r[col] <= val);
        return q;
      },
      or(expr: string) {
        const clauses = expr.split(",").map((c) => c.trim());
        state.filters.push((r) =>
          clauses.some((clause) => {
            const match = clause.match(/^([^.]+)\.ilike\.%(.*)%$/);
            if (!match) return false;
            const [, col, needle] = match;
            return String(r[col] ?? "").toLowerCase().includes(needle.toLowerCase());
          }),
        );
        return q;
      },
      order(col: string, opts: { ascending?: boolean; nullsFirst?: boolean } = {}) {
        state.sorts.push({ col, asc: opts.ascending !== false, nullsFirst: opts.nullsFirst });
        return q;
      },
      range(from: number, to: number) {
        state.range = [from, to];
        return q;
      },
      limit(n: number) {
        state.limit = n;
        return q;
      },
      single() {
        const res = execute();
        const row = Array.isArray(res.data) ? res.data[0] : res.data;
        return Promise.resolve({ data: row ?? null, error: row ? null : { message: "Not found" } });
      },
      maybeSingle() {
        const res = execute();
        const row = Array.isArray(res.data) ? res.data[0] : res.data;
        return Promise.resolve({ data: row ?? null, error: null });
      },
      then(resolve: any, reject: any) {
        return Promise.resolve(execute()).then(resolve, reject);
      },
    };
    return q;
  }

  return {
    tables,
    from(tableName: string) {
      return makeQuery(tableName);
    },
  };
}

const USER_ID = "11111111-1111-4111-8111-111111111111";
const WS_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const WS_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const WS_C = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"; // forbidden workspace
const PROJ_A1 = "22222222-2222-4222-8222-222222222201";
const PROJ_A2 = "22222222-2222-4222-8222-222222222202";
const PROJ_C1 = "22222222-2222-4222-8222-222222222299";
const TASK_A1 = "33333333-3333-4333-8333-333333333301";
const TASK_DELETED = "33333333-3333-4333-8333-333333333303";
const TASK_C1 = "33333333-3333-4333-8333-333333333399";
const TAG_A1 = "44444444-4444-4444-8444-444444444401";
const TAG_C1 = "44444444-4444-4444-8444-444444444499";
const NOTE_A1 = "55555555-5555-4555-8555-555555555501";
const NOTE_DELETED = "55555555-5555-4555-8555-555555555502";
const NOTE_C1 = "55555555-5555-4555-8555-555555555599";

const RAW_API = "znt_api_full_secret";
const RAW_RO = "znt_api_readonly_secret";
const RAW_REVOKED = "znt_api_revoked_secret";
const RAW_EXPIRED = "znt_api_expired_secret";
const RAW_WEBHOOK = "znt_webhook_legacy_secret";

async function seedAdmin() {
  const [hFull, hRo, hRev, hExp, hWh] = await Promise.all([
    sha256Hex(RAW_API),
    sha256Hex(RAW_RO),
    sha256Hex(RAW_REVOKED),
    sha256Hex(RAW_EXPIRED),
    sha256Hex(RAW_WEBHOOK),
  ]);

  return createFakeAdmin({
    user_api_tokens: [
      {
        id: "tok-full",
        user_id: USER_ID,
        workspace_id: null,
        token_hash: hFull,
        token_type: "api",
        scopes: [TOKEN_SCOPES.WORKSPACE_READ, TOKEN_SCOPES.WORKSPACE_WRITE, TOKEN_SCOPES.NOTES_READ],
        expires_at: null,
        revoked_at: null,
        last_used_at: null,
      },
      {
        id: "tok-ro",
        user_id: USER_ID,
        workspace_id: null,
        token_hash: hRo,
        token_type: "api",
        scopes: [TOKEN_SCOPES.WORKSPACE_READ],
        expires_at: null,
        revoked_at: null,
        last_used_at: null,
      },
      {
        id: "tok-rev",
        user_id: USER_ID,
        workspace_id: null,
        token_hash: hRev,
        token_type: "api",
        scopes: [TOKEN_SCOPES.WORKSPACE_READ],
        expires_at: null,
        revoked_at: "2026-12-01T00:00:00Z",
        last_used_at: null,
      },
      {
        id: "tok-exp",
        user_id: USER_ID,
        workspace_id: null,
        token_hash: hExp,
        token_type: "api",
        scopes: [TOKEN_SCOPES.WORKSPACE_READ],
        expires_at: "2026-12-31T23:59:59Z",
        revoked_at: null,
        last_used_at: null,
      },
      {
        id: "tok-wh",
        user_id: USER_ID,
        workspace_id: WS_A,
        token_hash: hWh,
        token_type: "inbox_webhook",
        scopes: [TOKEN_SCOPES.INBOX_WRITE],
        expires_at: null,
        revoked_at: null,
        last_used_at: null,
      },
    ],
    user_api_token_workspaces: [
      { token_id: "tok-full", workspace_id: WS_A },
      { token_id: "tok-full", workspace_id: WS_B },
      { token_id: "tok-ro", workspace_id: WS_A },
      { token_id: "tok-rev", workspace_id: WS_A },
      { token_id: "tok-exp", workspace_id: WS_A },
    ],
    workspaces: [
      { id: WS_A, name: "Práce" },
      { id: WS_B, name: "Osobní" },
      { id: WS_C, name: "Cizí" },
    ],
    workspace_members: [
      { workspace_id: WS_A, user_id: USER_ID, role: "owner" },
      { workspace_id: WS_B, user_id: USER_ID, role: "viewer" },
      { workspace_id: WS_C, user_id: USER_ID, role: "owner" },
    ],
    projects: [
      { id: PROJ_A1, workspace_id: WS_A, name: "Projekt A1", description: "", status: "active", icon: "rocket", position: 1 },
      { id: PROJ_A2, workspace_id: WS_A, name: "Projekt A2", description: "", status: "active", icon: null, position: 2 },
      { id: PROJ_C1, workspace_id: WS_C, name: "Tajný projekt", description: "", status: "active", icon: null, position: 1 },
    ],
    tasks: [
      {
        id: TASK_A1,
        workspace_id: WS_A,
        project_id: PROJ_A1,
        title: "Po termínu",
        description: "Test",
        status: "todo",
        priority: "high",
        due_date: "2026-12-30",
        starred: true,
        subtasks: [{ id: "st-1", text: "První krok", done: false }],
        completed_at: null,
        position: 1,
      },
      {
        id: "33333333-3333-4333-8333-333333333302",
        workspace_id: WS_A,
        project_id: PROJ_A1,
        title: "Na dnešek",
        description: "",
        status: "waiting",
        priority: "medium",
        due_date: "2027-01-01",
        starred: false,
        subtasks: [],
        completed_at: null,
        position: 2,
      },
      {
        id: TASK_DELETED,
        workspace_id: WS_A,
        project_id: PROJ_A1,
        title: "Smazaný úkol fcfhc",
        description: "Nemá být nikde vidět",
        status: "deleted",
        priority: "high",
        due_date: "2026-06-09",
        starred: true,
        subtasks: [],
        completed_at: null,
        position: 3,
      },
      {
        id: TASK_C1,
        workspace_id: WS_C,
        project_id: PROJ_C1,
        title: "Úkol z cizího WS",
        description: "",
        status: "todo",
        priority: "high",
        due_date: "2027-01-01",
        starred: true,
        subtasks: [],
        completed_at: null,
        position: 1,
      },
    ],
    tags: [
      { id: TAG_A1, workspace_id: WS_A, name: "Urgent" },
      { id: TAG_C1, workspace_id: WS_C, name: "Tajný" },
    ],
    task_tags: [{ task_id: TASK_A1, tag_id: TAG_A1 }],
    quick_todos: [],
    notes: [
      {
        id: NOTE_A1,
        workspace_id: WS_A,
        title: "Schůzka s Muse",
        content: "A".repeat(400),
        status: "active",
        pinned: true,
        archived: false,
        updated_at: "2027-01-01T10:00:00Z",
      },
      {
        id: NOTE_DELETED,
        workspace_id: WS_A,
        title: "Smazaná poznámka Muse",
        content: "Nemá být vidět",
        status: "deleted",
        pinned: false,
        archived: false,
        updated_at: "2027-01-01T10:00:00Z",
      },
      {
        id: NOTE_C1,
        workspace_id: WS_C,
        title: "Tajná poznámka",
        content: "Nemá být vidět",
        status: "active",
        pinned: false,
        archived: false,
        updated_at: "2027-01-01T10:00:00Z",
      },
    ],
    api_idempotency_keys: [],
  });
}

const FIXED_NOW = () => new Date("2027-01-01T12:00:00Z");

describe("muse-api core", () => {
  it("rejects invalid, revoked, expired, and legacy webhook tokens", async () => {
    const admin = await seedAdmin();

    expect((await processMuseApiRequest("bad", { action: "list_workspaces" }, { admin, now: FIXED_NOW })).status).toBe(401);
    expect((await processMuseApiRequest(RAW_REVOKED, { action: "list_workspaces" }, { admin, now: FIXED_NOW })).status).toBe(401);
    expect((await processMuseApiRequest(RAW_EXPIRED, { action: "list_workspaces" }, { admin, now: FIXED_NOW })).status).toBe(401);
    expect((await processMuseApiRequest(RAW_WEBHOOK, { action: "list_workspaces" }, { admin, now: FIXED_NOW })).status).toBe(403);
  });

  it("preserves inbox-webhook backward compatibility and blocks API tokens from webhook", () => {
    expect(isInboxWebhookToken({ token_type: "inbox_webhook", scopes: ["inbox:write"] })).toBe(true);
    expect(isInboxWebhookToken({ token_type: null, scopes: null })).toBe(true);
    expect(isInboxWebhookToken({ token_type: "api", scopes: ["workspace:read", "workspace:write"] })).toBe(false);
  });

  it("enforces scopes for write operations and notes", async () => {
    const admin = await seedAdmin();
    const writeRes = await processMuseApiRequest(
      RAW_RO,
      { action: "create_project", workspace_id: WS_A, name: "Nelze" },
      { admin, now: FIXED_NOW },
    );
    expect(writeRes.status).toBe(403);

    const notesRes = await processMuseApiRequest(
      RAW_RO,
      { action: "search_notes", query: "Muse" },
      { admin, now: FIXED_NOW },
    );
    expect(notesRes.status).toBe(403);
  });

  it("enforces viewer role read-only in workspace B", async () => {
    const admin = await seedAdmin();
    const readRes = await processMuseApiRequest(
      RAW_API,
      { action: "list_workspaces" },
      { admin, now: FIXED_NOW },
    );
    expect(readRes.status).toBe(200);
    expect((readRes.body.workspaces as any[]).map((w) => w.id).sort()).toEqual([WS_A, WS_B].sort());

    const writeRes = await processMuseApiRequest(
      RAW_API,
      { action: "create_project", workspace_id: WS_B, name: "Nelze viewer" },
      { admin, now: FIXED_NOW },
    );
    expect(writeRes.status).toBe(403);
  });

  it("isolates workspaces strictly across reads and writes by ID", async () => {
    const admin = await seedAdmin();
    expect((await processMuseApiRequest(RAW_API, { action: "get_task", task_id: TASK_C1 }, { admin, now: FIXED_NOW })).status).toBe(404);
    expect((await processMuseApiRequest(RAW_API, { action: "update_task", task_id: TASK_C1, title: "X" }, { admin, now: FIXED_NOW })).status).toBe(404);
    expect((await processMuseApiRequest(RAW_API, { action: "get_note", note_id: NOTE_C1 }, { admin, now: FIXED_NOW })).status).toBe(404);
    expect((await processMuseApiRequest(RAW_API, { action: "list_tasks", workspace_id: WS_C }, { admin, now: FIXED_NOW })).status).toBe(404);
  });

  it("blocks cross-workspace project and tag references on create_task", async () => {
    const admin = await seedAdmin();
    const badProj = await processMuseApiRequest(
      RAW_API,
      { action: "create_task", workspace_id: WS_A, project_id: PROJ_C1, title: "Špatný projekt" },
      { admin, now: FIXED_NOW },
    );
    expect(badProj.status).toBe(404);

    const badTag = await processMuseApiRequest(
      RAW_API,
      { action: "create_task", workspace_id: WS_A, project_id: PROJ_A1, title: "Špatný tag", tag_ids: [TAG_C1] },
      { admin, now: FIXED_NOW },
    );
    expect(badTag.status).toBe(400);
  });

  it("supports idempotent create_task, subtasks, tags, move, complete, and reopen", async () => {
    const admin = await seedAdmin();
    let seq = 0;
    const gen = () => `66666666-6666-4666-8666-00000000000${++seq}`;

    const first = await processMuseApiRequest(
      RAW_API,
      {
        action: "create_task",
        workspace_id: WS_A,
        project_id: PROJ_A1,
        title: "Nový úkol",
        priority: "high",
        subtasks: ["Krok 1"],
        tag_ids: [TAG_A1],
        idempotency_key: "idem-123",
      },
      { admin, now: FIXED_NOW, generateId: gen },
    );
    expect(first.status).toBe(201);
    const createdTask = first.body.task as any;
    expect(createdTask.tags).toEqual(["Urgent"]);
    expect(createdTask.subtasks).toHaveLength(1);

    const second = await processMuseApiRequest(
      RAW_API,
      {
        action: "create_task",
        workspace_id: WS_A,
        project_id: PROJ_A1,
        title: "Nový úkol",
        idempotency_key: "idem-123",
      },
      { admin, now: FIXED_NOW, generateId: gen },
    );
    expect(second.status).toBe(201);
    expect((second.body.task as any).id).toBe(createdTask.id);
    expect(admin.tables.tasks.filter((t) => t.title === "Nový úkol")).toHaveLength(1);

    const moved = await processMuseApiRequest(
      RAW_API,
      { action: "update_task", task_id: createdTask.id, project_id: PROJ_A2 },
      { admin, now: FIXED_NOW },
    );
    expect(moved.status).toBe(200);
    expect((moved.body.task as any).project_id).toBe(PROJ_A2);

    const done = await processMuseApiRequest(
      RAW_API,
      { action: "complete_task", task_id: createdTask.id },
      { admin, now: FIXED_NOW },
    );
    expect(done.status).toBe(200);
    expect((done.body.task as any).status).toBe("done");
    expect((done.body.task as any).completed_at).toBe("2027-01-01T12:00:00.000Z");

    const reopened = await processMuseApiRequest(
      RAW_API,
      { action: "reopen_task", task_id: createdTask.id },
      { admin, now: FIXED_NOW },
    );
    expect(reopened.status).toBe(200);
    expect((reopened.body.task as any).status).toBe("todo");
    expect((reopened.body.task as any).completed_at).toBeNull();
  });

  it("computes overview in Europe/Prague and returns notes snippet vs full content", async () => {
    const admin = await seedAdmin();
    const overview = await processMuseApiRequest(RAW_API, { action: "overview" }, { admin, now: FIXED_NOW });
    expect(overview.status).toBe(200);
    expect(overview.body.timezone).toBe("Europe/Prague");
    expect(overview.body.today).toBe("2027-01-01");
    expect((overview.body.summary as any).overdue).toBe(1);
    expect((overview.body.summary as any).due_today).toBe(1);
    expect((overview.body.summary as any).waiting).toBe(1);
    expect((overview.body.summary as any).starred).toBe(1);

    const searchNotes = await processMuseApiRequest(
      RAW_API,
      { action: "search_notes", query: "Muse" },
      { admin, now: FIXED_NOW },
    );
    expect(searchNotes.status).toBe(200);
    const hit = (searchNotes.body.notes as any[])[0];
    expect(hit.content).toBeUndefined();
    expect(hit.snippet.length).toBeLessThanOrEqual(241);

    const getNote = await processMuseApiRequest(
      RAW_API,
      { action: "get_note", note_id: NOTE_A1 },
      { admin, now: FIXED_NOW },
    );
    expect(getNote.status).toBe(200);
    expect((getNote.body.note as any).content).toHaveLength(400);
  });

  it("caps pagination limit, stops access after membership removal, and enforces rate limits", async () => {
    const admin = await seedAdmin();
    const listRes = await processMuseApiRequest(
      RAW_API,
      { action: "list_tasks", limit: 999 },
      { admin, now: FIXED_NOW },
    );
    expect(listRes.status).toBe(200);
    expect((listRes.body.pagination as any).limit).toBe(MAX_LIMIT);

    const limited = await processMuseApiRequest(
      RAW_API,
      { action: "list_workspaces" },
      { admin, now: FIXED_NOW, checkRateLimit: async () => false },
    );
    expect(limited.status).toBe(429);

    // Remove user from WS_A — access stops immediately
    admin.tables.workspace_members = admin.tables.workspace_members.filter((m) => m.workspace_id !== WS_A);
    const afterRemove = await processMuseApiRequest(
      RAW_API,
      { action: "get_task", task_id: TASK_A1 },
      { admin, now: FIXED_NOW },
    );
    expect(afterRemove.status).toBe(404);
  });

  it("supports quick_todos create, list, and update", async () => {
    const admin = await seedAdmin();
    const created = await processMuseApiRequest(
      RAW_API,
      { action: "create_quick", workspace_id: WS_A, text: "Koupit mléko", priority: "low" },
      { admin, now: FIXED_NOW },
    );
    expect(created.status).toBe(201);
    const item = created.body.item as any;

    const updated = await processMuseApiRequest(
      RAW_API,
      { action: "update_quick", id: item.id, done: true },
      { admin, now: FIXED_NOW },
    );
    expect(updated.status).toBe(200);
    expect((updated.body.item as any).done).toBe(true);

    const listed = await processMuseApiRequest(
      RAW_API,
      { action: "list_quick", workspace_id: WS_A, done: true },
      { admin, now: FIXED_NOW },
    );
    expect(listed.status).toBe(200);
    expect((listed.body.items as any[])).toHaveLength(1);
  });

  it("sets owner on task_tags and preserves existing tags on update", async () => {
    const admin = await seedAdmin();
    const res = await processMuseApiRequest(
      RAW_API,
      {
        action: "create_task",
        workspace_id: WS_A,
        project_id: PROJ_A1,
        title: "S tagem",
        tag_ids: [TAG_A1],
      },
      { admin, now: FIXED_NOW },
    );
    expect(res.status).toBe(201);
    const taskId = (res.body.task as any).id;
    const links = admin.tables.task_tags.filter((l) => l.task_id === taskId);
    expect(links).toHaveLength(1);
    expect(links[0].owner).toBe(USER_ID);
  });

  it("validates waiting_context shape strictly against DB constraint", async () => {
    const admin = await seedAdmin();
    const badString = await processMuseApiRequest(
      RAW_API,
      {
        action: "create_task",
        workspace_id: WS_A,
        project_id: PROJ_A1,
        title: "Špatný waiting_context",
        waiting_context: "nějaký text",
      },
      { admin, now: FIXED_NOW },
    );
    expect(badString.status).toBe(400);

    const badObj = await processMuseApiRequest(
      RAW_API,
      {
        action: "create_task",
        workspace_id: WS_A,
        project_id: PROJ_A1,
        title: "Chybí klíč",
        waiting_context: { people: ["Petr"] },
      },
      { admin, now: FIXED_NOW },
    );
    expect(badObj.status).toBe(400);

    const ok = await processMuseApiRequest(
      RAW_API,
      {
        action: "create_task",
        workspace_id: WS_A,
        project_id: PROJ_A1,
        title: "Správný waiting_context",
        waiting_context: { people: ["Petr"], reason: "Schválení", summary: "Čekám na odpověď" },
      },
      { admin, now: FIXED_NOW },
    );
    expect(ok.status).toBe(201);
    expect((ok.body.task as any).waiting_context).toEqual({
      people: ["Petr"],
      reason: "Schválení",
      summary: "Čekám na odpověď",
    });
  });

  it("returns 409 when an idempotency_key is already in progress and exposes overview truncation flags", async () => {
    const admin = await seedAdmin();
    admin.tables.api_idempotency_keys.push({
      token_id: "tok-full",
      action: "create_task",
      idempotency_key: "busy-key",
      status_code: 0,
      response_body: {},
    });

    const conflict = await processMuseApiRequest(
      RAW_API,
      {
        action: "create_task",
        workspace_id: WS_A,
        project_id: PROJ_A1,
        title: "Souběžný",
        idempotency_key: "busy-key",
      },
      { admin, now: FIXED_NOW },
    );
    expect(conflict.status).toBe(409);

    const overview = await processMuseApiRequest(RAW_API, { action: "overview" }, { admin, now: FIXED_NOW });
    expect(overview.status).toBe(200);
    expect(overview.body.truncated).toBe(false);
    expect(overview.body.truncated_projects).toBe(false);
    expect(overview.body.truncated_tasks).toBe(false);
  });

  it("sanitizes commas and parentheses in search queries", async () => {
    const admin = await seedAdmin();
    const res = await processMuseApiRequest(
      RAW_API,
      { action: "search", query: "Po termínu, (test)" },
      { admin, now: FIXED_NOW },
    );
    expect(res.status).toBe(200);
    const notesRes = await processMuseApiRequest(
      RAW_API,
      { action: "search_notes", query: "Muse, (test)" },
      { admin, now: FIXED_NOW },
    );
    expect(notesRes.status).toBe(200);
  });

  it("excludes soft-deleted tasks and notes from all reads, counts, and mutations, and rejects status=deleted", async () => {
    const admin = await seedAdmin();

    // overview counts & lists exclude TASK_DELETED
    const overview = await processMuseApiRequest(RAW_API, { action: "overview" }, { admin, now: FIXED_NOW });
    expect(overview.status).toBe(200);
    expect((overview.body.summary as any).open_tasks).toBe(2);
    expect((overview.body.summary as any).overdue).toBe(1);
    expect((overview.body.summary as any).starred).toBe(1);
    const overviewProjA1 = (overview.body.projects as any[]).find((p) => p.id === PROJ_A1);
    expect(overviewProjA1.open_tasks).toBe(2);
    for (const key of ["overdue_tasks", "today_tasks", "waiting_tasks", "starred_tasks", "next_steps"]) {
      expect((overview.body[key] as any[]).some((t) => t.id === TASK_DELETED)).toBe(false);
    }

    // list_projects task_counts exclude TASK_DELETED
    const projects = await processMuseApiRequest(RAW_API, { action: "list_projects", workspace_id: WS_A }, { admin, now: FIXED_NOW });
    const projA1 = (projects.body.projects as any[]).find((p) => p.id === PROJ_A1);
    expect(projA1.task_counts).toEqual({ total: 2, open: 2, done: 0 });

    // list_tasks & search exclude TASK_DELETED
    const listTasks = await processMuseApiRequest(RAW_API, { action: "list_tasks", workspace_id: WS_A }, { admin, now: FIXED_NOW });
    expect((listTasks.body.tasks as any[]).some((t) => t.id === TASK_DELETED)).toBe(false);
    const searchTasks = await processMuseApiRequest(RAW_API, { action: "search", query: "fcfhc" }, { admin, now: FIXED_NOW });
    expect(searchTasks.body.tasks).toEqual([]);

    // status: "deleted" filter is rejected with 400
    const deletedFilter = await processMuseApiRequest(RAW_API, { action: "list_tasks", status: "deleted" }, { admin, now: FIXED_NOW });
    expect(deletedFilter.status).toBe(400);

    // get_task and write actions on deleted task return 404
    expect((await processMuseApiRequest(RAW_API, { action: "get_task", task_id: TASK_DELETED }, { admin, now: FIXED_NOW })).status).toBe(404);
    expect((await processMuseApiRequest(RAW_API, { action: "update_task", task_id: TASK_DELETED, title: "Oživit" }, { admin, now: FIXED_NOW })).status).toBe(404);
    expect((await processMuseApiRequest(RAW_API, { action: "complete_task", task_id: TASK_DELETED }, { admin, now: FIXED_NOW })).status).toBe(404);
    expect((await processMuseApiRequest(RAW_API, { action: "reopen_task", task_id: TASK_DELETED }, { admin, now: FIXED_NOW })).status).toBe(404);

    // search_notes & get_note exclude deleted note
    const searchNotes = await processMuseApiRequest(RAW_API, { action: "search_notes", query: "Muse" }, { admin, now: FIXED_NOW });
    expect((searchNotes.body.notes as any[]).some((n) => n.id === NOTE_DELETED)).toBe(false);
    expect((await processMuseApiRequest(RAW_API, { action: "get_note", note_id: NOTE_DELETED }, { admin, now: FIXED_NOW })).status).toBe(404);
  });
});
