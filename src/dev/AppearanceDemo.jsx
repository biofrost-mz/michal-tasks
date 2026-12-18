import { useUiPreferences } from "../context/useUiPreferences.js";
import AppearanceSettings from "../pages/AppearanceSettings.jsx";

export default function AppearanceDemo() {
  const preferences = useUiPreferences("demo", {
    key: "zentero.dev.appearance",
    pilot: true,
  });
  return (
    <main
      style={{ height: "100dvh", overflow: "auto", background: "var(--bg)" }}
    >
      <div
        style={{
          maxWidth: 1000,
          margin: "0 auto",
          padding: "16px clamp(12px, 3vw, 28px) 40px",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            fontSize: 13,
            marginBottom: 16,
            color: "var(--text-2)",
          }}
        >
          <a style={{ color: "var(--text)" }} href="/#workspace-settings">
            ← Nastavení
          </a>
          <span>Testovací profil</span>
        </div>
        <AppearanceSettings preferences={preferences} />
      </div>
    </main>
  );
}
