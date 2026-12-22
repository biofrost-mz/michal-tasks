import { describe, expect, it } from "vitest";
import { aiToast, getAiErrorMessage, parseAiJsonResult } from "./aiErrors.js";

describe("getAiErrorMessage", () => {
  it("recognizes overloaded Gemini model errors", () => {
    const info = getAiErrorMessage(new Error('Gemini 503: {"error":{"message":"This model is currently experiencing high demand","status":"UNAVAILABLE"}}'));

    expect(info.type).toBe("model_overloaded");
    expect(info.severity).toBe("warning");
    expect(info.title).toBe("AI je teď přetížená");
  });

  it("recognizes missing or invalid API key configuration", () => {
    const info = getAiErrorMessage(new Error("invalid x-api-key"));

    expect(info.type).toBe("configuration");
    expect(info.severity).toBe("error");
  });

  it("recognizes missing edge function errors", () => {
    const info = getAiErrorMessage({ status: 404, message: "Function not found" });

    expect(info.type).toBe("not_deployed");
  });

  it("rozpozná auth, rate_limit, parse, server a unknown (vč. zkrácení nad 220 znaků)", () => {
    expect(getAiErrorMessage({ status: 401, message: "JWT expired" }).type).toBe("auth");
    expect(getAiErrorMessage("unauthorized").type).toBe("auth");

    expect(getAiErrorMessage({ status: 429, message: "Too many requests" }).type).toBe("rate_limit");
    expect(getAiErrorMessage(null, { error: "quota exceeded" }).type).toBe("rate_limit");

    expect(getAiErrorMessage(new Error("AI odpověď není validní JSON.")).type).toBe("parse");
    expect(getAiErrorMessage({ status: 500, message: "boom" }).type).toBe("server");
    expect(getAiErrorMessage(new Error("non-2xx status code")).type).toBe("server");

    const unknown = getAiErrorMessage(null, {});
    expect(unknown.type).toBe("unknown");
    expect(unknown.message).toBe("Zkus to za chvíli znovu.");

    // Anglický text uživateli nic neřekne; zůstane jen v raw pro log.
    const english = getAiErrorMessage(new Error("socket hang up"));
    expect(english.message).toBe("Zkus to za chvíli znovu.");
    expect(english.raw).toBe("socket hang up");

    const longErr = getAiErrorMessage(new Error("ž".repeat(250)));
    expect(longErr.type).toBe("unknown");
    expect(longErr.message.length).toBe(221);
    expect(longErr.message.endsWith("…")).toBe(true);
  });

  it("neoznačí obecné 'chybí' jako chybu konfigurace API klíče", () => {
    expect(getAiErrorMessage(new Error("Chybí oprávnění k tomuto úkolu")).type).toBe("unknown");
    expect(getAiErrorMessage(new Error("Chybí API klíč")).type).toBe("configuration");
    expect(getAiErrorMessage(new Error("Server configuration missing")).type).toBe("configuration");
  });

  it("stav přečte i z odpovědi Edge funkce (context.status)", () => {
    const http = (status) => ({ message: "Edge Function returned a non-2xx status code", context: { status } });
    expect(getAiErrorMessage(http(401)).type).toBe("auth");
    expect(getAiErrorMessage(http(429)).type).toBe("rate_limit");
    expect(getAiErrorMessage(http(413)).type).toBe("too_long");
    expect(getAiErrorMessage(http(500)).type).toBe("server");
    expect(getAiErrorMessage({ message: "Failed to send a request to the Edge Function", context: {} }).type).toBe("network");
  });

  it("v hláškách není nic technického", () => {
    for (const [status, message] of [[401, "x"], [404, "x"], [413, "x"], [429, "x"], [503, "x"], [500, "x"], [0, "invalid x-api-key"], [0, "parse"], [0, "Failed to fetch"], [0, "?"]]) {
      const info = getAiErrorMessage({ status, message });
      expect(`${info.title} ${info.message}`).not.toMatch(/supabase|edge|secret|fallback|json|api|log/i);
    }
  });

  it("aiToast vrátí hlášku s nadpisem, vysvětlením a typem", () => {
    expect(aiToast({ status: 429, message: "x" })).toEqual({ title: "AI má pro teď vyčerpaný limit", description: "Zkus to za hodinu.", type: "warning" });
  });
});

describe("parseAiJsonResult", () => {
  it("parses JSON wrapped in a markdown code block with surrounding whitespace", () => {
    const parsed = parseAiJsonResult('  \n```json\n{"priority":"high","reason":"Test"}\n```\n  ');

    expect(parsed).toEqual({ priority: "high", reason: "Test" });
  });

  it("vrací ne-string vstup beze změny a u nevalidního JSON zachová cause i raw", () => {
    const obj = { ok: true };
    expect(parseAiJsonResult(obj)).toBe(obj);
    expect(parseAiJsonResult(null)).toBeNull();

    let caught;
    try {
      parseAiJsonResult("not json");
    } catch (e) {
      caught = e;
    }
    expect(caught.message).toBe("AI odpověď není validní JSON.");
    expect(caught.raw).toBe("not json");
    expect(caught.cause).toBeInstanceOf(SyntaxError);
  });
});
