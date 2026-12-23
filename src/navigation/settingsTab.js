import { useEffect } from "react";

// Skok na konkrétní záložku Nastavení odjinud z aplikace (například z Upozornění).
const EVENT = "zentero:settings-tab";
let pending = null;

export function requestSettingsTab(tab) {
  pending = tab;
  window.dispatchEvent(new Event(EVENT));
}

/** Nastavení si vyžádanou záložku převezme po otevření, nebo hned, když už je otevřené. */
export function useRequestedSettingsTab(open) {
  useEffect(() => {
    const take = () => { if (pending) { open(pending); pending = null; } };
    take();
    window.addEventListener(EVENT, take);
    return () => window.removeEventListener(EVENT, take);
  }, [open]);
}
