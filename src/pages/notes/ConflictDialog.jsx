import React, { useState } from "react";
import { Dialog } from "../../design/Controls.jsx";
import { Button } from "../../components/ui/index.js";
import { plainNote } from "./model.js";

function Version({ label, title, content }) {
  return (
    <section className="nl-conflict-version" aria-label={label}>
      <b>{label}</b>
      <strong>{title || "Bez názvu"}</strong>
      <p>{plainNote(content) || "Bez textu"}</p>
    </section>
  );
}

/** Poznámka se změnila na dvou zařízeních. Bez rozhodnutí se nic nepřepíše. */
export default function ConflictDialog({ mine, theirs, onResolve, onClose }) {
  const [busy, setBusy] = useState("");
  const choose = async (choice) => {
    setBusy(choice);
    await onResolve(choice);
  };
  return (
    <Dialog
      open
      title="Poznámka se změnila i jinde"
      description="Upravilo ji jiné zařízení ve stejnou dobu. Nic se nepřepsalo, vyber, co má zůstat."
      onClose={onClose}
    >
      <div className="nl-conflict">
        <Version label="Verze z tohoto zařízení" {...mine} />
        <Version label="Novější verze odjinud" {...theirs} />
      </div>
      <div className="nl-conflict-actions">
        <Button variant="primary" disabled={!!busy} loading={busy === "both"} onClick={() => choose("both")}>Ponechat obě</Button>
        <Button variant="ghost" disabled={!!busy} onClick={() => choose("mine")}>Použít moji</Button>
        <Button variant="ghost" disabled={!!busy} onClick={() => choose("theirs")}>Použít novější</Button>
      </div>
      <p className="nl-conflict-hint">„Ponechat obě“ uloží tvoji verzi jako novou poznámku.</p>
    </Dialog>
  );
}
