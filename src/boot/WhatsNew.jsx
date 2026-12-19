// Okno „Co je nového“ (verze 2.2.0): po aktualizaci na novou verzi se jednou ukáže
// přehled novinek ze src/releaseNotes.js. Znovu ho otevře událost "app:whats-new"
// (tlačítko v Nastavení › Aplikace).
import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { DesignRoot } from "../design/DesignRoot.jsx";
import { Dialog } from "../design/Controls.jsx";
import Button from "../components/ui/Button.jsx";
import { useApp } from "../context/AppContext.jsx";
import { APP_VERSION } from "../appMeta.js";
import { RELEASES } from "../releaseNotes.js";
import { formatDate } from "../locale.js";
import "./whatsnew.css";

export const SEEN_VERSION_KEY = "zentero:seen-version";

function readSeen() {
  try { return localStorage.getItem(SEEN_VERSION_KEY); } catch { return null; }
}

// Testovací prostředí (chybějící adresa Supabase nebo doména .invalid, která nikdy
// nemůže být produkce) okno samo neotvírá, aby nezakrývalo prohlížečové kontroly.
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || "";
const isTestBackend = !supabaseUrl || /\.invalid(\/|$)/.test(supabaseUrl);

export function shouldShowWhatsNew(seen, version = APP_VERSION, releases = RELEASES) {
  return seen !== version && releases.some((r) => r.version === version);
}

export default function WhatsNew() {
  const { uiSettings, userId } = useApp();
  const [manual, setManual] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    const show = () => setManual(true);
    window.addEventListener("app:whats-new", show);
    return () => window.removeEventListener("app:whats-new", show);
  }, []);

  const open = manual || (!!userId && !isTestBackend && !dismissed && shouldShowWhatsNew(readSeen()));
  if (!open) return null;
  const close = () => {
    try { localStorage.setItem(SEEN_VERSION_KEY, APP_VERSION); } catch { /* soukromý režim */ }
    setDismissed(true);
    setManual(false);
  };
  const [current, ...older] = RELEASES;
  return (
    <DesignRoot settings={uiSettings} className="wn-root">
      <Dialog open title={`Co je nového ve verzi ${current.version}`} description={current.title} onClose={close}
        footer={<Button onClick={close}>Rozumím</Button>}>
        <div className="wn-body">
          <p className="wn-date"><Sparkles size={15} aria-hidden="true" /> {formatDate(current.date, { day: "numeric", month: "long", year: "numeric" })}</p>
          <ul className="wn-list">{current.items.map((item) => <li key={item}>{item}</li>)}</ul>
          {older.length > 0 && (
            <details className="wn-older">
              <summary>Starší verze</summary>
              {older.map((r) => (
                <section key={r.version}>
                  <h4>{r.version} · {r.title}</h4>
                  <ul className="wn-list">{r.items.map((item) => <li key={item}>{item}</li>)}</ul>
                </section>
              ))}
            </details>
          )}
        </div>
      </Dialog>
    </DesignRoot>
  );
}
