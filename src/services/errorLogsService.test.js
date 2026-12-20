import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  invoke: vi.fn(),
  select: vi.fn(),
  order: vi.fn(),
  limit: vi.fn(),
  deleteFn: vi.fn(),
  inFn: vi.fn(),
  ltFn: vi.fn(),
}));

vi.mock("../supabase.js", () => ({
  supabase: {
    auth: { getSession: mocks.getSession },
    functions: { invoke: mocks.invoke },
    from: vi.fn(() => ({
      select: mocks.select,
      delete: mocks.deleteFn,
    })),
  },
}));
import { APP_VERSION } from "../appMeta.js";
import {
  clearLocalErrorLogs,
  createSimulatedErrorLog,
  deleteRemoteErrorLogsByIds,
  deleteRemoteErrorLogsOlderThan,
  fetchRemoteErrorLogs,
  getLocalErrorLogs,
  redactLocalErrorLog,
  sanitizeErrorLog,
  saveErrorLog,
  saveLocalErrorLog,
  sendRemoteErrorLog,
} from "./errorLogsService.js";

function installLocalStorageMock() {
  const store = new Map();
  vi.stubGlobal("localStorage", {
    getItem: vi.fn((key) => store.get(key) || null),
    setItem: vi.fn((key, value) => store.set(key, String(value))),
    removeItem: vi.fn((key) => store.delete(key)),
  });
  vi.stubGlobal("window", {
    location: { href: "https://tasks.example.test/admin" },
    dispatchEvent: vi.fn(),
  });
  vi.stubGlobal("CustomEvent", class CustomEvent {
    constructor(type, init) {
      this.type = type;
      this.detail = init?.detail;
    }
  });
}

