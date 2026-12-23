// Modely AI na jednom místě a čtení jejich odpovědí. Bez závislosti na Deno, testuje se ve Vitestu.
// Vyřazování: https://platform.claude.com/docs/en/about-claude/model-deprecations a https://aistudio.google.com/docs/deprecations
import type { AiMessage, AiTier } from "./ai.ts";

export const GEMINI_MODELS: Record<AiTier, string[]> = {
  flash: ["gemini-3.5-flash-lite", "gemini-3.6-flash"],
  pro: ["gemini-3.8-flash", "gemini-3.6-flash"],
};

/** `thinks` = model před odpovědí vždy přemýšlí a tokeny na to se počítají do max_tokens. */
export const CLAUDE_MODELS: Record<AiTier, { id: string; label: string; thinks: boolean }> = {
  flash: { id: "claude-haiku-4-5-20251001", label: "Claude Haiku 4.5", thinks: false },
  pro: { id: "claude-sonnet-5-6", label: "Claude Sonnet 5.6", thinks: true },
};
/** Přemýšlení se počítá do limitu délky odpovědi, proto rezerva navíc. */
export const THINKING_ROOM = 6000;

export type AiReply = { text: string; problem?: undefined } | { problem: string; text?: undefined };

export function claudeBody(tier: AiTier, input: { system: string; messages: AiMessage[]; maxTokens: number }) {
  const { id, thinks } = CLAUDE_MODELS[tier];
  return {
    model: id,
    max_tokens: input.maxTokens + (thinks ? THINKING_ROOM : 0),
    ...(thinks ? { output_config: { effort: "low" } } : {}),
    system: input.system,
    messages: input.messages.map((m) => ({ role: m.role === "model" ? "assistant" : "user", content: m.text })),
  };
}

const done = (text: string): AiReply => (text.trim() ? { text: text.trim() } : { problem: "prázdná odpověď" });

export function readClaude(data: { stop_reason?: string; content?: { type: string; text?: string }[] }): AiReply {
  if (data.stop_reason === "refusal") return { problem: "odmítnuto" };
  if (data.stop_reason === "max_tokens") return { problem: "useknutá odpověď" };
  return done((data.content ?? []).filter((b) => b.type === "text").map((b) => b.text ?? "").join(""));
}

export function readGemini(data: { candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[] }): AiReply {
  const candidate = data.candidates?.[0];
  if (candidate?.finishReason === "MAX_TOKENS") return { problem: "useknutá odpověď" };
  return done((candidate?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? "").join(""));
}
