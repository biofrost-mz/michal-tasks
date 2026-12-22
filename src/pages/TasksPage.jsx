import TaskCollection from "./tasks/TaskCollection.jsx";
import React from "react";
import { useApp } from "../context/AppContext.jsx";


export function ViewToggle({ view, setView, modes }) {
  const items = modes || [
    { k: "cards", label: "Karty" },
    { k: "table", label: "Tabulka" },
  ];

  return (
    <div className="row">
      {items.map((item) => (
        <button key={item.k} className={`btn ${view === item.k ? "primary" : ""}`} onClick={() => { setView(item.k); try { sessionStorage.setItem("tp:view", item.k); } catch {} }}>
          {item.label}
        </button>
      ))}
    </div>
  );
}

export function FilterBtn({ label, active, color, onClick }) {
  return (
    <span
      className={`chip ${active ? "active" : ""}`}
      onClick={onClick}
      style={color ? { borderColor: active ? color : undefined, color: active ? color : undefined } : undefined}
    >
      {label}
    </span>
  );
}

export function ListView() {
  return null;
}


export default function TasksPage() {
  const { activeWorkspaceId, userId } = useApp();
  return <TaskCollection key={JSON.stringify([userId, activeWorkspaceId])} />;
}

