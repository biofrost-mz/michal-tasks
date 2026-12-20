import { describe, expect, it } from "vitest";
import { formatAiToast, getAiErrorMessage, parseAiJsonResult } from "./aiErrors.js";

describe("getAiErrorMessage", () => {
  it("recognizes overloaded Gemini model errors", () => {
    const info = getAiErrorMessage(new Error('Gemini 503: {"error":{"message":"This model is currently experiencing high demand","status":"UNAVAILABLE"}}'));

    expect(info.type).toBe("model_overloaded");
    expect(info.severity).toBe("warning");
    expect(info.title).toBe("AI model je přetížený");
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
    expect(unknown.message).toBe("Neznámá chyba AI služby.");

    const longErr = getAiErrorMessage(new Error("z".repeat(250)));
    expect(longErr.type).toBe("unknown");
    expect(longErr.message.length).toBe(221);
    expect(longErr.message.endsWith("…")).toBe(true);
  });

  it("neoznačí obecné 'chybí' jako chybu konfigurace API klíče", () => {
    expect(getAiErrorMessage(new Error("Chybí oprávnění k tomuto úkolu")).type).toBe("unknown");
    expect(getAiErrorMessage(new Error("Chybí API klíč")).type).toBe("configuration");
    expect(getAiErrorMessage(new Error("Server configuration missing")).type).toBe("configuration");
  });

  it("formatAiToast spojí title a message", () => {
    const text = formatAiToast({ status: 401, message: "invalid token" });
    expect(text).toContain("AI vyžaduje nové přihlášení:");
    expect(text).toContain("relace pravděpodobně vypršela");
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
