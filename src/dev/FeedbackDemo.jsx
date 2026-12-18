// Jen pro vývoj (?feedback-demo=1): oznámení a potvrzení pro prohlížečovou kontrolu.
import React, { useState } from "react";
import { ToastProvider, useToast } from "../components/Toast.jsx";
import { ConfirmProvider, useConfirm } from "../components/Confirm.jsx";

function Panel() {
  const toast = useToast();
  const confirm = useConfirm();
  const [result, setResult] = useState("—");
  return (
    <div style={{ padding: 24, display: "grid", gap: 8, maxWidth: 320 }}>
      <button onClick={() => toast("Úkol uložen", "success")}>toast-success</button>
      <button onClick={() => toast("Nepodařilo se uložit změny", "error")}>toast-error</button>
      <button onClick={() => toast("Kopírováno do schránky")}>toast-info</button>
      <button onClick={async () => setResult(String(await confirm("Smazat projekt Web Forma? Úkoly přejdou do koše.")))}>confirm-delete</button>
      <button onClick={async () => setResult(String(await confirm("Obnovit předchozí verzi poznámky?", { confirmLabel: "Obnovit", confirmColor: "var(--accent)" })))}>confirm-primary</button>
      <output data-result>{result}</output>
    </div>
  );
}

export default function FeedbackDemo() {
  return <ToastProvider><ConfirmProvider><Panel /></ConfirmProvider></ToastProvider>;
}
