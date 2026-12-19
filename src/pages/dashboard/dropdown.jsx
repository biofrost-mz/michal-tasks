import { useId, useState, useRef, useEffect, useLayoutEffect } from "react";
import { ChevronDown, Check } from "lucide-react";

export function Dropdown({ label, value, items, change, icons, create }) {
  const ref = useRef(null),
    id = useId(),
    type = useRef({ key: "", time: 0 });
  const selected = items.findIndex(([v]) => String(v) === String(value));
  const [index, focus] = useState(null);
  const expanded = index !== null;
  const [position, place] = useState({});
  const close = () => focus(null);
  const choose = (i) => {
    close();
    change(String(items[i][0]));
    ref.current?.focus();
  };
  useLayoutEffect(() => {
    if (!expanded) return;
    const node = ref.current;
    function move() {
      const r = node.getBoundingClientRect(),
        box = node.closest('[role="dialog"]').getBoundingClientRect();
      const top = r.top - box.top - 78,
        bottom = box.bottom - r.bottom - 19;
      const above =
        bottom < Math.min(245, items.length * 42 + 12) && top > bottom;
      place({
        [above ? "bottom" : "top"]: "calc(100% + 6px)",
        maxHeight: Math.max(85, above ? top : bottom),
      });
    }
    move();
    const outside = (e) => {
      if (!node.parentElement.contains(e.target)) close();
    };
    document.addEventListener("pointerdown", outside, true);
    window.addEventListener("resize", move);
    const dialog = node.closest('[role="dialog"]');
    dialog.addEventListener("scroll", move);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("resize", move);
      dialog.removeEventListener("scroll", move);
    };
  }, [expanded, items.length]);
  useEffect(() => {
    if (expanded)
      document
        .getElementById(id + "-" + index)
        ?.scrollIntoView({ block: "nearest" });
  }, [expanded, index, id]);
  function keys(e) {
    const k = e.key;
    if (k === "Tab") {
      close();
      return;
    }
    if (k === "Escape" && expanded) {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    if (k === "Enter" || k === " ") {
      e.preventDefault();
      if (expanded) choose(index);
      else focus(Math.max(0, selected));
      return;
    }
    if (["Home", "End", "ArrowUp", "ArrowDown"].includes(k)) {
      e.preventDefault();
      focus(
        k === "Home"
          ? 0
          : k === "End"
            ? items.length - 1
            : !expanded
              ? Math.max(selected, 0)
              : Math.max(
                  0,
                  Math.min(
                    items.length - 1,
                    index + (k === "ArrowDown" ? 1 : -1),
                  ),
                ),
      );
    } else if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      const now = Date.now();
      const key =
        (now - type.current.time < 700 ? type.current.key : "") +
        k.toLowerCase();
      type.current = { time: now, key };
      const i = items.findIndex(([, name]) =>
        String(name).toLowerCase().startsWith(key),
      );
      if (i >= 0) focus(i);
    }
  }
  const SelectedIcon = icons?.[selected];
  return (
    <div className="control dropdown">
      <div className="fieldHeading">
        <label htmlFor={id + "-input"}>{label}</label>
        {create && (
          <button type="button" onClick={create}>
            + Nový projekt
          </button>
        )}
      </div>
      <div className="dropdown-anchor">
        <button
          className="field dropdown-trigger"
          type="button"
          ref={ref}
          id={id + "-input"}
          role="combobox"
          aria-expanded={expanded}
          aria-controls={expanded ? id : undefined}
          aria-activedescendant={expanded ? id + "-" + index : undefined}
          disabled={!items.length}
          onClick={() => (expanded ? close() : focus(Math.max(0, selected)))}
          onBlur={close}
          onKeyDown={keys}
        >
          {SelectedIcon && <SelectedIcon />}
          <span>{items[selected]?.[1] ?? "Vybrat"}</span>
          <ChevronDown size={16} />
        </button>
        {expanded && (
          <div
            id={id}
            role="listbox"
            aria-label={label}
            className="dropdown-menu"
            style={position}
            onMouseDown={(e) => e.preventDefault()}
          >
            {items.map(([v, name], i) => {
              const Icon = icons?.[i];
              return (
                <div
                  role="option"
                  aria-selected={i === selected}
                  id={id + "-" + i}
                  data-active={index === i}
                  key={v}
                  onClick={() => choose(i)}
                >
                  {Icon && <Icon className={"s" + i} size={16} />}
                  <span>{name}</span>
                  {selected === i && <Check size={16} />}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
