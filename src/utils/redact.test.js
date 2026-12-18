import { describe, expect, it } from "vitest";
import { redactSecrets, safeUrl } from "./redact.js";

const jwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U";

describe("redact", () => {
  it("adresa bez dotazu a tokenů v hashi", () => {
    expect(safeUrl(`https://tasks.zichmichal.cz/?invite=abc123#access_token=${jwt}&type=magiclink`)).toBe("https://tasks.zichmichal.cz/");
    expect(safeUrl("https://tasks.zichmichal.cz/#tasks")).toBe("https://tasks.zichmichal.cz/#tasks");
    expect(safeUrl("https://x.cz/a/b?code=1")).toBe("https://x.cz/a/b");
    expect(safeUrl("nesmysl?token=tajne")).toBe("nesmysl");
    expect(safeUrl(null)).toBeNull();
  });
  it("skryje tokeny ve zprávách a stacku", () => {
    const msg = `Chyba při /verify?token_hash=xyz789&type=magiclink, Authorization: Bearer abcdefghijklmnop1234, klíč znt_ABCdef123456, jwt ${jwt}`;
    const out = redactSecrets(msg);
    expect(out).not.toMatch(/xyz789|abcdefghijklmnop1234|ABCdef123456|eyJhbGci/);
    expect(out).toContain("token_hash=[skryto]");
    expect(out).toContain("Bearer [skryto]");
    expect(out).toContain("znt_[skryto]");
    expect(out).toContain("[jwt]");
    expect(redactSecrets("Běžná chyba: Cannot read properties of null")).toBe("Běžná chyba: Cannot read properties of null");
  });
});
