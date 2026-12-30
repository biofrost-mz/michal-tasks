import RecommendationSettings from "../insights/RecommendationSettings.jsx";
// Nastavení › Aplikace: verze a aktualizace, úvodní stránka, měření obrazovky.
import { useId, useState } from "react";
import { CalendarRange, FileText, Folder, Home, ListChecks, ListTodo, RefreshCw, Ruler, Sparkles, Zap } from "lucide-react";
import { DesignRoot } from "../design/DesignRoot.jsx";
import { Dialog } from "../design/Controls.jsx";
import { Button, Panel } from "../components/ui/index.js";
import { useToast } from "../components/Toast.jsx";
import { checkForUpdate } from "../boot/checkForUpdate.js";
import { APP_RELEASE_DATE, APP_VERSION } from "../appMeta.js";
import { formatDate } from "../locale.js";
import { measureViewport } from "../utils/viewportReport.js";
import "./settingsLayout.css";
import "./app-settings.css";

const PAGES = [
  ["dashboard", "Přehled", Home],
  ["tasks", "Moje úkoly", ListTodo],
  ["quick-todos", "Rychlý seznam", ListChecks],
  ["projects", "Projekty", Folder],
  ["timeline", "Plán", CalendarRange],
  ["notes", "Poznámky", FileText],
];
const UPDATE = {
  current: ["Máš nejnovější verzi", "success"],
  ready: ["Nová verze je připravená, nabídne ji lišta dole", "info"],
  unsupported: ["Aktualizuje se sama při načtení stránky", "info"],
  failed: ["Novou verzi se nepodařilo ověřit. Zkontroluj připojení.", "error"],
};

export default function AppSettings({ app, settings, onChange }) {
  const toast = useToast();
  const group = useId();
  const [checking, setChecking] = useState(false);
  const [report, setReport] = useState(null);

  async function update() {
    setChecking(true);
    const state = await checkForUpdate();
    setChecking(false);
    toast(...UPDATE[state]);
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(report);
      toast("Zkopírováno", "success");
    } catch {
      toast("Kopírování se nepovedlo, text označ ručně", "error");
    }
  }

  return (
    <DesignRoot settings={settings} className="as-root">
      <div className="ws-head"><h2>Aplikace</h2></div>
      <div className="as-grid">
        <Panel>
          <div className="as-row">
            <span className="as-mark"><Zap aria-hidden="true" /></span>
            <span className="as-text">
              <strong>Zentero {APP_VERSION}</strong>
              <small>{formatDate(APP_RELEASE_DATE, { day: "numeric", month: "long", year: "numeric" })}</small>
            </span>
          </div>
          <div className="as-actions">
            <Button variant="secondary" onClick={() => window.dispatchEvent(new Event("app:whats-new"))}><Sparkles />Co je nového</Button>
            <Button variant="secondary" loading={checking} onClick={update}><RefreshCw />Aktualizovat</Button>
          </div>
        </Panel>
        <Panel>
          <fieldset>
            <legend>Po spuštění otevřít</legend>
            <div className="as-pages">
              {PAGES.map(([id, label, Icon]) => (
                <label key={id}>
                  <input type="radio" name={group} checked={settings.defaultPage === id} onChange={() => onChange({ defaultPage: id })} />
                  <Icon aria-hidden="true" />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </fieldset>
        </Panel>
        {app?.userId && app.activeWorkspaceId && !app.demo && <RecommendationSettings key={app.userId+":"+app.activeWorkspaceId} app={app} />}
      </div>
      <Button className="as-measure" variant="ghost" size="sm" onClick={() => setReport(measureViewport())}><Ruler />Rozměry obrazovky</Button>
      {report && (
        <Dialog open title="Rozměry obrazovky" onClose={() => setReport(null)}
          footer={<><Button variant="secondary" onClick={() => setReport(null)}>Zavřít</Button><Button onClick={copy}>Kopírovat</Button></>}>
          <pre className="as-report">{report}</pre>
        </Dialog>
      )}
    </DesignRoot>
  );
}
