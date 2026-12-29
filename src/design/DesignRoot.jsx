import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { themeAttributes } from "./theme.js";
import "./fonts.css";
import { accentVars } from "./themeOptions.js";
import "./surfaces.css";
import "./tokens.css";
import "./controls.css";
import "./windows.css";

export const PortalHost = createContext(null);
// Okna patří nad celou aplikaci, ne do posuvné stránky: v Safari by je stránka ořízla.
// Hostitel v <body> nese stejné třídy a proměnné jako stránka a existuje, jen když je potřeba.
const WindowLayer = createContext({ node: null, claim: () => {} });
// Stránky uvnitř otevřeného okna (viz Dialog v Controls.jsx); nový DesignRoot začíná znovu.
export const WindowPages = createContext(null);
export function useWindowHost(needed) {
  const { node, claim } = useContext(WindowLayer);
  useLayoutEffect(() => (needed ? claim() : undefined), [needed, claim]);
  return node;
}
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
  const vars = accentVars(
    settings?.accent,
    settings?.customHex,
    attrs["data-mode"] === "dark",
  );
  const [windowHost, setWindowHost] = useState(null);
  const [claims, setClaims] = useState(0);
  const claim = useCallback(() => {
    setClaims((n) => n + 1);
    return () => setClaims((n) => n - 1);
  }, []);
  const layer = useMemo(() => ({ node: windowHost, claim }), [windowHost, claim]);
  const look = {
    ...attrs,
    "data-ui-material": settings?.material,
    "data-ui-pattern": settings?.pattern,
    "data-ui-background": settings?.background,
    className,
  };
  const style = {
    ...vars,
    "--zt-action": vars["--accent"],
    "--zt-on-action": vars["--on-accent"],
    "--ui-intensity": (settings?.intensity ?? 50) / 100,
    "--ui-size": (settings?.size ?? 100) / 100,
  };
  return (
    <div {...look} style={style} ref={setHost}>
      <PortalHost.Provider value={host}>
        <WindowLayer.Provider value={layer}>
          <WindowPages.Provider value={null}>{children}</WindowPages.Provider>
        </WindowLayer.Provider>
      </PortalHost.Provider>
      {claims > 0 &&
        createPortal(
          <div {...look} style={{ ...style, display: "contents" }} data-zt-windows="" ref={setWindowHost} />,
          document.body,
        )}
    </div>
  );
}

export function DesignBoundary({ enabled, fallback, ...props }) {
  return enabled ? <DesignRoot {...props} /> : fallback;
}
