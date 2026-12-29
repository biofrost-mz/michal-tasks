import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import {
  normalizeTask,
  fetchTasks,
  fetchTaskById,
  fetchTaskTags,
  insertTask,
  insertTaskTags,
  syncTaskTags,
  deleteTaskDB,
  updateTaskDB,
  updateTaskPositions,
  sanitizeTaskPatch,
  toTaskUpdatePayload,
} from "./taskService.js";

// Mockujeme Supabase — testy ověřují logiku, ne síťová volání.
const mockInsert = vi.fn();
const mockUpdate = vi.fn();
const mockDelete = vi.fn();
const mockEq = vi.fn();
const mockNeq = vi.fn();
const mockIn = vi.fn();
const mockOrder = vi.fn();
const mockSelect = vi.fn();
const mockMaybeSingle = vi.fn();
const mockRpc = vi.fn();
const mockFrom = vi.fn((_table) => ({
  insert: mockInsert,
  update: mockUpdate,
  delete: mockDelete,
  select: mockSelect,
  eq: mockEq,
}));

vi.mock("../supabase.js", () => ({
  supabase: {
    from: (...args) => mockFrom(...args),
    rpc: (...args) => mockRpc(...args),
  },
}));

describe("normalizeTask", () => {
  it("mapuje plný DB řádek na frontend objekt", () => {
    const raw = {
      id: "task-1",
      title: "Zavolat klientovi",
      description: "Ohledně nabídky",
      status: "in_progress",
      priority: "high",
      due_date: "2026-06-15",
      project_id: "proj-1",
      position: 1000,
      created_at: "2026-06-01T10:00:00Z",
      updated_at: "2026-06-05T12:00:00Z",
      completed_at: null,
      phases: [{ id: "p1", title: "Fáze 1" }],
      subtasks: [{ id: "s1", title: "Subtask" }],
      starred: true,
      recurrence: "weekly",
      assignee_user_id: "user-42",
      remind_at: "2026-06-14T08:00:00Z",
    };

    const task = normalizeTask(raw, ["tag-a", "tag-b"]);

    expect(task.id).toBe("task-1");
    expect(task.title).toBe("Zavolat klientovi");
    expect(task.description).toBe("Ohledně nabídky");
    expect(task.status).toBe("in_progress");
    expect(task.priority).toBe("high");
    expect(task.dueDate).toBe("2026-06-15");
    expect(task.projectId).toBe("proj-1");
    expect(task.tagIds).toEqual(["tag-a", "tag-b"]);
    expect(task.position).toBe(1000);
    expect(task.completedAt).toBeNull();
    expect(task.phases).toEqual([{ id: "p1", title: "Fáze 1" }]);
    expect(task.subtasks).toEqual([{ id: "s1", title: "Subtask" }]);
    expect(task.starred).toBe(true);
    expect(task.recurrence).toBe("weekly");
    expect(task.assigneeUserId).toBe("user-42");
    expect(task.remindAt).toBe("2026-06-14T08:00:00Z");
    expect(typeof task.createdAt).toBe("number");
    expect(typeof task.updatedAt).toBe("number");
  });

  it("doplňuje výchozí hodnoty pro chybějící/null pole", () => {
    const task = normalizeTask({ id: "task-2" });

    expect(task.title).toBe("");
    expect(task.description).toBe("");
    expect(task.status).toBe("todo");
    expect(task.priority).toBeNull();
    expect(task.dueDate).toBeNull();
    expect(task.projectId).toBeNull();
    expect(task.tagIds).toEqual([]);
    expect(task.phases).toEqual([]);
    expect(task.subtasks).toEqual([]);
    expect(task.starred).toBe(false);
    expect(task.recurrence).toBeNull();
    expect(task.assigneeUserId).toBeNull();
    expect(task.remindAt).toBeNull();
    expect(task.completedAt).toBeNull();
  });

  it("completedAt je číslo (timestamp) pokud je vyplněno", () => {
    const task = normalizeTask({ id: "task-3", completed_at: "2026-06-10T09:00:00Z" });

    expect(typeof task.completedAt).toBe("number");
    expect(task.completedAt).toBeGreaterThan(0);
  });

  it("starred je vždy boolean bez ohledu na truthy/falsy hodnotu", () => {
    expect(normalizeTask({ id: "t", starred: 1 }).starred).toBe(true);
    expect(normalizeTask({ id: "t", starred: 0 }).starred).toBe(false);
    expect(normalizeTask({ id: "t", starred: null }).starred).toBe(false);
  });

  it("phases a subtasks jsou prázdné pole pokud není předáno pole", () => {
    const task = normalizeTask({ id: "task-5", phases: null, subtasks: "broken" });

    expect(task.phases).toEqual([]);
    expect(task.subtasks).toEqual([]);
  });

  it("position fallback na aktuální čas pokud chybí", () => {
    const before = Date.now();
    const task = normalizeTask({ id: "task-6" });
    const after = Date.now();

    expect(task.position).toBeGreaterThanOrEqual(before);
    expect(task.position).toBeLessThanOrEqual(after);
  });

  it("createdAt a updatedAt fallback na aktuální čas pokud chybí", () => {
    const before = Date.now();
    const task = normalizeTask({ id: "task-7" });
    const after = Date.now();

    expect(task.createdAt).toBeGreaterThanOrEqual(before);
    expect(task.createdAt).toBeLessThanOrEqual(after);
    expect(task.updatedAt).toBeGreaterThanOrEqual(before);
    expect(task.updatedAt).toBeLessThanOrEqual(after);
  });
});

