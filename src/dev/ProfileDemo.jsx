import { useState } from "react";
import ProfileSettings from "../pages/ProfileSettings.jsx";
import { useUiPreferences } from "../context/useUiPreferences.js";

const key = "zentero.dev.profile.name";
export default function ProfileDemo() {
  const { uiSettings } = useUiPreferences("demo", {
    key: "zentero.dev.appearance",
    pilot: true,
  });
  const [name, set] = useState(() => {
    try {
      return localStorage.getItem(key) || "Michal Zich";
    } catch {
      return "Michal Zich";
    }
  });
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
            alignItems: "center",
            fontSize: 13,
            color: "var(--text-2)",
            marginBottom: 16,
          }}
        >
          <a style={{ color: "var(--text)" }} href="/?appearance-demo=1">
            ← Vzhled
          </a>
          Testovací profil
        </div>
        <ProfileSettings
          demo
          userId="demo"
          workspaceId="preview"
          workspace="Studio Forma"
          email="michal@studioforma.example"
          role="vlastník"
          name={name}
          settings={uiSettings}
          saveName={async (value) => {
            localStorage.setItem(key, value);
            set(value);
          }}
        />
      </div>
    </main>
  );
}
