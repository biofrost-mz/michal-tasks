// Diagnostika zobrazení (Nastavení › Aplikace): změří bezpečné okraje iOS a polohu
// spodní lišty, aby šla lišta v nainstalované aplikaci doladit podle skutečných čísel.
import { useState } from "react";

function measure() {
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
  return data;
}

export default function ViewportDiagnostics() {
  const [data, setData] = useState(null);
  const text = data && Object.entries(data).map(([k, v]) => `${k}: ${v}`).join("\n");
  return (
    <section className="ws-card">
      <div className="ws-card-head">
        <div className="ws-card-title-wrap">
          <div>
            <div className="ws-section-label">Diagnostika</div>
            <div className="ws-card-title">Rozměry obrazovky a lišty</div>
            <div className="ws-card-desc">Pro doladění spodní lišty v aplikaci na ploše.</div>
          </div>
        </div>
        <div className="ws-card-action">
          <button className="btn" onClick={() => setData(measure())}>Změřit</button>
        </div>
      </div>
      {data && (
        <div className="ws-card-body">
          <pre style={{ margin: 0, whiteSpace: "pre-wrap", fontSize: 12, lineHeight: 1.5, userSelect: "text" }}>{text}</pre>
          <button className="btn" style={{ marginTop: 10 }} onClick={() => navigator.clipboard?.writeText(text)}>Kopírovat</button>
        </div>
      )}
    </section>
  );
}
