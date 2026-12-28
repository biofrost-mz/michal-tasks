import AssistantButton from "./AssistantButton.jsx";
import React, { useEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronDown, LogOut, Moon, Search, Settings, Shield, Sun, User } from "lucide-react";
import { useApp } from "../context/AppContext.jsx";
import Bell from "./Bell.jsx";
import { useConfirm } from "../components/Confirm.jsx";
import { returnPointFor } from "../navigation/model.js";
import { clearReturn, useReturnPoint } from "../navigation/returnStore.js";
import SpaceMenu from "./SpaceMenu.jsx";
import { SpaceTile, initials, useDismiss } from "./parts.jsx";
import { keyFor, readLocal } from "../context/profilePreferences.js";
import { Face } from "../pages/ProfileArt.jsx";

/** Tlačítko „← Zpět na …“ po skoku z hledání nebo upozornění (jen stejný účet a prostor). */
export function ReturnChip({ navigate, compact = false }) {
  const { userId, activeWorkspaceId, page, selProject } = useApp();
  const point = returnPointFor(useReturnPoint(), {
    userId, workspaceId: activeWorkspaceId, page, id: page === "project-detail" ? selProject : null,
  });
  if (!point) return null;
  return (
    <button type="button" className={"zs-return" + (compact ? " compact" : "")}
      aria-label={`Zpět na ${point.label}`} title={`Zpět na ${point.label}`}
      onClick={() => { clearReturn(); navigate(point.page, { id: point.id, filter: point.filter }); }}>
      <ArrowLeft size={16} /> {!compact && <span>Zpět na {point.label}</span>}
    </button>
  );
}

function UserMenu({ open, close, trigger, navigate }) {
  const { userEmail, workspaceMembers, userId, dk, setDk, isSystemAdmin, logout } = useApp();
  const confirm = useConfirm();
  const ref = useRef(null);
  useDismiss(ref, open, close, trigger);
  if (!open) return null;
  const me = workspaceMembers?.find((m) => m.userId === userId);
  const go = (id) => { close(); navigate(id); };
  return (
    <div ref={ref} className="zs-pop zs-user-menu" role="dialog" aria-label="Účet a nastavení">
      <div className="zs-user-head">
        <b>{me?.displayName || "Můj účet"}</b>
        <small>{userEmail}</small>
      </div>
      <button type="button" className="zs-menu-item" onClick={() => go("user-profile")}><User size={16} /> Můj účet</button>
      <button type="button" className="zs-menu-item" onClick={() => go("workspace-settings")}><Settings size={16} /> Nastavení prostoru</button>
      {isSystemAdmin && <button type="button" className="zs-menu-item" onClick={() => go("admin")}><Shield size={16} /> Administrace</button>}
      <button type="button" className="zs-menu-item" onClick={() => setDk(!dk)}>
        {dk ? <Sun size={16} /> : <Moon size={16} />} {dk ? "Světlý režim" : "Tmavý režim"}
      </button>
      <button type="button" className="zs-menu-item danger" onClick={async () => {
        close();
        if (await confirm("Odhlásit se?", { confirmLabel: "Odhlásit", danger: false })) await logout();
      }}><LogOut size={16} /> Odhlásit se</button>
    </div>
  );
}

/** Horní lišta nového obalu (desktop). */
export default function TopBar({ navigate }) {
  const { workspaces, activeWorkspaceId, loaded, setCmdOpen, dk, setDk, workspaceMembers, userId, userEmail } = useApp();
  const [pop, setPop] = useState(null);
  const [profileArt, setProfileArt] = useState(7);
  const spaceRef = useRef(null);
  const userRef = useRef(null);
  const space = workspaces.find((w) => w.id === activeWorkspaceId);
  const me = workspaceMembers?.find((m) => m.userId === userId);
  const close = () => setPop(null);

  useEffect(() => {
    if (!userId || !activeWorkspaceId) return undefined;
    let active = true;
    const load = () => {
      readLocal(keyFor(userId, activeWorkspaceId)).then((prefs) => {
        if (active && prefs && Number.isInteger(prefs.art)) setProfileArt(prefs.art);
      });
    };
    load();
    window.addEventListener("zentero:profile-updated", load);
    window.addEventListener("storage", load);
    return () => {
      active = false;
      window.removeEventListener("zentero:profile-updated", load);
      window.removeEventListener("storage", load);
    };
  }, [userId, activeWorkspaceId]);
  const effectiveArt = userId && activeWorkspaceId ? profileArt : 7;

  return (
    <header className="zs-top">
      <div className="zs-anchor">
        <button ref={spaceRef} type="button" className="zs-space-btn" aria-haspopup="dialog"
          aria-expanded={pop === "space"} onClick={() => setPop(pop === "space" ? null : "space")}>
          {space ? <SpaceTile space={space} size={22} /> : null}
          <span className="zs-space-label">{space?.name || (loaded ? "Prostor" : "Načítám…")}</span>
          <ChevronDown size={16} aria-hidden="true" />
        </button>
        <SpaceMenu open={pop === "space"} close={close} trigger={spaceRef} onNavigate={navigate} />
      </div>
      <ReturnChip navigate={navigate} />
      <button type="button" className="zs-search-pill" aria-label="Hledat a příkazy" onClick={() => setCmdOpen(true)}>
        <Search size={18} aria-hidden="true" />
        <span>Hledat v Zenteru…</span>
        <kbd>⌘K</kbd>
      </button>
      <div className="zs-top-actions">
        <div className="zs-utility-pill">
          <button type="button" className="zs-round" aria-label={dk ? "Přepnout na světlý režim" : "Přepnout na tmavý režim"}
            title="Změnit motiv" onClick={() => setDk(!dk)}>
            {dk ? <Sun size={17} /> : <Moon size={17} />}
          </button>
      <AssistantButton/>
          <Bell navigate={navigate} />
          <div className="zs-anchor">
            <button ref={userRef} type="button" className={`zs-avatar${effectiveArt < 7 ? " has-face" : ""}`} aria-label="Účet a nastavení" aria-haspopup="dialog"
              aria-expanded={pop === "user"} onClick={() => setPop(pop === "user" ? null : "user")}>
              {effectiveArt >= 0 && effectiveArt < 7
                ? <Face p={{ art: effectiveArt }} size={34} />
                : initials(me?.displayName || userEmail)}
            </button>
            <UserMenu open={pop === "user"} close={close} trigger={userRef} navigate={navigate} />
          </div>
        </div>
      </div>
    </header>
  );
}
