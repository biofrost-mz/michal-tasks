import { useLayoutEffect, useRef } from "react";
import { ListFilter, Search, SlidersVertical, Timer } from "lucide-react";
import "./task-toolbar.css";

const primaryTabs = ["Aktivní", "Dnes", "Po termínu", "Top", "Hotovo"];

export default function TaskToolbar({
  anchor,
  lists,
  view,
  select,
  open,
  sort,
  group,
}) {
  const scroller = useRef(null);
  const track = useRef(null);
  const indicator = useRef(null);
  const tabs = Object.keys(lists).filter(
    (label) => primaryTabs.includes(label) || label === view,
  );

  useLayoutEffect(() => {
    const strip = track.current;
    const active = strip?.querySelector('[aria-pressed="true"]');
    if (!active || !indicator.current) return;
    const positionIndicator = () => {
      if (!indicator.current) return;
      indicator.current.style.width = active.offsetWidth + "px";
      indicator.current.style.transform =
        "translateX(" + active.offsetLeft + "px)";
    };
    positionIndicator();

    const scroll = scroller.current;
    const item = active.getBoundingClientRect();
    const bounds = scroll.getBoundingClientRect();
    if (item.left < bounds.left || item.right > bounds.right) {
      scroll.scrollTo({
        left: active.offsetLeft - (scroll.clientWidth - active.offsetWidth) / 2,
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
      });
    }
    const observer = new ResizeObserver(positionIndicator);
    observer.observe(strip);
    strip
      .querySelectorAll("button")
      .forEach((button) => observer.observe(button));
    return () => observer.disconnect();
  }, [view]);

  return (
    <div className="taskFilterRegion" ref={anchor}>
      <div className="taskToolbar">
        <h2>Moje úkoly</h2>
        <div className="taskToolbarQuick">
          <button
            type="button"
            className="taskToolbarSearch"
            aria-label="Hledat v přehledu"
            onClick={() => open("Hledat")}
          >
            <Search />
          </button>
          <button
            type="button"
            className="taskToolbarTime"
            aria-label="Mám chvíli"
            title="Mám chvíli"
            onClick={() => open("Mám chvíli")}
          >
            <Timer />
            <span>Mám chvíli</span>
          </button>
        </div>
        <div className="taskToolbarScroll" ref={scroller}>
          <div
            className="taskToolbarTrack"
            ref={track}
            role="group"
            aria-label="Filtry Moje úkoly"
          >
            <span
              className="taskToolbarIndicator"
              ref={indicator}
              aria-hidden="true"
            />
            {tabs.map((label) => (
              <button
                type="button"
                key={label}
                aria-pressed={view === label}
                onClick={() => select(label)}
              >
                {label}
                <small
                  className="taskToolbarCount"
                  data-zero={lists[label].length === 0 || undefined}
                >
                  {lists[label].length}
                </small>
              </button>
            ))}
          </div>
        </div>
        <div className="taskToolbarActions">
          <button
            type="button"
            aria-label="Řazení a skupiny"
            title="Řazení a skupiny"
            data-active={sort !== "Výchozí" || group !== "Stav" || undefined}
            onClick={() => open("Řazení a skupiny")}
          >
            <ListFilter />
            <span>Řazení</span>
          </button>
          <button
            type="button"
            aria-label="Všechny filtry"
            title="Všechny filtry"
            data-active={!primaryTabs.includes(view) || undefined}
            onClick={() => open("Všechny filtry")}
          >
            <SlidersVertical />
            <span>Filtry</span>
          </button>
        </div>
      </div>
    </div>
  );
}
