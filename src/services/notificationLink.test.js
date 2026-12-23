import { describe, expect, it, vi } from "vitest";
import { openFromNotification, taskFromUrl } from "./notificationLink.js";

const origin = "https://app.test";
describe("klepnutí na upozornění", () => {
  it("běžící aplikaci zobrazí a pošle jí odkaz", async () => {
    const client = { focus: vi.fn(async () => {}), postMessage: vi.fn() };
    const clients = { matchAll: async () => [client], openWindow: vi.fn() };
    await openFromNotification(clients, "/?task=t1", origin);
    expect(client.focus).toHaveBeenCalled();
    expect(client.postMessage).toHaveBeenCalledWith({ type: "OPEN_LINK", url: "/?task=t1" });
    expect(clients.openWindow).not.toHaveBeenCalled();
  });
  it("zavřenou aplikaci otevře na odkazu", async () => {
    const clients = { matchAll: async () => [], openWindow: vi.fn() };
    await openFromNotification(clients, "/?task=t1", origin);
    expect(clients.openWindow).toHaveBeenCalledWith("/?task=t1");
  });
  it("cizí adresu neotevře, ukáže aplikaci", async () => {
    const clients = { matchAll: async () => [], openWindow: vi.fn() };
    await openFromNotification(clients, "https://jinde.test/x", origin);
    expect(clients.openWindow).toHaveBeenCalledWith("/");
  });
  it("když okno nejde zobrazit, odkaz se přesto předá", async () => {
    const client = { focus: vi.fn(async () => { throw new Error("blocked"); }), postMessage: vi.fn() };
    await openFromNotification({ matchAll: async () => [client], openWindow: vi.fn() }, "/?task=t1", origin);
    expect(client.postMessage).toHaveBeenCalled();
  });
  it("vyčte úkol z odkazu", () => {
    expect(taskFromUrl("/?task=t1", origin)).toBe("t1");
    expect(taskFromUrl("/", origin)).toBeNull();
    expect(taskFromUrl("https://jinde.test/?task=t1", origin)).toBeNull();
  });
});
