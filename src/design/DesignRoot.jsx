import { createContext, useState, useSyncExternalStore } from "react";
import { themeAttributes } from "./theme.js";
import "./fonts.css";
import { actionColor } from "./themeOptions.js";
import "./surfaces.css";
import "./tokens.css";
import "./controls.css";

export const PortalHost = createContext(null);
const query = "(prefers-color-scheme: dark)";
function subscribe(listener) {
  const media = window.matchMedia?.(query);
  media?.addEventListener("change", listener);
  return () => media?.removeEventListener("change", listener);
}
const isDark = () => window.matchMedia?.(query).matches ?? false;

// Scope both content and floating controls. No writes to html, body or user preferences.
export function DesignRoot({ settings, children, className }) {
  const dark = useSyncExternalStore(subscribe, isDark, () => false);
  const [host, setHost] = useState(null);
  const attrs = themeAttributes(settings, dark);
  const accent = actionColor(
    settings?.accent,
    settings?.customHex,
    attrs["data-mode"] === "dark",
  );
  return (
    <div
      {...attrs}
      data-ui-material={settings?.material}
      data-ui-pattern={settings?.pattern}
      data-ui-background={settings?.background}
      style={{
        "--zt-action": accent,
        "--ui-intensity": (settings?.intensity ?? 50) / 100,
        "--ui-size": (settings?.size ?? 100) / 100,
      }}
      className={className}
      ref={setHost}
    >
      <PortalHost.Provider value={host}>{children}</PortalHost.Provider>
    </div>
  );
}

export function DesignBoundary({ enabled, fallback, ...props }) {
  return enabled ? <DesignRoot {...props} /> : fallback;
}
