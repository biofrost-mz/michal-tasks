import { useMemo, useSyncExternalStore } from "react";
import { useApp } from "../../context/AppContext.jsx";
import {
  keyForTags,
  readTags,
  validColor,
  defaults,
} from "../../context/tagStudio.js";
import { tagsPilot } from "../../context/tagPilot.js";
import { icons } from "../../pages/tags/icons.js";
import { readable } from "../../pages/tags/color.js";
import "./cardTags.css";

function subscribe(fn) {
  window.addEventListener("storage", fn);
  window.addEventListener("zentero:tag-preferences", fn);
  return () => {
    window.removeEventListener("storage", fn);
    window.removeEventListener("zentero:tag-preferences", fn);
  };
}
function Pill({ tag, meta = {}, style }) {
  const valid = validColor(tag.color);
  const color = valid ? tag.color : "#64748b";
  const Mark = Object.hasOwn(icons, meta.icon) ? icons[meta.icon] : icons.tag;
  return (
    <span
      className="tag zt-card-tag"
      data-style={style === "own" ? meta.style || "fill" : style}
      style={{
        "--tag-ink":
          "light-dark(" +
          readable(color, false) +
          "," +
          readable(color, true) +
          ")",
        "--tag-color": color,
      }}
    >
      {style === "dot" || (style === "own" && meta.style === "dot") ? (
        <i />
      ) : (
        <Mark size={12} />
      )}
      {tag.name}
    </span>
  );
}
export default function CardTags({ tags = [] }) {
  const app = useApp();
  const storageKey = keyForTags(app.userId, app.activeWorkspaceId);
  const raw = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return localStorage.getItem(storageKey);
      } catch {
        return null;
      }
    },
    () => null,
  );
  const prefs = useMemo(
    () => (raw ? readTags(storageKey) : defaults),
    [storageKey, raw],
  ); // raw changes on edits and storage events
  const opts = prefs.cards[app.isMobile ? "small" : "wide"];
  if (!tagsPilot || !raw)
    return tags.map((t) => (
      <span
        key={t.id || t.name}
        className="tag"
        style={
          validColor(t.color)
            ? {
                "--tag-color": t.color,
                borderColor: t.color + "55",
                color: t.color,
              }
            : undefined
        }
      >
        {validColor(t.color) && (
          <span
            style={{
              display: "inline-block",
              width: 6,
              height: 6,
              borderRadius: "50%",
              background: t.color,
              marginRight: 4,
            }}
          />
        )}
        {t.name}
      </span>
    ));
  const list = opts?.alpha
    ? [...tags].sort((a, b) => a.name.localeCompare(b.name, "cs"))
    : tags;
  const limit = opts
    ? Math.max(1, Math.min(6, Number(opts.limit) || 4))
    : list.length;
  const render = (t) => (
    <Pill
      key={t.id || t.name}
      tag={t}
      meta={prefs.meta[t.id]}
      style={opts?.style || "own"}
    />
  );
  return (
    <>
      {list.slice(0, limit).map(render)}
      {list.length > limit && (
        <details
          className="zt-card-tag-more"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
        >
          <summary aria-label={"Dalších " + (list.length - limit) + " štítků"}>
            +{list.length - limit}
          </summary>
          <div>{list.slice(limit).map(render)}</div>
        </details>
      )}
    </>
  );
}