describe("insertTask — původní den měsíčního opakování", () => {
  const task = { id: "t-r", title: "Nájem", status: "todo", phases: [], subtasks: [], recurrence: "monthly", dueDate: "2027-02-28", recurrenceDay: 31 };

  it("uloží den a načte ho zpět", async () => {
    mockInsert.mockReset().mockResolvedValueOnce({ error: null });
    await insertTask(task, "u", "ws");
    expect(mockInsert.mock.calls[0][0].recurrence_day).toBe(31);
    expect(normalizeTask({ id: "t-r", recurrence_day: 31 }).recurrenceDay).toBe(31);
  });

  it("bez nového sloupce uloží úkol i tak", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const sent = [];
    mockInsert.mockReset().mockImplementation(async (row) => { sent.push({ ...row }); return { error: "recurrence_day" in row ? { code: "PGRST204" } : null }; });
    expect((await insertTask(task, "u", "ws")).ok).toBe(true);
    expect(sent).toHaveLength(2);
    expect(sent[1]).toMatchObject({ id: "t-r", recurrence: "monthly", due_date: "2027-02-28" });
    mockInsert.mockReset();
    warn.mockRestore();
  });
});

describe("insertTask — smoke test", () => {
  beforeEach(() => {
    mockInsert.mockReset();
  });

  it("volá supabase.insert se správným payloadem", async () => {
    mockInsert.mockResolvedValueOnce({ data: [{ id: "t1" }], error: null });

    const tsk = {
      id: "t1", title: "Nový úkol", description: "Popis",
      status: "todo", priority: "medium", dueDate: "2026-07-01",
      projectId: "proj-1", position: 5000, starred: false,
      phases: [], subtasks: [], remindAt: null, assigneeUserId: null,
    };
    const result = await insertTask(tsk, "user-1", "ws-1");

    expect(result.ok).toBe(true);
    expect(mockInsert).toHaveBeenCalledOnce();
    const payload = mockInsert.mock.calls[0][0];
    expect(payload.title).toBe("Nový úkol");
    expect(payload.owner).toBe("user-1");
    expect(payload.workspace_id).toBe("ws-1");
    expect(payload.completed_at).toBeNull();
    expect(payload).not.toHaveProperty("remind_at");
    expect(payload).not.toHaveProperty("assignee_user_id");
  });

  it("nastaví completed_at pokud je status done", async () => {
    mockInsert.mockResolvedValueOnce({ data: [{}], error: null });

    await insertTask(
      { id: "t2", title: "Hotový", status: "done", phases: [], subtasks: [] },
      "user-1", "ws-1"
    );

    const payload = mockInsert.mock.calls[0][0];
    expect(payload.completed_at).not.toBeNull();
  });

  it("vyhodí chybu pokud supabase vrátí error bez FK race condition", async () => {
    mockInsert.mockResolvedValueOnce({ data: null, error: { code: "42501", message: "permission denied" } });

    await expect(
      insertTask({ id: "t3", title: "Fail", status: "todo", phases: [], subtasks: [] }, "u", "ws")
    ).rejects.toBeDefined();
  });
});

