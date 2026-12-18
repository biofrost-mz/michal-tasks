import { useState } from "react";
import DeliverySettings from "../pages/DeliverySettings.jsx";
import { useUiPreferences } from "../context/useUiPreferences.js";
import { DEFAULT_NOTIFICATION_PREFS } from "../services/notificationPreferencesService.js";
const key = "zentero.dev.delivery";
const demo = {
  async load() {
    return {
      ...DEFAULT_NOTIFICATION_PREFS,
      ...JSON.parse(localStorage.getItem(key)),
    };
  },
  async save(_, patch) {
    localStorage.setItem(
      key,
      JSON.stringify({ ...(await demo.load()), ...patch }),
    );
  },
  async privacy() {
    return localStorage.getItem(key + ".privacy") === "true";
  },
  async hide(value) {
    localStorage.setItem(key + ".privacy", String(value));
  },
};
export default function DeliveryDemo() {
  const { uiSettings } = useUiPreferences("demo", {
    key: "zentero.dev.appearance",
    pilot: true,
  });
  const [phase, set] = useState("on");
  const push = {
    phase,
    subscribed: phase === "on",
    simulate: set,
    subscribe: () => set("on"),
    unsubscribe: () => set("off"),
  };
  return (
    <main
      style={{ height: "100dvh", overflow: "auto", background: "var(--bg)" }}
    >
      <div
        style={{
          maxWidth: 1080,
          margin: "auto",
          padding: "16px clamp(12px,3vw,26px) 40px",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            fontSize: 13,
            marginBottom: 16,
            color: "var(--text-2)",
          }}
        >
          <a style={{ color: "var(--text)" }} href="/?workspace-demo=1">
            ← Pracovní prostor
          </a>
          <span>Testovací režim</span>
        </div>
        <DeliverySettings
          settings={uiSettings}
          service={demo}
          userId="demo"
          workspace="Studio Forma"
          push={push}
        />
      </div>
    </main>
  );
}
