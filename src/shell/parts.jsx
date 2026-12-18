import React, { useEffect } from "react";
import {
  Bell, CalendarDays, Layers, LayoutGrid, ListChecks, NotebookPen, Settings,
  Shield, Tags, User, Users, Zap,
} from "lucide-react";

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
  return (
    <span className="zs-tile" aria-hidden="true"
      style={{ width: size, height: size, background: spaceColor(space?.id), fontSize: Math.round(size * 0.42) }}>
      {initials(space?.name)}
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
