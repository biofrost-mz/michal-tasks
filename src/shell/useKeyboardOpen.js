import { useEffect, useState } from "react";

const MIN_KEYBOARD = 150; // menší změnu dělá lišta prohlížeče
const EDITABLE = "input:not([type=checkbox]):not([type=radio]):not([type=button]), textarea, select, [contenteditable='true']";

/** Je otevřená klávesnice telefonu? Pole má fokus a viditelná výška výrazně klesla. */
export function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return undefined;
    let width = 0;
    let full = 0;
    const update = () => {
      if (window.innerWidth !== width) { width = window.innerWidth; full = 0; } // otočení telefonu
      const height = vv.height * (vv.scale || 1); // přiblížení stránky není klávesnice
      full = Math.max(full, window.innerHeight, height);
      setOpen(Boolean(document.activeElement?.matches?.(EDITABLE)) && full - height > MIN_KEYBOARD);
    };
    update();
    vv.addEventListener("resize", update);
    document.addEventListener("focusin", update);
    document.addEventListener("focusout", update);
    return () => {
      vv.removeEventListener("resize", update);
      document.removeEventListener("focusin", update);
      document.removeEventListener("focusout", update);
    };
  }, []);
  return open;
}
