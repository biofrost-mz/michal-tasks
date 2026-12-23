// @vitest-environment jsdom
import React, { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("../../context/AppContext.jsx", () => ({
  useApp: () => ({
    workspaceMembers: [
      { userId: "u-1", displayName: "Michal Zich", email: "michal@example.com", role: "owner" },
    ],
  }),
}));

import SubtasksSection from "./SubtasksSection.jsx";
import TaskPhasesSection from "./TaskPhasesSection.jsx";

function makeTask(overrides = {}) {
  return {
    id: "task-1",
    title: "Testovací úkol",
    status: "todo",
    priority: "medium",
    dueDate: "2026-12-20",
    projectId: "proj-1",
    tagIds: ["tag-1"],
    phases: [{ id: "ph-1", text: "Úvodní fáze", date: 1765600000000 }],
    subtasks: [{ id: "s-1", text: "První krok", done: false }],
    remindAt: null,
    recurrence: null,
    assigneeUserId: "u-1",
    createdAt: 1765600000000,
    ...overrides,
  };
}

function setInputValue(el, value) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
  setter.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

function findButtonByText(rootEl, text) {
  return [...rootEl.querySelectorAll("button")].find((b) => b.textContent?.includes(text));
}

describe("task-drawer subcomponents", () => {
  let container;
  let root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    vi.useRealTimers();
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  describe("SubtasksSection", () => {
    it("přidá podúkol přes Enter i tlačítko +, přepne hotovo a smaže přes menu", async () => {
      let currentTask = makeTask({ subtasks: [{ id: "s-1", text: "První krok", done: false }] });
      const updateTask = vi.fn((_id, updater) => {
        const patch = typeof updater === "function" ? updater(currentTask) : updater;
        currentTask = { ...currentTask, ...patch };
      });

      function Wrapper() {
        const [task, setTask] = useState(currentTask);
        const handleUpdate = (id, updater) => {
          updateTask(id, updater);
          setTask(currentTask);
        };
        return <SubtasksSection task={task} updateTask={handleUpdate} canEdit={true} />;
      }

      await act(async () => {
        root.render(<Wrapper />);
      });

      // Přidání přes Enter
      const input = container.querySelector('input[placeholder*="Přidat podúkol"]');
      expect(input).not.toBeNull();
      await act(async () => {
        setInputValue(input, "Druhý krok");
      });
      await act(async () => {
        input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      });
      expect(currentTask.subtasks).toHaveLength(2);
      expect(currentTask.subtasks[1].text).toBe("Druhý krok");

      // Přidání přes tlačítko +
      const addBtn = container.querySelector("button.btn.primary");
      await act(async () => {
        setInputValue(input, "Třetí krok");
      });
      await act(async () => {
        addBtn.click();
      });
      expect(currentTask.subtasks).toHaveLength(3);

      // Přepnutí checkboxu
      const firstCheckbox = container.querySelector('input[type="checkbox"]');
      await act(async () => {
        firstCheckbox.click();
      });
      expect(currentTask.subtasks[0].done).toBe(true);

      // Smazání prvního podúkolu (nový pilot: menu -> Smazat, legacy: tlačítko x)
      const menuBtn = container.querySelector('button[aria-label="Možnosti podúkolu První krok"]');
      if (menuBtn) {
        await act(async () => {
          menuBtn.click();
        });
        const delBtn = findButtonByText(container, "Smazat");
        expect(delBtn).toBeTruthy();
        await act(async () => {
          delBtn.click();
        });
      } else {
        const legacyDel = container.querySelector("button.icon-btn");
        await act(async () => {
          legacyDel.click();
        });
      }
      expect(currentTask.subtasks.some((s) => s.id === "s-1")).toBe(false);
    });

    it("v režimu viewer (canEdit=false) skryje vstup i akce a zablokuje checkboxy", async () => {
      const updateTask = vi.fn();
      await act(async () => {
        root.render(<SubtasksSection task={makeTask()} updateTask={updateTask} canEdit={false} />);
      });

      expect(container.querySelector('input[placeholder*="Přidat podúkol"]')).toBeNull();
      const checkbox = container.querySelector('input[type="checkbox"]');
      expect(checkbox.disabled).toBe(true);
      expect(container.querySelector('button[aria-label*="Možnosti podúkolu"]')).toBeNull();
      expect(container.querySelector("button.icon-btn")).toBeNull();
      expect(updateTask).not.toHaveBeenCalled();
    });
  });

  describe("TaskPhasesSection (viewer read-only)", () => {
    it("TaskPhasesSection přidá fázi pro editora a skryje formulář/akce pro viewer", async () => {
      const onUpdate = vi.fn();
      await act(async () => {
        root.render(<TaskPhasesSection task={makeTask()} canEditContent={true} onUpdate={onUpdate} updateTask={vi.fn()} />);
      });

      const input = container.querySelector('input[placeholder*="Nová fáze"]');
      await act(async () => {
        setInputValue(input, "Odesláno klientovi");
      });
      await act(async () => {
        input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      });
      expect(onUpdate).toHaveBeenCalledTimes(1);
      expect(onUpdate.mock.calls[0][0].phases).toHaveLength(2);
      expect(onUpdate.mock.calls[0][0].phases[1].text).toBe("Odesláno klientovi");

      await act(async () => {
        root.render(<TaskPhasesSection task={makeTask()} canEditContent={false} onUpdate={vi.fn()} updateTask={vi.fn()} />);
      });
      expect(container.querySelector('input[placeholder*="Nová fáze"]')).toBeNull();
      expect(container.querySelector('button[aria-label="Možnosti fáze"]')).toBeNull();
    });
  });
});
