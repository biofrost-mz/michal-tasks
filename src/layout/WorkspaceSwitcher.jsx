import { getFriendlyErrorMessage } from "../services/errorMessageService.js";
import React, { useState } from 'react'
import { useApp } from '../context/AppContext.jsx'
import { useToast } from '../components/Toast.jsx'
import Icon from '../components/Icon.jsx'

export function WorkspaceSwitcher() {
  const { workspaces, activeWorkspaceId, switchWorkspace, createWorkspace, generateInviteLink, workspaceRole, setPage } = useApp();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteRole, setInviteRole] = useState("member");
  const [inviteLink, setInviteLink] = useState("");

  const active = workspaces.find((w) => w.id === activeWorkspaceId);

  const handleCreate = async () => {
    if (!newName.trim()) return;
    try {
      const ws = await createWorkspace(newName);
      await switchWorkspace(ws.id);
      setNewName("");
      setCreating(false);
      setOpen(false);
      toast("Prostor vytvořen", "success");
    } catch (e) {
      toast(getFriendlyErrorMessage(e, "Nepovedlo se to"), "error");
    }
  };

  const handleGenerateLink = async () => {
    try {
      const link = await generateInviteLink(inviteRole);
      setInviteLink(link);
      toast("Odkaz vygenerován", "success");
    } catch (e) {
      toast(getFriendlyErrorMessage(e, "Nepovedlo se to"), "error");
    }
  };

  return (
    <div style={{ position: "relative" }}>
      <button
        onClick={() => setOpen((v) => !v)}
        style={{
          width: "100%",
          display: "flex",
          alignItems: "center",
          gap: 8,
          padding: "8px 10px",
          borderRadius: 8,
          border: "1px solid var(--border)",
          background: "var(--input)",
          color: "var(--text)",
          cursor: "pointer",
          fontSize: 13,
          fontWeight: 600,
        }}
      >
        <div style={{ width: 24, height: 24, borderRadius: 6, background: "var(--accent)", display: "flex", alignItems: "center", justifyContent: "center", color:"var(--on-accent)", fontSize: 12, fontWeight: 800, flexShrink: 0 }}>
          {active?.name?.[0]?.toUpperCase() ?? "?"}
        </div>
        <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", textAlign: "left" }}>
          {active?.name ?? "Načítám…"}
        </span>
        <Icon name="chevron-down" size={13} color="var(--text-3)" strokeWidth={2} />
      </button>

      {open && (
        <>
          <div onClick={() => setOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 199 }} />
          <div className="pop" style={{ position: "absolute", top: "calc(100% + 6px)", left: 0, right: 0, background: "var(--bg-2)", border: "1px solid var(--border)", borderRadius: 10, zIndex: 200, overflow: "hidden", boxShadow: "var(--shadow-sm)" }}>
            <div style={{ padding: "6px 6px 4px", fontSize: 12, fontWeight: 700, color: "var(--text-3)", textTransform: "uppercase", letterSpacing: "0.08em" }}>Workspace</div>
            {workspaces.map((ws) => (
              <button
                key={ws.id}
                onClick={() => { switchWorkspace(ws.id); setOpen(false); }}
                style={{
                  display: "flex", alignItems: "center", gap: 8, width: "100%",
                  padding: "7px 8px", borderRadius: 7, border: "none",
                  background: ws.id === activeWorkspaceId ? "var(--accent-soft)" : "transparent",
                  color: ws.id === activeWorkspaceId ? "var(--accent)" : "var(--text)",
                  cursor: "pointer", fontSize: 13, fontWeight: ws.id === activeWorkspaceId ? 600 : 400,
                }}
              >
                <div style={{ width: 20, height: 20, borderRadius: 5, background: ws.id === activeWorkspaceId ? "var(--accent)" : "var(--border)", display: "flex", alignItems: "center", justifyContent: "center", color: ws.id === activeWorkspaceId ? "var(--on-accent)" : "var(--text-2)", fontSize: 12, fontWeight: 800, flexShrink: 0 }}>
                  {ws.name[0].toUpperCase()}
                </div>
                <span style={{ flex: 1, textAlign: "left" }}>{ws.name}</span>
                <span style={{ fontSize: 12, color: "var(--text-3)" }}>{ws.role}</span>
              </button>
            ))}
            <div style={{ borderTop: "1px solid var(--border)", margin: "4px 0" }} />
            {creating ? (
              <div style={{ padding: "6px 8px", display: "flex", gap: 6 }}>
                <input
                  name="new-workspace-name" autoComplete="off"
                  autoFocus
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") handleCreate(); if (e.key === "Escape") setCreating(false); }}
                  placeholder="Název workspace…"
                  style={{ flex: 1, padding: "5px 8px", borderRadius: 6, border: "1px solid var(--border)", background: "var(--input)", color: "var(--text)", fontSize: 12 }}
                />
                <button onClick={handleCreate} style={{ padding: "5px 10px", borderRadius: 6, border: "none", background: "var(--accent)", color:"var(--on-accent)", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>OK</button>
              </div>
            ) : (
              <button onClick={() => setCreating(true)} style={{ display: "flex", alignItems: "center", gap: 7, width: "100%", padding: "7px 8px", borderRadius: 7, border: "none", background: "transparent", color: "var(--text-2)", cursor: "pointer", fontSize: 12 }}>
                <Icon name="plus" size={13} color="var(--text-3)" strokeWidth={2} />
                Nový workspace
              </button>
            )}
            {(workspaceRole === "owner" || workspaceRole === "admin") && (
              <>
                <button onClick={() => { setInviteOpen(true); setOpen(false); }} style={{ display: "flex", alignItems: "center", gap: 7, width: "100%", padding: "7px 8px", borderRadius: 7, border: "none", background: "transparent", color: "var(--text-2)", cursor: "pointer", fontSize: 12 }}>
                  <Icon name="plus" size={13} color="var(--text-3)" strokeWidth={2} />
                  Pozvat člena
                </button>
              </>
            )}
            <button onClick={() => { setPage("workspace-settings"); setOpen(false); }} style={{ display: "flex", alignItems: "center", gap: 7, width: "100%", padding: "7px 8px", borderRadius: 7, border: "none", background: "transparent", color: "var(--text-2)", cursor: "pointer", fontSize: 12 }}>
              <Icon name="list" size={13} color="var(--text-3)" strokeWidth={2} />
              Správa workspace
            </button>
          </div>
        </>
      )}

      {/* Invite modal */}
      {inviteOpen && (
        <>
          <div onClick={() => { setInviteOpen(false); setInviteLink(""); }} style={{ position: "fixed", inset: 0, background: "#0005", zIndex: 300 }} />
          <div className="pop" style={{ position: "fixed", top: "50%", left: "50%", transform: "translate(-50%,-50%)", background: "var(--bg-2)", border: "1px solid var(--border)", borderRadius: 14, padding: "24px 28px", zIndex: 301, width: 360, maxWidth: "calc(100vw - 32px)", boxShadow: "var(--shadow-sm)" }}>
            <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 16 }}>Pozvat do workspace</div>
            <div style={{ fontSize: 12, color: "var(--text-2)", marginBottom: 10 }}>Role pozvaného:</div>
            <div style={{ display: "flex", gap: 6, marginBottom: 16 }}>
              {["member", "viewer", "admin"].map((r) => (
                <button key={r} onClick={() => setInviteRole(r)} style={{ padding: "5px 12px", borderRadius: 6, border: `1px solid ${inviteRole === r ? "var(--accent)" : "var(--border)"}`, background: inviteRole === r ? "var(--accent-soft)" : "transparent", color: inviteRole === r ? "var(--accent)" : "var(--text-2)", fontSize: 12, fontWeight: inviteRole === r ? 600 : 400, cursor: "pointer" }}>
                  {r}
                </button>
              ))}
            </div>
            {inviteLink ? (
              <>
                <div style={{ fontSize: 12, color: "var(--text-2)", marginBottom: 6 }}>Zkopíruj a pošli odkaz:</div>
                <div style={{ display: "flex", gap: 6 }}>
                  <input name="invite-link" readOnly value={inviteLink} style={{ flex: 1, padding: "7px 10px", borderRadius: 7, border: "1px solid var(--border)", background: "var(--input)", color: "var(--text)", fontSize: 12 }} onClick={(e) => e.target.select()} />
                  <button onClick={() => { navigator.clipboard.writeText(inviteLink); toast("Zkopírováno", "success"); }} style={{ padding: "7px 12px", borderRadius: 7, border: "none", background: "var(--accent)", color:"var(--on-accent)", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                    Kopírovat
                  </button>
                </div>
                <div style={{ fontSize: 12, color: "var(--text-3)", marginTop: 6 }}>Platnost 7 dní</div>
              </>
            ) : (
              <button onClick={handleGenerateLink} style={{ width: "100%", padding: "9px", borderRadius: 8, border: "none", background: "var(--accent)", color:"var(--on-accent)", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
                Vygenerovat odkaz
              </button>
            )}
            <button onClick={() => { setInviteOpen(false); setInviteLink(""); }} style={{ position: "absolute", top: 14, right: 14, background: "none", border: "none", color: "var(--text-3)", cursor: "pointer", padding: 4, display: "flex", alignItems: "center" }}>
              <Icon name="x" size={16} color="var(--text-3)" strokeWidth={2} />
            </button>
          </div>
        </>
      )}
    </div>
  );
}