describe("errorLogsService", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    installLocalStorageMock();
  });

  it("sanitizes error logs before remote submit", () => {
    const sanitized = sanitizeErrorLog({
      severity: "fatal",
      type: "runtime",
      message: "x".repeat(1400),
      filename: "App.jsx",
      lineno: "12",
      colno: "5",
      stack: "stack".repeat(2000),
      metadata: { module: "test" },
    });

    expect(sanitized.severity).toBe("fatal");
    expect(sanitized.type).toBe("runtime");
    expect(sanitized.message.length).toBe(1200);
    expect(sanitized.stack.length).toBe(6000);
    expect(sanitized.lineno).toBe(12);
    expect(sanitized.colno).toBe(5);
    expect(sanitized.url).toBe("https://tasks.example.test/admin");
    expect(sanitized.appVersion).toBe(APP_VERSION);
    expect(sanitized.metadata).toMatchObject({ source: "global_error_logger", module: "test" });
  });

  it("logy neobsahují tokeny z adresy ani ze zprávy", () => {
    const original = globalThis.window.location;
    Object.defineProperty(globalThis.window, "location", { configurable: true, value: { href: "https://tasks.example.test/?invite=pozvanka123#access_token=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.abcdefghijk&type=magiclink" } });
    try {
      const s = sanitizeErrorLog({ message: "verify?token_hash=tajny999 selhal", stack: "at x (Bearer abcdefghijklmnopqrstu)" });
      expect(s.url).toBe("https://tasks.example.test/");
      expect(JSON.stringify(s)).not.toMatch(/pozvanka123|eyJhbGci|tajny999|abcdefghijklmnopqrstu/);
      saveLocalErrorLog({ id: 1, message: "code=tajny777", url: "https://x.test/?invite=abc" });
      const local = JSON.stringify(getLocalErrorLogs());
      expect(local).not.toMatch(/tajny777|invite=abc/);
    } finally {
      Object.defineProperty(globalThis.window, "location", { configurable: true, value: original });
    }
  });

  it("saves and reads local error logs and dispatches redacted event detail", () => {
    saveLocalErrorLog({
      id: "1",
      message: "První chyba code=secret999",
      url: "https://x.test/?invite=tok123",
    });
    saveLocalErrorLog({ id: "2", message: "Druhá chyba" });

    const logs = getLocalErrorLogs();
    expect(logs).toHaveLength(2);
    expect(logs[0].message).toBe("Druhá chyba");
    expect(logs[1].message).not.toContain("secret999");

    const firstEvent = globalThis.window.dispatchEvent.mock.calls[0][0];
    expect(firstEvent.type).toBe("mt3:error_logged");
    expect(JSON.stringify(firstEvent.detail)).not.toMatch(/secret999|invite=tok123/);
  });

  it("keeps only the latest 50 local logs", () => {
    for (let i = 0; i < 55; i += 1) {
      saveLocalErrorLog({ id: String(i), message: `Chyba ${i}` });
    }

    const logs = getLocalErrorLogs();
    expect(logs).toHaveLength(50);
    expect(logs[0].message).toBe("Chyba 54");
    expect(logs.at(-1).message).toBe("Chyba 5");
  });

  it("clears local error logs", () => {
    saveLocalErrorLog({ id: "1", message: "Chyba" });
    clearLocalErrorLogs();

    expect(getLocalErrorLogs()).toEqual([]);
  });

  it("creates simulated bug report log", () => {
    const log = createSimulatedErrorLog();

    expect(log.type).toBe("simulated");
    expect(log.message).toContain("Testovací chyba");
    expect(log.url).toBe("https://tasks.example.test/admin");
  });

  it("redactLocalErrorLog a getLocalErrorLogs zvládají nevalidní vstupy i chyby localStorage", () => {
    expect(redactLocalErrorLog(null)).toBeNull();
    expect(redactLocalErrorLog("str")).toBe("str");
    expect(redactLocalErrorLog({ id: 1 })).toEqual({ id: 1 });

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    localStorage.getItem.mockImplementationOnce(() => "{broken-json");
    expect(getLocalErrorLogs()).toEqual([]);

    localStorage.setItem.mockImplementationOnce(() => {
      throw new Error("QuotaExceededError");
    });
    expect(saveLocalErrorLog({ id: 2, message: "x" })).toBe(false);

    localStorage.removeItem.mockImplementationOnce(() => {
      throw new Error("storage blocked");
    });
    expect(clearLocalErrorLogs()).toBe(false);
    expect(warnSpy).toHaveBeenCalledTimes(3);
    warnSpy.mockRestore();
  });

  it("sanitizeErrorLog doplňuje výchozí hodnoty a ignoruje ne-číselná lineno/colno", () => {
    const s = sanitizeErrorLog({ lineno: "abc", colno: undefined });
    expect(s.severity).toBe("error");
    expect(s.type).toBe("client_error");
    expect(s.message).toBe("Neznámá chyba");
    expect(s.filename).toBeNull();
    expect(s.lineno).toBeNull();
    expect(s.colno).toBeNull();
    expect(s.stack).toBeNull();
  });

  it("fetchRemoteErrorLogs, deleteRemoteErrorLogsByIds a deleteRemoteErrorLogsOlderThan", async () => {
    mocks.select.mockReturnValueOnce({ order: mocks.order });
    mocks.order.mockReturnValueOnce({ limit: mocks.limit });
    mocks.limit.mockResolvedValueOnce({ data: [{ id: "e1" }], error: null });
    await expect(fetchRemoteErrorLogs(20)).resolves.toEqual([{ id: "e1" }]);
    expect(mocks.limit).toHaveBeenCalledWith(20);

    mocks.select.mockReturnValueOnce({ order: mocks.order });
    mocks.order.mockReturnValueOnce({ limit: mocks.limit });
    mocks.limit.mockResolvedValueOnce({ data: null, error: { message: "fetch fail" } });
    await expect(fetchRemoteErrorLogs()).rejects.toEqual({ message: "fetch fail" });

    await expect(deleteRemoteErrorLogsByIds([])).resolves.toBe(0);
    expect(mocks.deleteFn).not.toHaveBeenCalled();

    mocks.deleteFn.mockReturnValueOnce({ in: mocks.inFn });
    mocks.inFn.mockResolvedValueOnce({ error: null });
    await expect(deleteRemoteErrorLogsByIds(["e1", "e2"])).resolves.toBe(2);

    mocks.deleteFn.mockReturnValueOnce({ in: mocks.inFn });
    mocks.inFn.mockResolvedValueOnce({ error: { message: "del fail" } });
    await expect(deleteRemoteErrorLogsByIds(["e1"])).rejects.toEqual({ message: "del fail" });

    mocks.deleteFn.mockReturnValueOnce({ lt: mocks.ltFn });
    mocks.ltFn.mockResolvedValueOnce({ error: null });
    const cutoff = await deleteRemoteErrorLogsOlderThan(7);
    expect(typeof cutoff).toBe("string");
    expect(mocks.ltFn).toHaveBeenCalledWith("created_at", cutoff);

    mocks.deleteFn.mockReturnValueOnce({ lt: mocks.ltFn });
    mocks.ltFn.mockResolvedValueOnce({ error: { message: "lt fail" } });
    await expect(deleteRemoteErrorLogsOlderThan(7)).rejects.toEqual({ message: "lt fail" });
  });

  it("saveErrorLog uloží lokálně a sendRemoteErrorLog v test/dev režimu bez flagu neodesílá", async () => {
    expect(saveErrorLog({ id: "s1", message: "test" })).toBe(true);
    await expect(sendRemoteErrorLog({ type: "t", message: "m", filename: "f" })).resolves.toBe(false);
    expect(mocks.invoke).not.toHaveBeenCalled();
  });
});