describe("toTaskUpdatePayload", () => {
  it("maps structured waiting and estimated minutes",()=>{const waitingContext={people:["Eva"],reason:"Potvrzení",summary:"Eva: Potvrzení"};expect(toTaskUpdatePayload({waitingFor:waitingContext.summary,waitingContext,estimateMinutes:45})).toEqual({waiting_for:waitingContext.summary,waiting_context:waitingContext,estimate_minutes:45});});
  it("mapuje frontend pole na DB sloupce a zachová přímá task pole", () => {
    expect(toTaskUpdatePayload({
      title: "Přejmenovaný",
      projectId: "proj-1",
      dueDate: "2026-07-10",
      remindAt: null,
      assigneeUserId: "user-2",
      completedAt: "2026-07-01T08:00:00Z",
      updatedAt: "2026-07-01T09:00:00Z",
      tagIds: ["tag-1"],
      createdAt: 123,
      workspaceId: "ws-1",
    })).toEqual({
      title: "Přejmenovaný",
      project_id: "proj-1",
      due_date: "2026-07-10",
      remind_at: null,
      assignee_user_id: "user-2",
      completed_at: "2026-07-01T08:00:00Z",
      updated_at: "2026-07-01T09:00:00Z",
    });
  });

  it("propustí existující DB názvy kvůli současným voláním z aplikace", () => {
    expect(toTaskUpdatePayload({
      status: "deleted",
      due_date: null,
      updated_at: "2026-07-01T09:00:00Z",
    })).toEqual({
      status: "deleted",
      due_date: null,
      updated_at: "2026-07-01T09:00:00Z",
    });
  });

  it("mapuje waitingFor i collaborators a správně rozlišuje undefined, null a []", () => {
    expect(toTaskUpdatePayload({
      waitingFor: "Malone",
      collaborators: ["Petr", "Eva"],
      priority: undefined,
      dueDate: undefined,
    })).toEqual({
      waiting_for: "Malone",
      collaborators: ["Petr", "Eva"],
    });

    expect(toTaskUpdatePayload({
      waitingFor: null,
      collaborators: [],
    })).toEqual({
      waiting_for: null,
      collaborators: [],
    });
  });
});

describe("sanitizeTaskPatch", () => {
  it("ponechá pouze povolená UI/DB pole včetně tagIds, null a [] a zahodí nepovolená či undefined", () => {
    expect(sanitizeTaskPatch({
      id: "evil-id",
      owner: "other-user",
      workspaceId: "ws-evil",
      workspace_id: "ws-evil",
      createdAt: 1,
      created_at: "2026-01-01",
      created_by: "other",
      unknownField: "x",
      priority: undefined,
      title: "Nový název",
      waitingFor: null,
      collaborators: [],
      tagIds: ["tag-1"],
    })).toEqual({
      title: "Nový název",
      waitingFor: null,
      collaborators: [],
      tagIds: ["tag-1"],
    });
  });
});

