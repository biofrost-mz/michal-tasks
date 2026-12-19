import { useEffect } from "react";

export function useTaskKeyboard({
  tasks,
  focusedId,
  setFocusedId,
  onOpen,
  onStatusChange,
  onStar,
  onPriorityChange,
  onSnooze,
  onToggleSelect,
}) {
  useEffect(() => {
    const handler = (e) => {
      if (e.defaultPrevented || document.querySelector('[role="dialog"], [role="listbox"]')) return;
      const el = document.activeElement;
      if (e.key === "Enter" && el?.closest("button, a")) return;
      const tag = el?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || el?.isContentEditable) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const focusedIdx = focusedId ? tasks.findIndex((t) => t.id === focusedId) : -1;

      switch (e.key) {
        case "j":
        case "ArrowDown": {
          e.preventDefault();
          const next = Math.min(focusedIdx + 1, tasks.length - 1);
          if (tasks[next]) setFocusedId(tasks[next].id);
          break;
        }
        case "k":
        case "ArrowUp": {
          e.preventDefault();
          const prev = Math.max(focusedIdx - 1, 0);
          if (tasks[prev]) setFocusedId(tasks[prev].id);
          break;
        }
        case "Enter": {
          if (focusedId) { e.preventDefault(); onOpen(focusedId); }
          break;
        }
        case "d":
        case "D": {
          if (!focusedId) break;
          const task = tasks.find((t) => t.id === focusedId);
          if (task) { e.preventDefault(); onStatusChange(focusedId, task.status === "done" ? "todo" : "done"); }
          break;
        }
        case "s":
        case "S": {
          if (!focusedId) break;
          e.preventDefault();
          onStar(focusedId);
          break;
        }
        case "1": {
          if (!focusedId || !onPriorityChange) break;
          e.preventDefault();
          onPriorityChange(focusedId, "low");
          break;
        }
        case "2": {
          if (!focusedId || !onPriorityChange) break;
          e.preventDefault();
          onPriorityChange(focusedId, "medium");
          break;
        }
        case "3": {
          if (!focusedId || !onPriorityChange) break;
          e.preventDefault();
          onPriorityChange(focusedId, "high");
          break;
        }
        case "t":
        case "T": {
          if (!focusedId || !onSnooze) break;
          e.preventDefault();
          onSnooze(focusedId, 0);
          break;
        }
        case "m":
        case "M": {
          if (!focusedId || !onSnooze) break;
          e.preventDefault();
          onSnooze(focusedId, 1);
          break;
        }
        case "w":
        case "W": {
          if (!focusedId || !onSnooze) break;
          e.preventDefault();
          onSnooze(focusedId, 7);
          break;
        }
        case "x":
        case "X": {
          if (!focusedId || !onToggleSelect) break;
          e.preventDefault();
          onToggleSelect(focusedId);
          break;
        }
        default:
          break;
      }
    };

    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [tasks, focusedId, setFocusedId, onOpen, onStatusChange, onStar, onPriorityChange, onSnooze, onToggleSelect]);
}
