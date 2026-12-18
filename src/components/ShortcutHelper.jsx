import React from "react";
import { DesignRoot } from "../design/DesignRoot.jsx";
import { Dialog } from "../design/Controls.jsx";
import { useApp } from "../context/AppContext.jsx";
import "../feedback/feedback.css";
import { navPilot } from "../shell/navPilot.js";

const SHORTCUT_GROUPS = [
  {
    title: "Navigace",
    shortcuts: [
      { label: "Hledání a příkazy", keys: ["⌘", "K"] },
      ...(navPilot ? [{ label: "Vyhledávání", keys: ["/"] }] : []),
      { label: "Přehled", keys: ["G", "H"] },
      { label: "Úkoly", keys: ["G", "T"] },
      { label: "Rychlý seznam", keys: ["G", "Q"] },
      { label: "Projekty", keys: ["G", "J"] },
      { label: "Poznámky", keys: ["G", "N"] },
      { label: "Plán", keys: ["G", "P"] },
      ...(navPilot ? [
        { label: "Štítky", keys: ["G", "S"] },
        { label: "Upozornění", keys: ["G", "I"] },
        { label: "Tým", keys: ["G", "M"] },
      ] : []),
    ],
  },
  {
    title: "Akce",
    shortcuts: [
      { label: "Nový úkol (zaměření vstupu)", keys: ["N"] },
      { label: "Přejít na Úkoly (dnešek)", keys: ["T"] },
      { label: "Nápověda zkratek", keys: ["?"] },
    ],
  },
  {
    title: "V seznamu úkolů",
    shortcuts: [
      { label: "Další / Předchozí úkol", keys: ["J", "/", "K"] },
      { label: "Otevřít detail", keys: ["Enter"] },
      { label: "Označit jako hotovo", keys: ["D"] },
      { label: "Zařadit do Top", keys: ["S"] },
      { label: "Priorita Nízká / Střední / Vysoká", keys: ["1", "/", "2", "/", "3"] },
      { label: "Termín Dnes / Zítra / +7 dní", keys: ["T", "/", "M", "/", "W"] },
      { label: "Vybrat úkol pro hromadné akce", keys: ["X"] },
    ],
  },
];

// Etapa 9: přehled zkratek v novém stylu (Dialog v DesignRoot). Escape a křížek zavřou.
export default function ShortcutHelper({ onClose }) {
  const { uiSettings } = useApp();
  return (
    <DesignRoot settings={uiSettings} className="sh-root">
      <Dialog open onClose={onClose} title="Klávesové zkratky">
        <div className="shortcut-helper sh-body">
          {SHORTCUT_GROUPS.map((group) => (
            <section key={group.title} className="sh-group" aria-label={group.title}>
              <h3>{group.title}</h3>
              <dl>
                {group.shortcuts.map((s) => (
                  <div key={s.label} className="sh-row">
                    <dt>{s.label}</dt>
                    <dd>
                      {s.keys.map((k, i) =>
                        // „/“ mezi dvěma klávesami znamená „nebo“, samotné „/“ je klávesa hledání.
                        k === "/" && i > 0 && i < s.keys.length - 1
                          ? <span key={i} className="sh-sep">nebo</span>
                          : <kbd key={i}>{k}</kbd>,
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </Dialog>
    </DesignRoot>
  );
}
