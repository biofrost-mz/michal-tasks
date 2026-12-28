import { lazy, Suspense, useState } from "react";
import { Sparkles } from "lucide-react";
import { useApp } from "../context/AppContext.jsx";
import { useSpaceSettings } from "../context/workspacePreferences.js";
const Assistant = lazy(() => import("../insights/AssistantDialog.jsx"));
export default function AssistantButton({ children }) {
  const app = useApp();
  const { value, unreadable } = useSpaceSettings(
    app.userId,
    app.activeWorkspaceId,
  );
  if (
    !app.loaded ||
    !app.canEditContent ||
    !app.userId ||
    !app.activeWorkspaceId ||
    app.demo ||
    unreadable ||
    !value.features.ai
  )
    return children(null);
  return (
    <Launcher
      key={JSON.stringify([
        app.userId,
        app.activeWorkspaceId,
        value.ai.excluded,
      ])}
      app={app}
      renderHeader={children}
      settings={value}
    />
  );
}
function Launcher({ app, settings, renderHeader }) {
  const [open, set] = useState(false);
  const [turns, save] = useState([]);
  return (
    <>
      {renderHeader(
        <button
          className="zs-round"
          type="button"
          aria-label="Zentero Asistent"
          title="Zentero Asistent"
          style={{ color: "var(--accent)" }}
          onClick={() => set(true)}
        >
          <Sparkles size={19} />
        </button>,
      )}
      {open && (
        <Suspense fallback={null}>
          <Assistant
            app={app}
            settings={settings}
            turns={turns}
            save={save}
            close={() => set(false)}
          />
        </Suspense>
      )}
    </>
  );
}
