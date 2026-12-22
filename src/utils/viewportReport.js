// Změří bezpečné okraje iOS a polohu spodní lišty, aby šla lišta v nainstalované
// aplikaci doladit podle skutečných čísel (Nastavení › Aplikace).
export function measureViewport() {
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)";
  document.body.appendChild(probe);
  const cs = getComputedStyle(probe);
  const dock = document.querySelector(".zs-dock-surface")?.getBoundingClientRect();
  const vv = window.visualViewport;
  const data = {
    standalone: window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true,
    screen: `${screen.width}×${screen.height}`,
    inner: `${window.innerWidth}×${window.innerHeight}`,
    visual: vv ? `${Math.round(vv.width)}×${Math.round(vv.height)}` : "–",
    client: `${document.documentElement.clientWidth}×${document.documentElement.clientHeight}`,
    safeTop: cs.paddingTop, safeBottom: cs.paddingBottom,
    dock: dock ? `top ${Math.round(dock.top)} · výška ${Math.round(dock.height)} · spodek ${Math.round(dock.bottom)}` : "není vidět",
    statusBar: document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')?.content || "–",
    ua: navigator.userAgent.replace(/^Mozilla\/5\.0 /, ""),
  };
  probe.remove();
  return Object.entries(data).map(([key, value]) => `${key}: ${value}`).join("\n");
}
