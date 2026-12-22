import { useEffect } from "react";
import { formatDate } from "./locale.js";

// UUID v4 (for Supabase primary keys). Uses crypto.randomUUID when available.
export function uuid4() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  // fallback
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// Avoid timezone shifts for YYYY-MM-DD (from <input type="date">)
export function parseYMD(ymd) {
  if (!ymd) return null;
  const [y, m, d] = ymd.split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d, 0, 0, 0, 0); // local midnight
}

export function startOfToday() {
  const t = new Date();
  t.setHours(0, 0, 0, 0);
  return t;
}

export const PROJECT_COLORS = [
  "#3b82f6", "#22c55e", "#f59e0b", "#8b5cf6", "#ef4444",
  "#06b6d4", "#ec4899", "#84cc16", "#6366f1", "#f97316",
];

let globalProjectsList = [];
export function setGlobalProjects(list) {
  globalProjectsList = list || [];
}

export function projectColor(projectId) {
  if (!projectId) return "#64748b";
  const gp = globalProjectsList.find((p) => p.id === projectId);
  if (gp && gp.color) return gp.color;
  let h = 0;
  for (let i = 0; i < projectId.length; i++) h = (h * 31 + projectId.charCodeAt(i)) >>> 0;
  return PROJECT_COLORS[h % PROJECT_COLORS.length];
}

export function relTime(ts) {
  const diff = Date.now() - ts;
  const min = Math.floor(diff / 60000);
  if (min < 2) return "právě teď";
  if (min < 60) return `${min} min`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} hod`;
  const day = Math.floor(hr / 24);
  if (day === 1) return "včera";
  if (day < 7) return `${day} d`;
  return formatDate(ts);
}

// Debounced effect helper (saves)
export function useDebouncedEffect(effect, deps, delay = 350) {
  useEffect(() => {
    const id = setTimeout(() => effect(), delay);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

// Particle micro-confetti burst animation for satisfying task completions
export function triggerConfettiBurst(e) {
  if (!e || !e.target) return;
  const rect = e.target.getBoundingClientRect();
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;

  const colors = ["#22c55e", "#3b82f6", "#f59e0b", "#ef4444", "#a855f7", "#ec4899"];
  const container = document.createElement("div");
  container.className = "confetti-container";
  container.style.position = "fixed";
  container.style.inset = "0";
  container.style.pointerEvents = "none";
  container.style.zIndex = "999999";
  document.body.appendChild(container);

  for (let i = 0; i < 20; i++) {
    const el = document.createElement("div");
    const size = Math.random() * 5 + 5; // size between 5px and 10px
    const angle = Math.random() * Math.PI * 2;
    const distance = Math.random() * 55 + 20;
    const destX = Math.cos(angle) * distance;
    const destY = Math.sin(angle) * distance - (Math.random() * 25 + 5); // subtle gravity arc

    el.style.position = "absolute";
    el.style.left = `${centerX}px`;
    el.style.top = `${centerY}px`;
    el.style.width = `${size}px`;
    el.style.height = `${size}px`;
    el.style.borderRadius = Math.random() > 0.45 ? "50%" : "2px";
    el.style.background = colors[Math.floor(Math.random() * colors.length)];
    el.style.transform = "translate(-50%, -50%) scale(1)";
    el.style.transition = "transform 0.55s cubic-bezier(0.12, 0.8, 0.32, 1), opacity 0.55s cubic-bezier(0.12, 0.8, 0.32, 1)";
    container.appendChild(el);

    // Force frame update to start transition
    requestAnimationFrame(() => {
      el.style.transform = `translate(calc(-50% + ${destX}px), calc(-50% + ${destY}px)) scale(0)`;
      el.style.opacity = "0";
    });
  }

  setTimeout(() => {
    container.remove();
  }, 650);
}
