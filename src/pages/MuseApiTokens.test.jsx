// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DesignRoot } from "../design/DesignRoot.jsx";
import { ToastProvider } from "../components/Toast.jsx";
import { getDefaultSelectedWorkspaceIds, MuseApiTokens } from "./MuseApiTokens.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const rpcMock = vi.fn();

vi.mock("../supabase.js", () => ({
  supabase: {
    from: (table) => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            is: () => ({
              order: async () => (table === "user_api_tokens" ? { data: [], error: null } : { data: [], error: null }),
            }),
          }),
        }),
        in: async () => ({ data: [], error: null }),
      }),
    }),
    rpc: (...args) => rpcMock(...args),
  },
}));

const WORKSPACES = [
  { id: "ws-1", name: "Avenier", role: "owner" },
  { id: "ws-2", name: "Osobní", role: "admin" },
  { id: "ws-3", name: "Společný tým", role: "member" },
  { id: "ws-4", name: "Jen náhled", role: "viewer" },
];

describe("MuseApiTokens", () => {
  let host;
  let root;

  beforeEach(() => {
    rpcMock.mockReset();
    rpcMock.mockResolvedValue({
      data: {
        id: "tok-1",
        name: "Muse",
        token: "znt_test_secret_once",
        scopes: ["workspace:read", "workspace:write", "notes:read"],
        workspace_ids: ["ws-1", "ws-2"],
        expires_at: null,
        created_at: "2027-01-01T19:00:00Z",
      },
      error: null,
    });
    host = document.body.appendChild(document.createElement("div"));
    root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
  });

  it("preselects all owner/admin/member workspaces and excludes viewer", () => {
    expect(getDefaultSelectedWorkspaceIds(WORKSPACES, "ws-3")).toEqual(["ws-1", "ws-2", "ws-3"]);
  });

  it("renders accessible checkboxes, lets user toggle rows, and sends create_api_token with multiple workspaces and scopes", async () => {
    const app = {
      activeWorkspaceId: "ws-3",
      userId: "user-1",
      demo: false,
      workspaces: WORKSPACES,
    };

    await act(async () => {
      root.render(
        <DesignRoot>
          <ToastProvider>
            <MuseApiTokens app={app} webhookEndpoint="https://example.supabase.co/functions/v1/inbox-webhook" />
          </ToastProvider>
        </DesignRoot>,
      );
    });

    const openBtn = [...host.querySelectorAll("button")].find((b) => b.textContent.includes("Nový API token"));
    expect(openBtn).toBeTruthy();
    await act(async () => {
      openBtn.click();
    });

    const dialog = document.body.querySelector(".zt-dialog");
    expect(dialog).toBeTruthy();

    const checkboxes = [...dialog.querySelectorAll('input[type="checkbox"]')];
    expect(checkboxes).toHaveLength(7); // 4 workspaces + 3 scopes

    // Default checked: ws-1, ws-2, ws-3 (not ws-4 viewer) + workspace:read, workspace:write (not notes:read)
    expect(checkboxes.map((c) => c.checked)).toEqual([true, true, true, false, true, true, false]);

    // Click row label to uncheck Společný tým (ws-3) and check notes:read
    const labels = [...dialog.querySelectorAll("label.sp-check-row")];
    await act(async () => {
      labels[2].click(); // uncheck ws-3
      labels[6].click(); // check notes:read
    });
    expect(checkboxes.map((c) => c.checked)).toEqual([true, true, false, false, true, true, true]);
    expect(labels[2].getAttribute("data-checked")).toBe("false");
    expect(labels[6].getAttribute("data-checked")).toBe("true");

    // Submit form
    const submitBtn = [...dialog.querySelectorAll("button")].find((b) => b.textContent.trim() === "Vytvořit token");
    await act(async () => {
      submitBtn.click();
    });

    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(rpcMock).toHaveBeenCalledWith("create_api_token", {
      p_name: "Muse API",
      p_workspace_ids: ["ws-1", "ws-2"],
      p_scopes: ["workspace:read", "workspace:write", "notes:read"],
      p_expires_at: null,
    });
  });
});