describe("updateTaskDB — ověření aktualizovaného řádku (R02)", () => {
  beforeEach(() => {
    mockUpdate.mockReset();
    mockEq.mockReset();
    mockSelect.mockReset();
  });

  it("volá supabase.update(...).eq(...).select('id') a vrátí aktualizovaný záznam", async () => {
    mockUpdate.mockReturnValueOnce({ eq: mockEq });
    mockEq.mockReturnValueOnce({ select: mockSelect });
    mockSelect.mockResolvedValueOnce({ data: [{ id: "task-99" }], error: null });

    const res = await updateTaskDB("task-99", {
      title: "Přejmenovaný",
      dueDate: "2026-07-10",
      waitingFor: "Malone",
      collaborators: ["Petr"],
      tagIds: ["ui-only"],
    });

    expect(res).toEqual({ id: "task-99" });
    expect(mockUpdate).toHaveBeenCalledWith({
      title: "Přejmenovaný",
      due_date: "2026-07-10",
      waiting_for: "Malone",
      collaborators: ["Petr"],
    });
    expect(mockEq).toHaveBeenCalledWith("id", "task-99");
    expect(mockSelect).toHaveBeenCalledWith("id");
  });

  it("filters an ordinary task write by its active workspace",async()=>{
    mockUpdate.mockReturnValueOnce({eq:mockEq});
    mockEq.mockReturnValueOnce({eq:mockEq}).mockReturnValueOnce({select:mockSelect});
    mockSelect.mockResolvedValueOnce({data:[{id:"task-99"}],error:null});
    await updateTaskDB("task-99",{estimateMinutes:45},undefined,"workspace-1");
    expect(mockEq).toHaveBeenNthCalledWith(1,"id","task-99");
    expect(mockEq).toHaveBeenNthCalledWith(2,"workspace_id","workspace-1");
  });

  it("vyhodí TASK_NOT_UPDATED pokud databáze vrátí 0 aktualizovaných řádků", async () => {
    mockUpdate.mockReturnValueOnce({ eq: mockEq });
    mockEq.mockReturnValueOnce({ select: mockSelect });
    mockSelect.mockResolvedValueOnce({ data: [], error: null });

    await expect(
      updateTaskDB("task-missing", { starred: true }),
    ).rejects.toMatchObject({ code: "TASK_NOT_UPDATED" });

    mockUpdate.mockReturnValueOnce({ eq: mockEq });
    mockEq.mockReturnValueOnce({ select: mockSelect });
    mockSelect.mockResolvedValueOnce({ data: null, error: null });

    await expect(
      updateTaskDB("task-rls-blocked", { starred: true }),
    ).rejects.toMatchObject({ code: "TASK_NOT_UPDATED" });
  });

  it("propaguje databázovou / RLS chybu ze Supabase", async () => {
    const dbError = { code: "42501", message: "new row violates row-level security policy" };
    mockUpdate.mockReturnValueOnce({ eq: mockEq });
    mockEq.mockReturnValueOnce({ select: mockSelect });
    mockSelect.mockResolvedValueOnce({ data: null, error: dbError });

    await expect(
      updateTaskDB("task-denied", { title: "Test" }),
    ).rejects.toEqual(dbError);
  });
});

