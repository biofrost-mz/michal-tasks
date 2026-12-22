import React from "react";
import { Keyboard, PanelLeft, Plus } from "lucide-react";
import { useApp } from "../context/AppContext.jsx";
import { navCounts, visibleTargets } from "../navigation/model.js";
import { NavIcon } from "./parts.jsx";
import { ZenteroMark, ZenteroWordmark } from "../brand/ZenteroLogo.jsx";
import { colors, ProjectIcon } from "../pages/projects/ProjectArt.jsx";
import { theme } from "../pages/projects/projectTheme.js";

export function openNewTask(setPage, page) {
  const open = () => window.dispatchEvent(new CustomEvent("openQuickAddModal"));
  if (page === "dashboard" || page === "tasks") return open();
  setPage("dashboard");
  window.setTimeout(open, 180);
}

/** Postranní panel nového obalu (desktop ≥ 768 px). */
export default function Sidebar({ collapsed, setCollapsed, navigate }) {
  const { page, setPage, tasks, quickTodos, projects, selProject, canEditContent, isSystemAdmin } = useApp();
  const counts = navCounts({ tasks, quickTodos });
  const { primary } = visibleTargets({ isSystemAdmin });
  const active = (projects || []).filter((p) => p.status !== "archived" && p.status !== "deleted").slice(0, 5);
  const current = page === "project-detail" ? "projects" : page;

  return (
    <aside className="zs-rail" aria-label="Postranní panel">
      <div className="zs-rail-brand">
        <ZenteroMark size={26} className="zs-logo" />
        <b><ZenteroWordmark /></b>
        <button type="button" className="zs-icon-btn" aria-label={collapsed ? "Rozbalit navigaci" : "Sbalit navigaci"}
          title={collapsed ? "Rozbalit navigaci" : "Sbalit navigaci"} onClick={() => setCollapsed(!collapsed)}>
          <PanelLeft size={18} />
        </button>
      </div>

      {canEditContent && (
        <button type="button" className="zs-btn primary zs-rail-new" aria-label="Nový úkol" title="Nový úkol"
          onClick={() => openNewTask(setPage, page)}>
          <Plus size={18} /> <span>Nový úkol</span>
        </button>
      )}

      <nav className="zs-rail-nav" aria-label="Hlavní navigace">
        {primary.map((t) => {
          const count = t.count ? counts[t.count] : null;
          return (
            <button key={t.id} type="button" title={t.label} aria-current={current === t.id ? "page" : undefined}
              onClick={() => navigate(t.id)}>
              <span className="zs-nav-icon"><NavIcon name={t.icon} /></span>
              <span>{t.label}</span>
              {count ? <small aria-label={`${count} otevřených`}>{count}</small> : null}
            </button>
          );
        })}
      </nav>

      {active.length > 0 && (
        <div className="zs-rail-projects">
          <small>Aktivní projekty</small>
          {active.map((p) => {
            const index = theme(p);
            return (
              <button key={p.id} type="button" title={p.name} aria-label={p.name}
                aria-current={page === "project-detail" && selProject === p.id ? "page" : undefined}
                onClick={() => navigate("project-detail", { id: p.id })}>
                <span className="zs-project-icon" style={{ "--project-tone": colors[index] }} aria-hidden="true">
                  <ProjectIcon project={p} fallbackIndex={index} size={16} strokeWidth={1.85} />
                </span>
                <span>{p.name}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="zs-rail-bottom">
        <button type="button" title="Tým" aria-current={page === "team" ? "page" : undefined} onClick={() => navigate("team")}>
          <span className="zs-nav-icon"><NavIcon name="users" /></span> <span>Tým</span>
        </button>
        <button type="button" title="Klávesové zkratky"
          onClick={() => window.dispatchEvent(new CustomEvent("openShortcuts"))}>
          <span className="zs-nav-icon"><Keyboard size={18} strokeWidth={1.75} /></span> <span>Zkratky</span> <small>?</small>
        </button>
      </div>
    </aside>
  );
}
