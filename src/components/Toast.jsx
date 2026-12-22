import React, { useCallback, useContext, createContext, useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { DesignRoot } from '../design/DesignRoot.jsx'
import { Notice } from '../design/Feedback.jsx'
import { readFeedbackSettings } from '../feedback/settings.js'
import { addToast, toastDuration, toToast } from '../feedback/toastQueue.js'
import '../feedback/feedback.css'

let lastId = 0;

export const noToast = () => {};
export const ToastCtx = createContext(noToast);
export const useToast = () => useContext(ToastCtx);

// Jedna hláška: sama zmizí, na dotyk, najetí nebo fokus počká. Akce („Vrátit“) běží jen jednou.
function ToastItem({ toast, remove }) {
  const { id, type, title, description, action } = toast;
  const [hold, setHold] = useState(false);
  const [state, setState] = useState("idle"); // idle | running | failed
  const failed = state === "failed";
  useEffect(() => {
    if (hold || state === "running") return;
    const timer = setTimeout(() => remove(id), toastDuration(failed ? { type: "error" } : { type, action }));
    return () => clearTimeout(timer);
  }, [hold, state, failed, id, type, action, remove]);
  async function apply() {
    setState("running");
    try {
      const result = await action.run();
      if (result?.ok === false) throw new Error("undo");
      remove(id);
    } catch {
      setState("failed");
    }
  }
  const tone = failed ? "error" : type;
  const release = (event) => { if (!event.currentTarget.contains(event.relatedTarget)) setHold(false); };
  return (
    <div
      className={`fb-toast toast-item ${tone}`}
      onPointerEnter={(event) => { if (event.pointerType === "mouse") setHold(true); }}
      onPointerLeave={() => setHold(false)}
      onFocus={() => setHold(true)}
      onBlur={release}
    >
      <Notice
        type={tone}
        title={failed ? "Vrácení se nepodařilo" : title}
        action={
          <div className="fb-toast-actions">
            {action && !failed && <button type="button" className="fb-toast-run" disabled={state === "running"} onClick={apply}>{action.label}</button>}
            <button type="button" className="fb-toast-close" aria-label="Skrýt hlášku" onClick={() => remove(id)}><X aria-hidden="true" /></button>
          </div>
        }
      >
        {failed ? "Zkontroluj, jak položka vypadá teď." : description}
      </Notice>
    </div>
  );
}

// API: toast("Text", typ) nebo toast({ title, description, action: { label, run } }, typ).
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const buzz = useRef(0);
  const remove = useCallback((id) => setToasts((list) => list.filter((t) => t.id !== id)), []);
  const add = useCallback((message, type = "info") => {
    const item = { ...toToast(message, type), id: ++lastId };
    setToasts((list) => addToast(list, item));
    if (item.type === "error" && Date.now() - buzz.current > 1000) {
      buzz.current = Date.now();
      navigator.vibrate?.([50, 30, 50]);
    }
  }, []);
  return (
    <ToastCtx.Provider value={add}>
      {children}
      {toasts.length > 0 && (
        <DesignRoot settings={readFeedbackSettings()} className="fb-root">
          <div className="fb-toasts">
            {toasts.map((toast) => <ToastItem key={toast.id} toast={toast} remove={remove} />)}
          </div>
        </DesignRoot>
      )}
    </ToastCtx.Provider>
  );
}
