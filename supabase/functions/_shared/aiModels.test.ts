import { describe, expect, it } from "vitest";
import { CLAUDE_MODELS, GEMINI_MODELS, claudeBody, readClaude, readGemini } from "./aiModels.ts";

// Vypnuté nebo jen přesměrované modely. Při dalším vyřazení přidej ID sem.
const RETIRED = [
  "claude-sonnet-4-5-20250929", "claude-sonnet-4-20250514", "claude-3-5-haiku-20241022",
  "gemini-2.0-flash", "gemini-2.0-flash-lite", "gemini-2.5-pro", "gemini-2.5-flash", "gemini-3-pro-preview",
];

describe("modely AI", () => {
  it("nepoužívá vypnutý model a každá úroveň má zálohu", () => {
    const used = [...Object.values(GEMINI_MODELS).flat(), ...Object.values(CLAUDE_MODELS).map((m) => m.id)];
    expect(used.filter((id) => RETIRED.includes(id))).toEqual([]);
    for (const list of Object.values(GEMINI_MODELS)) expect(new Set(list).size).toBeGreaterThan(1);
  });
  it("model, který přemýšlí, dostane na odpověď místo navíc", () => {
    const body = claudeBody("pro", { system: "s", messages: [{ role: "model", text: "a" }], maxTokens: 2048 });
    expect(body).toMatchObject({ model: "claude-sonnet-5-6", output_config: { effort: "low" }, messages: [{ role: "assistant", content: "a" }] });
    expect(body.max_tokens).toBeGreaterThanOrEqual(2048 + 4000);
    // Haiku 4.5 parametr effort odmítne.
    expect(claudeBody("flash", { system: "s", messages: [], maxTokens: 1500 })).toEqual({ model: "claude-haiku-4-5-20251001", max_tokens: 1500, system: "s", messages: [] });
  });
  it("z odpovědi vezme jen text, ne přemýšlení", () => {
    expect(readClaude({ stop_reason: "end_turn", content: [{ type: "thinking", thinking: "" }, { type: "text", text: " Plán " }, { type: "text", text: "dne" }] })).toEqual({ text: "Plán dne" });
    expect(readGemini({ candidates: [{ finishReason: "STOP", content: { parts: [{ thought: true, text: "úvaha" }, { text: "Od" }, { text: "pověď" }] } }] })).toEqual({ text: "Odpověď" });
  });
  it("useknutou, odmítnutou a prázdnou odpověď nevydává za hotovou", () => {
    expect(readClaude({ stop_reason: "max_tokens", content: [{ type: "text", text: "{\"a\":" }] })).toEqual({ problem: "useknutá odpověď" });
    expect(readClaude({ stop_reason: "refusal", content: [] })).toEqual({ problem: "odmítnuto" });
    expect(readClaude({ content: [] })).toEqual({ problem: "prázdná odpověď" });
    expect(readGemini({ candidates: [{ finishReason: "MAX_TOKENS", content: { parts: [{ text: "pů" }] } }] })).toEqual({ problem: "useknutá odpověď" });
    expect(readGemini({})).toEqual({ problem: "prázdná odpověď" });
  });
});
