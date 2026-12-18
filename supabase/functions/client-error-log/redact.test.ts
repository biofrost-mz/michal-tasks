import { describe, expect, it } from "vitest";
import { redactSecrets, safeUrl } from "./redact.ts";
import * as client from "../../../src/utils/redact.js";

const samples = [
  "https://tasks.zichmichal.cz/?invite=abc#access_token=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sigsigsigsig&type=magiclink",
  "Chyba verify?token_hash=xyz&type=1 Bearer abcdefghijklmnopqr znt_ABCDEF123456",
  "https://tasks.zichmichal.cz/#notes",
  "neplatná adresa?code=123",
];

describe("client-error-log redact", () => {
  it("shoduje se s klientem", () => {
    for (const s of samples) {
      expect(redactSecrets(s)).toBe(client.redactSecrets(s));
      expect(safeUrl(s)).toBe(client.safeUrl(s));
    }
  });
  it("nic tajného nezůstane", () => {
    const out = samples.map((s) => redactSecrets(safeUrl(s))).join(" ");
    expect(out).not.toMatch(/abc#|eyJhbGci|xyz&|abcdefghijklmnopqr|ABCDEF123456|code=123/);
  });
});
