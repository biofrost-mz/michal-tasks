import AssistantButton from "./AssistantButton.jsx";
import React, { useRef, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { useApp } from "../context/AppContext.jsx";
import Bell from "./Bell.jsx";
import SpaceMenu from "./SpaceMenu.jsx";
import { SpaceTile } from "./parts.jsx";
import { ReturnChip } from "./TopBar.jsx";

/** Mobilní záhlaví: prostor, návrat, hledání a zvonek. Respektuje safe-area nahoře. */
export default function MobileTop({ navigate }) {
  const { workspaces, activeWorkspaceId, loaded, setCmdOpen } = useApp();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const space = workspaces.find((w) => w.id === activeWorkspaceId);
  return (
    <>
    {/* Pojistka pro starší instalace s black-translucent: neprůhledný kryt pod stavovou
        lištou. Hlavní oprava rozmazání je status-bar-style "default" v index.html. */}
    <div className="zs-statusbar" aria-hidden="true" />
    <header className="zs-mtop">
      <div className="zs-anchor zs-mtop-space">
        <button ref={ref} type="button" className="zs-space-btn" aria-haspopup="dialog" aria-expanded={open}
          onClick={() => setOpen((v) => !v)}>
          {space ? <SpaceTile space={space} size={24} /> : null}
          <span className="zs-space-label">{space?.name || (loaded ? "Prostor" : "Načítám…")}</span>
          <ChevronDown size={16} aria-hidden="true" />
        </button>
        <SpaceMenu open={open} close={() => setOpen(false)} trigger={ref} onNavigate={navigate} />
      </div>
      <ReturnChip navigate={navigate} compact />
      <AssistantButton/>
      <button type="button" className="zs-round" aria-label="Hledat" onClick={() => setCmdOpen(true)}>
        <Search size={18} />
      </button>
      <Bell navigate={navigate} />
    </header>
    </>
  );
}
