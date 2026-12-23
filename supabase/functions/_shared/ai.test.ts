import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("https://esm.sh/@supabase/supabase-js@2", () => ({ createClient: vi.fn() }));
import { callAi } from "./ai.ts";

const ask = { tier: "pro" as const, system: "s", messages: [{ role: "user" as const, text: "t" }], logPrefix: "test" };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const gemini = (text: string) => reply({ candidates: [{ finishReason: "STOP", content: { parts: [{ text }] } }] });
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("Deno", { env: { get: (k: string) => ({ GOOGLE_GENERATIVE_AI_API_KEY: "g", ANTHROPIC_API_KEY: "a" } as Record<string, string>)[k] } });
  for (const m of ["log", "warn", "error"] as const) vi.spyOn(console, m).mockImplementation(() => {});
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("callAi", () => {
  it("odpoví první model a každé volání má časový limit", async () => {
    fetchMock.mockResolvedValue(gemini("ahoj"));
    expect(await callAi(ask)).toMatchObject({ text: "ahoj", provider: "gemini", model: "gemini-3.8-flash" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).generationConfig.maxOutputTokens).toBeGreaterThan(8192);
  });
  it("při výpadku Googlu odpoví záložní Claude", async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes("googleapis")) throw new DOMException("timeout", "TimeoutError");
      return reply({ stop_reason: "end_turn", content: [{ type: "thinking", thinking: "" }, { type: "text", text: "záloha" }] });
    });
    expect(await callAi(ask)).toMatchObject({ text: "záloha", provider: "claude" });
    expect(fetchMock.mock.calls.at(-1)![1].signal).toBeInstanceOf(AbortSignal);
  });
  it("useknutou odpověď zkusí další model", async () => {
    fetchMock.mockResolvedValueOnce(reply({ candidates: [{ finishReason: "MAX_TOKENS", content: { parts: [{ text: "pů" }] } }] })).mockResolvedValueOnce(gemini("celá"));
    expect((await callAi(ask)).text).toBe("celá");
  });
  it("když selže všechno, skončí chybou", async () => {
    fetchMock.mockImplementation(async () => reply({ error: "x" }, 500));
    await expect(callAi(ask)).rejects.toThrow("AI není dostupné");
  });
});