describe("updateTaskPositions", () => {
  beforeEach(() => {
    mockUpdate.mockReset();
    mockEq.mockReset();
    mockRpc.mockReset();
  });

  it("nic neudělá pro prázdné nebo ne-pole", async () => {
    await updateTaskPositions([]);
    await updateTaskPositions(null);
    expect(mockRpc).not.toHaveBeenCalled();
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it("použije atomické RPC reorder_tasks pokud je dostupné", async () => {
    mockRpc.mockResolvedValueOnce({ error: null });

    await updateTaskPositions([
      { id: "task-1", position: 1000, title: "UI pole" },
      { id: "task-2", position: 2000, dueDate: "2026-07-10" },
    ]);

    expect(mockRpc).toHaveBeenCalledWith("reorder_tasks", {
      items: [
        { id: "task-1", position: 1000 },
        { id: "task-2", position: 2000 },
      ],
    });
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it("uloží pozice úkolů fallbackem pokud RPC chybí (PGRST202 / 42883)", async () => {
    mockRpc.mockResolvedValueOnce({ error: { code: "PGRST202", message: "missing" } });
    mockUpdate
      .mockReturnValueOnce({ eq: mockEq })
      .mockReturnValueOnce({ eq: mockEq });
    mockEq
      .mockResolvedValueOnce({ error: null })
      .mockResolvedValueOnce({ error: null });

    await updateTaskPositions([
      { id: "task-1", position: 1000, title: "UI pole" },
      { id: "task-2", position: 2000, dueDate: "2026-07-10" },
    ]);

    expect(mockUpdate).toHaveBeenNthCalledWith(1, { position: 1000 });
    expect(mockUpdate).toHaveBeenNthCalledWith(2, { position: 2000 });
    expect(mockEq).toHaveBeenNthCalledWith(1, "id", "task-1");
    expect(mockEq).toHaveBeenNthCalledWith(2, "id", "task-2");
  });

  it("propaguje chybu z RPC pokud nejde o chybějící funkci", async () => {
    const rpcErr = { code: "42501", message: "permission denied" };
    mockRpc.mockResolvedValueOnce({ error: rpcErr });

    await expect(updateTaskPositions([{ id: "t1", position: 1 }])).rejects.toEqual(rpcErr);
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it("propaguje první chybu z fallback update", async () => {
    const err = { code: "500", message: "write failed" };
    mockRpc.mockResolvedValueOnce({ error: { code: "42883" } });
    mockUpdate.mockReturnValueOnce({ eq: mockEq }).mockReturnValueOnce({ eq: mockEq });
    mockEq.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: err });

    await expect(updateTaskPositions([
      { id: "t1", position: 1 },
      { id: "t2", position: 2 },
    ])).rejects.toEqual(err);
  });
});

describe("fetchTasks, fetchTaskById & fetchTaskTags", () => {
  beforeEach(() => {
    mockSelect.mockReset();
    mockEq.mockReset();
    mockIn.mockReset();
    mockOrder.mockReset();
    mockMaybeSingle.mockReset();
  });

  it("fetchTasks vrátí řádky seřazené podle position nebo [] a propaguje error", async () => {
    mockSelect.mockReturnValueOnce({ eq: mockEq });
    mockEq.mockReturnValueOnce({ order: mockOrder });
    mockOrder.mockReturnValueOnce({ order: mockOrder }).mockReturnValueOnce({ range: async () => ({ data: [{ id: "t1" }], error: null }) });

    await expect(fetchTasks("ws-1")).resolves.toEqual([{ id: "t1" }]);
    expect(mockOrder).toHaveBeenCalledWith("position", { ascending: true });

    mockSelect.mockReturnValueOnce({ eq: mockEq });
    mockEq.mockReturnValueOnce({ order: mockOrder });
    mockOrder.mockReturnValueOnce({ order: mockOrder }).mockReturnValueOnce({ range: async () => ({ data: null, error: null }) });
    await expect(fetchTasks("ws-1")).resolves.toEqual([]);

    mockSelect.mockReturnValueOnce({ eq: mockEq });
    mockEq.mockReturnValueOnce({ order: mockOrder });
    mockOrder.mockReturnValueOnce({ order: mockOrder }).mockReturnValueOnce({ range: async () => ({ data: null, error: { message: "boom" } }) });
    await expect(fetchTasks("ws-1")).rejects.toEqual({ message: "boom" });
  });

  it("ověří existenci úkolu podle ID a workspace bez vyhazování při nenalezení", async () => {
    mockSelect.mockReturnValueOnce({ eq: mockEq });
    mockEq
      .mockReturnValueOnce({ eq: mockEq })
      .mockReturnValueOnce({ maybeSingle: mockMaybeSingle });
    mockMaybeSingle.mockResolvedValueOnce({
      data: { id: "t-det", workspace_id: "ws-1", status: "todo" },
      error: null,
    });

    const found = await fetchTaskById("t-det", "ws-1");
    expect(found).toEqual({ id: "t-det", workspace_id: "ws-1", status: "todo" });
    expect(mockEq).toHaveBeenNthCalledWith(1, "id", "t-det");
    expect(mockEq).toHaveBeenNthCalledWith(2, "workspace_id", "ws-1");
  });

  it("fetchTaskById vrátí null pro prázdné id a propaguje DB error", async () => {
    await expect(fetchTaskById("")).resolves.toBeNull();
    await expect(fetchTaskById(null)).resolves.toBeNull();
    expect(mockSelect).not.toHaveBeenCalled();

    mockSelect.mockReturnValueOnce({ eq: mockEq });
    mockEq.mockReturnValueOnce({ maybeSingle: mockMaybeSingle });
    mockMaybeSingle.mockResolvedValueOnce({ data: null, error: null });
    await expect(fetchTaskById("t-missing")).resolves.toBeNull();

    mockSelect.mockReturnValueOnce({ eq: mockEq });
    mockEq.mockReturnValueOnce({ maybeSingle: mockMaybeSingle });
    mockMaybeSingle.mockResolvedValueOnce({ data: null, error: { code: "500" } });
    await expect(fetchTaskById("t-err")).rejects.toEqual({ code: "500" });
  });

  it("fetchTaskTags přeskočí dotaz pro prázdné pole a ošetří error", async () => {
    await expect(fetchTaskTags([])).resolves.toEqual([]);
    expect(mockSelect).not.toHaveBeenCalled();

    mockSelect.mockReturnValueOnce({ in: mockIn });
    mockIn.mockReturnValueOnce({ order() { return this; }, range: async () => ({ data: [{ task_id: "t1", tag_id: "g1" }], error: null }) });
    await expect(fetchTaskTags(["t1"])).resolves.toEqual([{ task_id: "t1", tag_id: "g1" }]);

    mockSelect.mockReturnValueOnce({ in: mockIn });
    mockIn.mockReturnValueOnce({ order() { return this; }, range: async () => ({ data: null, error: { message: "tag fail" } }) });
    await expect(fetchTaskTags(["t1"])).rejects.toEqual({ message: "tag fail" });
  });
});

describe("updateTaskDB — handoff", () => {
  beforeEach(() => {
    mockUpdate.mockReset();
    mockEq.mockReset();
    mockNeq.mockReset();
    mockSelect.mockReset();
  });

  it("aplikuje handoff filtry (workspace, assignee, neuzavřené stavy)", async () => {
    mockUpdate.mockReturnValueOnce({ eq: mockEq });
    mockEq
      .mockReturnValueOnce({ eq: mockEq })
      .mockReturnValueOnce({ eq: mockEq })
      .mockReturnValueOnce({ neq: mockNeq });
    mockNeq
      .mockReturnValueOnce({ neq: mockNeq })
      .mockReturnValueOnce({ select: mockSelect });
    mockSelect.mockResolvedValueOnce({ data: [{ id: "t-ho" }], error: null });

    await updateTaskDB(
      "t-ho",
      { assigneeUserId: "user-2" },
      { workspaceId: "ws-1", from: "user-1" },
    );

    expect(mockEq).toHaveBeenNthCalledWith(1, "id", "t-ho");
    expect(mockEq).toHaveBeenNthCalledWith(2, "workspace_id", "ws-1");
    expect(mockEq).toHaveBeenNthCalledWith(3, "assignee_user_id", "user-1");
    expect(mockNeq).toHaveBeenNthCalledWith(1, "status", "done");
    expect(mockNeq).toHaveBeenNthCalledWith(2, "status", "deleted");
  });
});

describe("insertTask — FK race recovery (23503)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockInsert.mockReset();
    mockUpdate.mockReset();
    mockEq.mockReset();
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("při FK race (23503) uloží úkol do Inboxu a pak znovu naváže projekt", async () => {
    mockInsert
      .mockResolvedValue({ error: { code: "23503", message: "project FK missing" } });
    // After 7 failed primary attempts, fallback insert succeeds
    for (let i = 0; i < 7; i += 1) {
      mockInsert.mockResolvedValueOnce({ error: { code: "23503", message: "project FK missing" } });
    }
    mockInsert.mockResolvedValueOnce({ error: null });
    mockUpdate.mockReturnValueOnce({ eq: mockEq });
    mockEq.mockResolvedValueOnce({ error: null });

    const promise = insertTask(
      {
        id: "t-fk",
        title: "AI úkol",
        status: "todo",
        projectId: "proj-new",
        phases: [],
        subtasks: [],
        collaborators: ["Eva"],
        estimateMinutes: 30,
        waitingFor: "Klient",
        waitingContext: { summary: "Klient" },
        remindAt: "2026-07-01T08:00:00Z",
        assigneeUserId: "u2",
        recurrence: "daily",
      },
      "u1",
      "ws1",
    );

    await vi.runAllTimersAsync();
    const res = await promise;

    expect(res).toEqual({ ok: true, projectLinked: true, recovered: true });
    expect(mockInsert).toHaveBeenCalledTimes(8);
    expect(mockInsert.mock.calls[7][0].project_id).toBeNull();
    expect(mockUpdate).toHaveBeenCalledWith({ project_id: "proj-new" });
    expect(mockEq).toHaveBeenCalledWith("id", "t-fk");
  });

  it("při neúspěšném relinku po fallbacku vrátí projectLinked: false s varováním", async () => {
    for (let i = 0; i < 7; i += 1) {
      mockInsert.mockResolvedValueOnce({ error: { code: "23503", message: "project FK missing" } });
    }
    mockInsert.mockResolvedValueOnce({ error: null });
    mockUpdate.mockReturnValue({ eq: mockEq });
    mockEq.mockResolvedValue({ error: { code: "23503", message: "still missing" } });

    const promise = insertTask(
      { id: "t-fk2", title: "AI úkol 2", status: "todo", projectId: "proj-new", phases: [], subtasks: [] },
      "u1",
      "ws1",
    );

    await vi.runAllTimersAsync();
    const res = await promise;

    expect(res).toMatchObject({
      ok: true,
      projectLinked: false,
      warning: { code: "23503", message: "still missing" },
    });
  });

  it("vyhodí chybu pokud selže i fallback insert do Inboxu", async () => {
    for (let i = 0; i < 7; i += 1) {
      mockInsert.mockResolvedValueOnce({ error: { code: "23503", message: "project FK missing" } });
    }
    mockInsert.mockResolvedValueOnce({ error: { code: "42501", message: "denied" } });

    const promise = insertTask(
      { id: "t-fk3", title: "Fail", status: "todo", projectId: "proj-new", phases: [], subtasks: [] },
      "u1",
      "ws1",
    );
    const assertion = expect(promise).rejects.toEqual({ code: "42501", message: "denied" });

    await vi.runAllTimersAsync();
    await assertion;
  });
});

describe("deleteTaskDB, insertTaskTags & syncTaskTags", () => {
  beforeEach(() => {
    mockFrom.mockClear();
    mockInsert.mockReset();
    mockDelete.mockReset();
    mockEq.mockReset();
    mockIn.mockReset();
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("deleteTaskDB smaže vazby tagů a pak úkol; propaguje error z task_tags i tasks delete", async () => {
    mockDelete.mockReturnValueOnce({ eq: mockEq }).mockReturnValueOnce({ eq: mockEq });
    mockEq.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: null });

    await expect(deleteTaskDB("t1")).resolves.toBeUndefined();
    expect(mockFrom).toHaveBeenNthCalledWith(1, "task_tags");
    expect(mockFrom).toHaveBeenNthCalledWith(2, "tasks");

    mockDelete.mockReturnValueOnce({ eq: mockEq });
    mockEq.mockResolvedValueOnce({ error: { code: "42501", message: "tags denied" } });
    await expect(deleteTaskDB("t-tag-err")).rejects.toEqual({ code: "42501", message: "tags denied" });
    expect(mockDelete).toHaveBeenCalledTimes(3);

    mockDelete.mockReturnValueOnce({ eq: mockEq }).mockReturnValueOnce({ eq: mockEq });
    mockEq.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: { code: "42501" } });
    await expect(deleteTaskDB("t2")).rejects.toEqual({ code: "42501" });
  });

  it("insertTaskTags přeskočí prázdné pole, deduplikuje tagIds a vrací false při chybě", async () => {
    await expect(insertTaskTags("t1", [], "u1")).resolves.toBe(true);
    expect(mockInsert).not.toHaveBeenCalled();

    mockInsert.mockResolvedValueOnce({ error: null });
    await expect(insertTaskTags("t1", ["a", "a", "b"], "u1")).resolves.toBe(true);
    expect(mockInsert).toHaveBeenCalledWith([
      { owner: "u1", task_id: "t1", tag_id: "a" },
      { owner: "u1", task_id: "t1", tag_id: "b" },
    ]);

    mockInsert.mockResolvedValueOnce({ error: { code: "42501", message: "denied" } });
    await expect(insertTaskTags("t1", ["c"], "u1")).resolves.toBe(false);
  });

  it("syncTaskTags přidá nové tagy, odebere staré a propaguje chyby", async () => {
    mockInsert.mockResolvedValueOnce({ error: null });
    mockDelete.mockReturnValueOnce({ eq: mockEq });
    mockEq.mockReturnValueOnce({ in: mockIn });
    mockIn.mockResolvedValueOnce({ error: null });

    await syncTaskTags("t1", ["keep", "old"], ["keep", "new"], "u1");
    expect(mockInsert).toHaveBeenCalledWith([{ owner: "u1", task_id: "t1", tag_id: "new" }]);
    expect(mockIn).toHaveBeenCalledWith("tag_id", ["old"]);

    mockInsert.mockResolvedValueOnce({ error: { message: "insert err" } });
    await expect(syncTaskTags("t1", [], ["x"], "u1")).rejects.toEqual({ message: "insert err" });

    mockDelete.mockReturnValueOnce({ eq: mockEq });
    mockEq.mockReturnValueOnce({ in: mockIn });
    mockIn.mockResolvedValueOnce({ error: { message: "delete err" } });
    await expect(syncTaskTags("t1", ["x"], [], "u1")).rejects.toEqual({ message: "delete err" });
  });
});

it("kontrolovaný zápis neopakuje střet přes obyčejný update", async () => {
  mockRpc.mockResolvedValueOnce({ error: { code: "PT409" }, status: 409 });
  const calls = mockUpdate.mock.calls.length;
  await expect(updateTaskDB("t", { title: "B" }, null, "w", { title: "A" })).rejects.toMatchObject({ code: "PT409" });
  expect(mockRpc).toHaveBeenLastCalledWith("patch_task_checked", {
    p_space: "w", p_task: "t", p_before: { title: "A" }, p_patch: { title: "B" },
  });
  expect(mockUpdate.mock.calls.length).toBe(calls);
});
