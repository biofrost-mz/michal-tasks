// Okno „Co je nového“ (verze 2.2.0): po aktualizaci na novou verzi se jednou ukáže
// přehled novinek ze src/releaseNotes.js. Znovu ho otevře událost "app:whats-new"
// (tlačítko v Nastavení › Aplikace).
import { useContext, useEffect, useState } from "react";
import * as Modal from "@radix-ui/react-dialog";
import { ChevronDown, LayoutGrid, PenLine, Sparkles, X } from "lucide-react";
import { DesignRoot, PortalHost } from "../design/DesignRoot.jsx";
import { useApp } from "../context/AppContext.jsx";
import { APP_VERSION } from "../appMeta.js";
import { RELEASES } from "../releaseNotes.js";
import { formatDate } from "../locale.js";
import "./whatsnew.css";

export const SEEN_VERSION_KEY = "zentero:seen-version";

const HIGHLIGHT_ICONS = [
  { Icon: Sparkles, tone: "emerald" },
  { Icon: PenLine, tone: "blue" },
  { Icon: LayoutGrid, tone: "amber" },
];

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

function versionWatermark(version = "") {
  const parts = String(version).split(".");
  return parts.length >= 2 ? `${parts[0]}.${parts[1]}` : version;
}

function WhatsNewModal({ open, onClose }) {
  const host = useContext(PortalHost);
  const [current, ...older] = RELEASES;
  const dateLabel = formatDate(current.date, { day: "numeric", month: "long", year: "numeric" });

  return (
    <Modal.Root open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      {host && (
        <Modal.Portal container={host}>
          <Modal.Overlay className="wn-overlay" />
          <Modal.Content className="wn-dialog" aria-describedby="wn-subtitle">
            <header className="wn-head">
              <span className="wn-watermark" aria-hidden="true">{versionWatermark(current.version)}</span>
              <div className="wn-head-top">
                <span className="wn-date">{dateLabel}</span>
                <div className="wn-head-right">
                  <span className="wn-version-pill">
                    <span className="wn-live-dot" aria-hidden="true" />
                    v{current.version} · Nová verze
                  </span>
                  <Modal.Close asChild>
                    <button type="button" className="wn-close" aria-label="Zavřít">
                      <X size={18} strokeWidth={2} />
                    </button>
                  </Modal.Close>
                </div>
              </div>
              <div className="wn-head-copy">
                <Modal.Title className="wn-title">{current.title}</Modal.Title>
                <Modal.Description id="wn-subtitle" className="wn-subtitle">
                  Co je nového v této aktualizaci Zentera
                </Modal.Description>
              </div>
            </header>

            <div className="wn-body">
              <ul className="wn-highlights">
                {current.items.map((item, idx) => {
                  const { Icon, tone } = HIGHLIGHT_ICONS[idx % HIGHLIGHT_ICONS.length];
                  return (
                    <li key={item} className="wn-card">
                      <span className={`wn-card-icon tone-${tone}`} aria-hidden="true">
                        <Icon size={17} strokeWidth={1.9} />
                      </span>
                      <span className="wn-card-text">{item}</span>
                    </li>
                  );
                })}
              </ul>

              {older.length > 0 && (
                <details className="wn-older">
                  <summary>
                    <span className="wn-sum-left">
                      <span>Starší verze</span>
                      <span className="wn-sum-count">{older.length}</span>
                    </span>
                    <ChevronDown size={16} className="wn-chev" aria-hidden="true" />
                  </summary>
                  <div className="wn-timeline">
                    {older.map((r) => (
                      <section key={r.version} className="wn-old-rel">
                        <div className="wn-old-head">
                          <span className="wn-old-ver">{r.version}</span>
                          <h4>{r.title}</h4>
                        </div>
                        <ul className="wn-old-list">
                          {r.items.map((item) => <li key={item}>{item}</li>)}
                        </ul>
                      </section>
                    ))}
                  </div>
                </details>
              )}
            </div>

            <footer className="wn-foot">
              <span className="wn-esc-hint"><kbd>Esc</kbd> zavře okno</span>
              <button type="button" className="wn-btn-primary" onClick={onClose}>Rozumím</button>
            </footer>
          </Modal.Content>
        </Modal.Portal>
      )}
    </Modal.Root>
  );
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
  return (
    <DesignRoot settings={uiSettings} className="wn-root">
      <WhatsNewModal open={open} onClose={close} />
    </DesignRoot>
  );
}
