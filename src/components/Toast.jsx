import React, { useState, useContext, createContext, useCallback } from 'react'
import { DesignRoot } from '../design/DesignRoot.jsx'
import { Notice } from '../design/Feedback.jsx'
import { readFeedbackSettings } from '../feedback/settings.js'
import '../feedback/feedback.css'

const TONES = { success: 'success', error: 'error', warning: 'warning', info: 'info' }

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);

// Etapa 9: oznámení v novém stylu (Notice v DesignRoot). Třída toast-item zůstává
// kvůli prohlížečovým kontrolám, API useToast()(zpráva, typ) se nemění.
function ToastList({ toasts }) {
  if (!toasts.length) return null;
  return (
    <DesignRoot settings={readFeedbackSettings()} className="fb-root">
      <div className="fb-toasts">
        {toasts.map((toast) => (
          <div key={toast.id} className={`fb-toast toast-item ${toast.type || "info"}`}>
            <Notice type={TONES[toast.type] || "info"} title={toast.msg} />
          </div>
        ))}
      </div>
    </DesignRoot>
  );
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const add = useCallback((msg, type = "info") => {
    const id = uid();
    setToasts((p) => [...p, { id, msg, type }]);
    const duration = type === "error" ? 5500 : 2800;
    setTimeout(() => setToasts((p) => p.filter((t) => t.id !== id)), duration);
    if (type === "error") navigator.vibrate?.([50, 30, 50]);
  }, []);
  return (
    <ToastCtx.Provider value={add}>
      {children}
      <ToastList toasts={toasts} />
    </ToastCtx.Provider>
  );
}
