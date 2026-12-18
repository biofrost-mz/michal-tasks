import { afterEach, it, expect, vi } from "vitest";
import { enableDevice, disableDevice, inspectDevice } from "./pushDevice.js";
import {
  readPushPrivacy,
  writePushPrivacy,
  displayPush,
} from "./pushPrivacy.js";
import { supabase } from "../supabase.js";

vi.mock("../supabase.js", () => ({ supabase: { from: vi.fn() } }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});
const row = {
  id: "1",
  workspace_id: "studio",
  endpoint: "https://push.example.invalid/abc",
};
function fixture({
  permission = "granted",
  existing = true,
  fail = false,
} = {}) {
  const sub = {
    endpoint: row.endpoint,
    toJSON: () => ({
      endpoint: row.endpoint,
      keys: { auth: "auth", p256dh: "key" },
    }),
    unsubscribe: vi.fn().mockResolvedValue(true),
  };
  const result = { data: [row], error: fail ? new Error("offline") : null };
  const reg = {
    active: true,
    pushManager: {
      getSubscription: vi.fn().mockResolvedValue(existing ? sub : null),
      subscribe: vi.fn().mockResolvedValue(sub),
    },
  };
  vi.stubGlobal("Notification", {
    permission,
    requestPermission: vi.fn().mockResolvedValue(permission),
  });
  vi.stubGlobal("PushManager", class {});
  vi.stubGlobal("navigator", {
    serviceWorker: { getRegistration: vi.fn().mockResolvedValue(reg) },
  });
  vi.stubGlobal("window", globalThis);
  const table = {
    ...result,
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    single: vi.fn().mockResolvedValue(result),
    delete: vi.fn().mockReturnThis(),
    upsert: vi.fn().mockResolvedValue(result),
  };
  supabase.from.mockReturnValue(table);
  return { sub, reg, table };
}
it("checks account and workspace before reporting active push", async () => {
  const { table, reg } = fixture();
  expect((await inspectDevice("me", "studio", "test")).phase).toBe("on");
  expect(table.eq).toHaveBeenCalledWith("user_id", "me");
  expect((await inspectDevice("me", "home", "test")).phase).toBe("other");
  table.data = [];
  expect((await inspectDevice("me", "studio", "test")).phase).toBe("off");
  reg.active = false;
  expect((await inspectDevice("me", "studio", "test")).phase).toBe(
    "unregistered",
  );
  expect((await inspectDevice("me", "studio", "")).phase).toBe("configuration");
  expect(Notification.requestPermission).not.toHaveBeenCalled();
});
it("does not register denied or dismissed permissions", async () => {
  const { reg, table } = fixture({ permission: "denied" });
  expect((await inspectDevice("me", "studio", "test")).phase).toBe("denied");
  expect(await enableDevice("me", "studio", reg, "test")).toBe("denied");
  Notification.requestPermission.mockResolvedValue("default");
  expect(await enableDevice("me", "studio", reg, "test")).toBe("dismissed");
  expect(table.upsert).not.toHaveBeenCalled();
});
it("saves the correct account, workspace and endpoint", async () => {
  const { reg, table } = fixture({ existing: false });
  expect(await enableDevice("me", "studio", reg, "AQID")).toBe("on");
  expect(table.upsert).toHaveBeenCalledWith(
    {
      endpoint: row.endpoint,
      auth: "auth",
      p256dh: "key",
      user_id: "me",
      workspace_id: "studio",
    },
    { onConflict: "user_id,endpoint" },
  );
});
it.each([true, false])(
  "rolls back only newly created registrations on write failure (existing %s)",
  async (existing) => {
    const { reg, sub } = fixture({ existing, fail: true });
    await expect(enableDevice("me", "studio", reg, "AQID")).rejects.toThrow(
      "offline",
    );
    expect(sub.unsubscribe).toHaveBeenCalledTimes(existing ? 0 : 1);
  },
);
it("checks the endpoint, account and space on removal", async () => {
  const { reg, table, sub } = fixture();
  await expect(disableDevice("me", "other", { reg, row })).rejects.toThrow();
  await expect(
    disableDevice("me", "studio", {
      reg,
      row: { ...row, endpoint: "changed" },
    }),
  ).rejects.toThrow();
  expect(table.delete).not.toHaveBeenCalled();
  await disableDevice("me", "studio", { reg, row });
  expect(table.eq.mock.calls).toEqual([
    ["id", "1"],
    ["user_id", "me"],
    ["workspace_id", "studio"],
  ]);
  expect(sub.unsubscribe).toHaveBeenCalledOnce();
});
it("keeps the subscription when account removal fails", async () => {
  const { reg, sub } = fixture({ fail: true });
  await expect(disableDevice("me", "studio", { reg, row })).rejects.toThrow(
    "offline",
  );
  expect(sub.unsubscribe).not.toHaveBeenCalled();
});
const payload = {
  title: "Soukromá zpráva",
  body: "Obsah úkolu",
  tag: "task",
  data: { url: "/?task=123" },
};
it("hides push text across page and service worker without losing the destination", async () => {
  const store = new Map();
  vi.stubGlobal("caches", {
    open: async () => ({
      match: (k) => store.get(k),
      put: (k, v) => store.set(k, v),
      delete: (k) => store.delete(k),
    }),
  });
  const reg = { showNotification: vi.fn() };
  expect(await readPushPrivacy()).toBe(false);
  await writePushPrivacy(true);
  await displayPush(reg, payload);
  expect(reg.showNotification).toHaveBeenCalledWith(
    "Zentero",
    expect.objectContaining({ body: "Nové upozornění", data: payload.data }),
  );
  await writePushPrivacy(false);
  await displayPush(reg, payload);
  expect(reg.showNotification).toHaveBeenLastCalledWith(
    payload.title,
    expect.objectContaining({ body: payload.body }),
  );
});
it("fails closed when the device privacy setting cannot be read", async () => {
  vi.stubGlobal("caches", {
    open: vi.fn().mockRejectedValue(new Error("unavailable")),
  });
  const reg = { showNotification: vi.fn() };
  await displayPush(reg, payload);
  expect(reg.showNotification).toHaveBeenCalledWith(
    "Zentero",
    expect.objectContaining({ body: "Nové upozornění" }),
  );
});
