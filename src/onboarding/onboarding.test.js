import { describe, expect, it, vi } from "vitest";
import { gettingStartedItems, isSeedRow, localOnboardedAt, shouldShowGettingStarted, shouldShowWizard } from "./onboarding.js";
import { sid } from "../services/workspaceService.js";

// workspaceService načítá klienta Supabase; test nesmí záviset na .env.
vi.mock("../supabase.js", () => ({ supabase: {} }));

const WS = "ba038d10-0000-4000-8000-000000000001";

describe("první spuštění", () => {
  it("průvodce jen když jistě nezačal", () => {
    expect(shouldShowWizard({ ready: true, onboarding: { known: true, at: null } })).toBe(true);
    expect(shouldShowWizard({ ready: true, onboarding: { known: false, at: null } })).toBe(false);
    expect(shouldShowWizard({ ready: true, onboarding: { known: true, at: "2026-12-01T00:00:00Z" } })).toBe(false);
    expect(shouldShowWizard({ ready: false, onboarding: { known: true, at: null } })).toBe(false);
  });

  it("ukázková data se nepočítají jako splněný krok", () => {
    const seedTask = { id: sid(WS, "seed-task-test"), status: "todo" };
    const seedProject = { id: sid(WS, "seed-proj-test"), status: "active" };
    expect(isSeedRow(seedTask.id, WS)).toBe(true);
    let items = gettingStartedItems({ tasks: [seedTask], projects: [seedProject], workspaceId: WS });
    expect(items.filter((i) => i.done)).toHaveLength(0);
    items = gettingStartedItems({ tasks: [seedTask, { id: "t1", status: "todo" }], projects: [seedProject], notes: [{ id: "n" }], aiTried: true, workspaceId: WS });
    expect(items.map((i) => i.done)).toEqual([true, false, true, true]);
  });

  it("karta jen 14 dní po dokončení a dokud není zavřená", () => {
    const now = Date.parse("2026-12-18T12:00:00Z");
    expect(shouldShowGettingStarted({ onboardedAt: "2026-12-10T12:00:00Z", now })).toBe(true);
    expect(shouldShowGettingStarted({ onboardedAt: "2026-11-01T12:00:00Z", now })).toBe(false);
    expect(shouldShowGettingStarted({ onboardedAt: "2026-12-10T12:00:00Z", dismissed: true, now })).toBe(false);
    expect(shouldShowGettingStarted({ onboardedAt: localOnboardedAt("1"), now })).toBe(false);
  });
});
