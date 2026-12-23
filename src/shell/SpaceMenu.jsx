import { getFriendlyErrorMessage } from "../services/errorMessageService.js";
import React, { useRef, useState } from "react";
import { Check, Plus, Settings, Users } from "lucide-react";
import { useApp } from "../context/AppContext.jsx";
import { useToast } from "../components/Toast.jsx";
import { ROLE_LABEL, SpaceTile, useDismiss } from "./parts.jsx";

/** Přepínač prostorů: pevné sloupce (dlaždice · název · role · zaškrtnutí). */
export default function SpaceMenu({ open, close, trigger, onNavigate }) {
  const { workspaces, activeWorkspaceId, switchWorkspace, createWorkspace, workspaceRole, loaded } = useApp();
  const toast = useToast();
  const ref = useRef(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  useDismiss(ref, open, close, trigger);
  if (!open) return null;

  const pick = async (id) => {
    close();
    trigger?.current?.focus();
    if (id !== activeWorkspaceId) await switchWorkspace(id);
  };

  const create = async (e) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      const ws = await createWorkspace(name);
      setName("");
      setCreating(false);
      close();
      await switchWorkspace(ws.id);
      toast("Prostor vytvořen", "success");
    } catch (err) {
      toast(getFriendlyErrorMessage(err, "Prostor se nepodařilo vytvořit"), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div ref={ref} className="zs-pop zs-space-menu" role="dialog" aria-label="Pracovní prostory">
      <div className="zs-pop-head">Pracovní prostory</div>
      <ul className="zs-space-list">
        {workspaces.map((w) => {
          const current = w.id === activeWorkspaceId;
          return (
            <li key={w.id}>
              <button type="button" className="zs-space-row" aria-current={current ? "true" : undefined}
                disabled={!loaded && !current} onClick={() => pick(w.id)}>
                <SpaceTile space={w} size={28} />
                <span className="zs-space-name">{w.name}</span>
                <span className="zs-space-role">{ROLE_LABEL[w.role] || ""}</span>
                <span className="zs-space-check">{current ? <Check size={16} aria-label="Aktivní" /> : null}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="zs-pop-foot">
        {creating ? (
          <form className="zs-space-create" onSubmit={create}>
            <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Název prostoru"
              aria-label="Název nového prostoru" maxLength={80} />
            <button type="submit" className="zs-btn primary" disabled={!name.trim() || busy}>Vytvořit</button>
          </form>
        ) : (
          <button type="button" className="zs-menu-item" onClick={() => setCreating(true)}>
            <Plus size={16} /> Nový prostor
          </button>
        )}
        <button type="button" className="zs-menu-item" onClick={() => { close(); onNavigate("team"); }}>
          <Users size={16} /> Tým
        </button>
        {(workspaceRole === "owner" || workspaceRole === "admin") && (
          <button type="button" className="zs-menu-item" onClick={() => { close(); onNavigate("workspace-settings"); }}>
            <Settings size={16} /> Nastavení prostoru
          </button>
        )}
      </div>
    </div>
  );
}
