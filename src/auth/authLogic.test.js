import { describe, expect, it } from "vitest";
import { authErrorMessage, authRedirectUrl, cleanedAfterLogin, isPasswordStrongEnough, parseAuthUrl, safeNext } from "./authLogic.js";

describe("authLogic", () => {
  it("návrat jen na stránku aplikace", () => {
    expect(safeNext("#tasks")).toBe("tasks");
    expect(safeNext("project-detail?id=0b1c-22")).toBe("project-detail?id=0b1c-22");
    expect(safeNext("#dashboard")).toBeNull();
    expect(safeNext("https://zlo.example")).toBeNull();
    expect(safeNext("access_token=eyJ&type=magiclink")).toBeNull();
    expect(safeNext("tasks?x=<script>")).toBeNull();
  });

  it("odkaz z e-mailu zachová pozvánku a stránku", () => {
    expect(authRedirectUrl("https://t.cz/?invite=abc#project-detail?id=p1")).toBe("https://t.cz/?invite=abc&next=project-detail%3Fid%3Dp1");
    expect(authRedirectUrl("https://t.cz/#tasks", { reset: true })).toBe("https://t.cz/?reset=1&next=tasks");
    expect(authRedirectUrl("https://t.cz/#dashboard")).toBe("https://t.cz/");
  });

  it("rozpozná obnovu, pozvánku a chybu odkazu", () => {
    expect(parseAuthUrl("https://t.cz/?reset=1")).toMatchObject({ reset: true, invite: null, linkError: null });
    expect(parseAuthUrl("https://t.cz/#access_token=x&type=recovery").reset).toBe(true);
    expect(parseAuthUrl("https://t.cz/?invite=tok&next=notes")).toMatchObject({ invite: "tok", next: "notes" });
    const err = parseAuthUrl("https://t.cz/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired");
    expect(err.linkError).toMatch(/vypršel/);
  });

  it("po přihlášení uklidí adresu a otevře původní stránku", () => {
    expect(cleanedAfterLogin("https://t.cz/?next=tasks&invite=x")).toEqual({ url: "/?invite=x#tasks", next: "tasks" });
    expect(cleanedAfterLogin("https://t.cz/?reset=1#error=access_denied&error_code=otp_expired")).toEqual({ url: "/", next: null });
    expect(cleanedAfterLogin("https://t.cz/#notes")).toEqual({ url: "/#notes", next: null });
  });

  it("české hlášky místo anglických", () => {
    expect(authErrorMessage({ message: "Invalid login credentials", status: 400 })).toBe("Chybný e-mail nebo heslo.");
    expect(authErrorMessage({ message: "Signups not allowed for otp", status: 422 }, "magic")).toMatch(/nemáme účet/);
    expect(authErrorMessage({ message: "Email rate limit exceeded", status: 429 }, "magic")).toMatch(/Příliš mnoho/);
    expect(authErrorMessage({ message: "Auth session missing!" }, "reset")).toMatch(/vypršel/);
    expect(authErrorMessage({ message: "Failed to fetch" })).toMatch(/připojení/);
    expect(authErrorMessage({ message: "something weird" }, "signup")).toMatch(/Registrace/);
  });

  it("síla hesla", () => {
    expect(isPasswordStrongEnough("Kratke1")).toBe(false);
    expect(isPasswordStrongEnough("DostatecneDlouhe1")).toBe(true);
  });
});
