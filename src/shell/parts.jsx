import React, { createElement, useEffect } from "react";
import {
  Bell, CalendarDays, Layers, LayoutGrid, ListChecks, NotebookPen, Settings,
  Shield, Tags, User, Users, Zap,
} from "lucide-react";

import { useApp } from "../context/AppContext.jsx";
import { useSpaceSettings } from "../context/workspacePreferences.js";
import { Mark, variants } from "../pages/WorkspaceArt.jsx";
import { NAV_GLYPHS } from "./navGlyphs.js";

export const NAV_ICONS = {
  "layout-grid": LayoutGrid,
  zap: Zap,
  layers: Layers,
  "list-checks": ListChecks,
  "calendar-days": CalendarDays,
  tags: Tags,
  "notebook-pen": NotebookPen,
  bell: Bell,
  users: Users,
  settings: Settings,
  user: User,
  shield: Shield,
};

export function NavIcon({ name, size = 18 }) {
  const I = NAV_ICONS[name] || LayoutGrid;
  return <I size={size} strokeWidth={1.75} aria-hidden="true" />;
}

/** Piktogram mobilní navigace; `solid` je aktivní podoba. Počítač dál používá NavIcon. */
export function NavGlyph({ name, solid = false, size = 22, className }) {
  const glyph = NAV_GLYPHS[name] || NAV_GLYPHS["layout-grid"];
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {((solid && glyph.solid) || glyph.line).map(([tag, attrs], i) => createElement(tag, { key: i, ...attrs }))}
    </svg>
  );
}

const TILE_COLORS = ["#b69cff", "#25e479", "#ffb547", "#5ab0ff", "#ff7a9c", "#2dd4bf"];

export function spaceColor(id) {
  let h = 0;
  for (const ch of String(id || "")) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return TILE_COLORS[h % TILE_COLORS.length];
}

export function initials(name) {
  // Jen slova začínající písmenem nebo číslicí („Zentero – test“ → ZT, ne „Z–“).
  return String(name || "").split(/\s+/).filter((w) => /^[\p{L}\p{N}]/u.test(w)).map((w) => w[0]).join("").slice(0, 2).toUpperCase() || "?";
}

export function SpaceTile({ space, size = 24 }) {
  const { userId } = useApp();
  const { value } = useSpaceSettings(userId, space?.id, Boolean(userId && space?.id));
  const identity = value?.identity && (value.identity.image || value.identity.mark > 0 || value.identity.theme > 0 || value.identity.hex || value.identity.description || value.identity.pattern > 0)
    ? value.identity
    : space?.identity || value?.identity;
  const customColor = identity?.hex && /^#[0-9a-f]{6}$/i.test(identity.hex)
    ? identity.hex
    : identity && identity.theme > 0
      ? variants[identity.theme]?.[3]
      : identity?.theme === 0 && (identity.mark > 0 || identity.description || identity.pattern > 0)
        ? variants[0][3]
        : null;
  const hasCustomMark = identity && Number.isInteger(identity.mark) && identity.mark >= 0 &&
    (identity.image || identity.mark > 0 || Boolean(customColor));

  const bg = customColor || spaceColor(space?.id);
  const fg = customColor ? "#ffffff" : "#101715";
  return (
    <span className="zs-tile" aria-hidden="true"
      style={{ width: size, height: size, background: bg, color: fg, fontSize: Math.round(size * 0.42) }}>
      {hasCustomMark
        ? <Mark image={identity.image} id={identity.mark} size={Math.max(12, Math.round(size * 0.62))} />
        : initials(space?.name)}
    </span>
  );
}

export const ROLE_LABEL = { owner: "Vlastník", admin: "Správce", member: "Člen", viewer: "Pozorovatel" };

/** Zavření nabídky klikem mimo nebo Escapem; fokus se vrátí spouštěči. */
export function useDismiss(ref, open, close, trigger) {
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (ref.current?.contains(e.target) || trigger?.current?.contains(e.target)) return;
      close();
    };
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      close();
      trigger?.current?.focus();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [ref, open, close, trigger]);
}
