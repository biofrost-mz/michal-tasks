// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useForegroundRefresh } from "./useForegroundRefresh.js";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

describe("useForegroundRefresh", () => {
  let root, refresh, visible;
  const Harness = ({ enabled = true }) => { useForegroundRefresh(enabled, refresh); return null; };
  beforeEach(async () => {
    vi.useFakeTimers();
    visible = "visible";
    vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visible);
    refresh = vi.fn();
    root = createRoot(document.createElement("div"));
    await act(async () => { root.render(<Harness />); });
    vi.advanceTimersByTime(11_000);
  });
  afterEach(async () => { await act(async () => { root.unmount(); }); vi.useRealTimers(); vi.restoreAllMocks(); });

  it("obnoví data po návratu z pozadí i po kliknutí do okna, ale ne opakovaně", () => {
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("focus"));
    expect(refresh).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(11_000);
    window.dispatchEvent(new Event("focus"));
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("při odchodu do pozadí nic nestahuje", () => {
    visible = "hidden";
    document.dispatchEvent(new Event("visibilitychange"));
    expect(refresh).not.toHaveBeenCalled();
  });

  it("po připojení k síti obnoví hned", () => {
    window.dispatchEvent(new Event("focus"));
    window.dispatchEvent(new Event("online"));
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("vypnutá nedělá nic", async () => {
    await act(async () => { root.render(<Harness enabled={false} />); });
    window.dispatchEvent(new Event("online"));
    expect(refresh).not.toHaveBeenCalled();
  });
});
