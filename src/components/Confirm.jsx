import React, { useState, useContext, createContext, useCallback, useRef } from 'react'
import { DesignRoot } from '../design/DesignRoot.jsx'
import { Dialog } from '../design/Controls.jsx'
import Button from './ui/Button.jsx'
import { readFeedbackSettings } from '../feedback/settings.js'
import { confirmText } from '../feedback/toastQueue.js'
import '../feedback/feedback.css'

export const ConfirmCtx = createContext(null);
export const useConfirm = () => useContext(ConfirmCtx);

// Mazání a jiné nevratné kroky mají červené tlačítko; volající, kteří dřív posílali
// vlastní barvu (akcent, modrou), dostanou hlavní tlačítko.
const isDanger = (color) => color == null || /^#?(ef4444|dc2626|b91c1c)$/i.test(String(color).trim()) || /danger|red/i.test(String(color));

// Etapa 9: potvrzení v novém stylu (Dialog v DesignRoot). API confirm(zpráva, {confirmLabel, confirmColor, title, danger}); otázka ve zprávě je nadpis okna.
export function ConfirmProvider({ children }) {
  const [state, setState] = useState(null); // { title, description, confirmLabel, danger, resolve }
  const opener = useRef(null);
  const confirm = useCallback((msg, opts = {}) => new Promise((resolve) => {
    if (typeof document !== "undefined") opener.current = document.activeElement;
    setState((current) => {
      if (current) { resolve(false); return current; } // dialog already open — reject duplicate
      return {
        ...confirmText(msg, opts.title),
        confirmLabel: opts.confirmLabel ?? "Smazat",
        danger: opts.danger ?? isDanger(opts.confirmColor),
        resolve,
      };
    });
  }), []);
  const handle = (ok) => {
    state?.resolve(ok);
    setState(null);
    // Dialog zmizí hned, proto fokus vracíme sami na prvek, který potvrzení otevřel.
    const node = opener.current;
    opener.current = null;
    if (node?.isConnected) requestAnimationFrame(() => node.focus?.({ preventScroll: true }));
  };
  return (
    <ConfirmCtx.Provider value={confirm}>
      {children}
      {state && (
        <DesignRoot settings={readFeedbackSettings()} className="fb-root">
          <Dialog
            open
            title={state.title}
            description={state.description}
            onClose={() => handle(false)}
            footer={
              <>
                <Button variant="secondary" onClick={() => handle(false)}>Zrušit</Button>
                <Button variant={state.danger ? "danger" : "primary"} onClick={() => handle(true)}>{state.confirmLabel}</Button>
              </>
            }
          />
        </DesignRoot>
      )}
    </ConfirmCtx.Provider>
  );
}
