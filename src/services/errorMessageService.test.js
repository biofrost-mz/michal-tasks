import { describe, expect, it } from "vitest";
import {
  appendFriendlyError,
  getFriendlyErrorMessage,
  isNetworkError,
  isPermissionError,
  reportMessage,
} from "./errorMessageService.js";

describe("errorMessageService", () => {
  it("pozná Supabase RLS a permission denied chyby", () => {
    const error = { code: "42501", message: "new row violates row-level security policy" };

    expect(isPermissionError(error)).toBe(true);
    expect(getFriendlyErrorMessage(error)).toBe("Na tohle nemáš v tomto prostoru oprávnění.");
  });

  it("překládá auth/session chyby do použitelné hlášky", () => {
    expect(getFriendlyErrorMessage({ status: 401, message: "JWT expired" })).toBe(
      "Přihlášení vypršelo. Odhlas se a přihlas znovu."
    );
  });

  it("anglickou nebo technickou chybu neukáže, dá místo ní, co se nepovedlo", () => {
    expect(getFriendlyErrorMessage({ message: "canceling statement due to statement timeout" }, "Úkol se nepodařilo uložit")).toBe("Úkol se nepodařilo uložit");
    expect(getFriendlyErrorMessage("Unexpected token < in JSON", "Nešlo to")).toBe("Nešlo to");
    expect(getFriendlyErrorMessage({ message: "Invite is invalid or expired" })).toBe("Pozvánka už neplatí.");
  });

  it("zachová známé aplikační hlášky a fallback", () => {
    expect(getFriendlyErrorMessage({ message: "Prostor může přejmenovat jen vlastník." })).toBe(
      "Prostor může přejmenovat jen vlastník."
    );
    expect(getFriendlyErrorMessage(null, "Něco se nepovedlo")).toBe("Něco se nepovedlo");
  });

  it("připojí přátelskou část k obecnému textu optimistické mutace", () => {
    expect(appendFriendlyError("Úkol se nepodařilo uložit", { code: "42501", message: "permission denied" })).toBe(
      "Úkol se nepodařilo uložit: Na tohle nemáš v tomto prostoru oprávnění."
    );
  });

  it.each(["TypeError: Failed to fetch", "TypeError: Load failed", "NetworkError when attempting to fetch resource."])(
    "výpadek sítě hlásí česky a řekne, co se neuložilo (%s)",
    (message) => {
      const error = { message, code: "" };
      expect(isNetworkError(error)).toBe(true);
      expect(reportMessage("Úkol se nepodařilo uložit", error)).toBe(
        "Úkol se nepodařilo uložit: Server teď není dostupný. Zkontroluj připojení."
      );
    },
  );

  it("nezdvojí vysvětlení, které už hláška obsahuje", () => {
    const error = { message: "TypeError: Failed to fetch" };
    const once = appendFriendlyError("Úkol se nepodařilo uložit", error);
    expect(reportMessage(once, error)).toBe(once);
  });

  it("ostatní chyby hlásí jako dosud", () => {
    expect(reportMessage("Nejde to", { code: "42501" })).toBe("Na tohle nemáš v tomto prostoru oprávnění.");
    expect(reportMessage("Jen text")).toBe("Jen text");
  });
});
