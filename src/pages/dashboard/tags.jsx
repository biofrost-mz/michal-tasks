import { useState } from "react";
import { Tags, Search, Check, ChevronDown, Plus } from "lucide-react";
import { palette, colors, fold } from "./catalog.mjs";
import { icons, labels } from "../tags/icons.js";
import { ink, readable } from "./colors.mjs";
export function Glyph({ tag, size = 18 }) {
  const Icon = icons[tag.icon] ?? icons.tag;
  return <Icon size={size} />;
}
export const tone = (color) => ({
  "--tone": color,
  "--day": readable(color, false),
  "--night": readable(color, true),
  "--artline": ink(color) === "#ffffff" ? "#ffffff" : "#37193499",
});

export function allTags(data) {
  const options = new Map(data.customTags.map((t) => [fold(t.name), t]));
  for (const t of data.tasks)
    for (const name of t.tags)
      if (!options.has(fold(name)))
        options.set(fold(name), { name, icon: "tag", color: palette[17] });
  return [...options.values()].map((t, i) => ({ ...t, id: String(i) }));
}
export function Chip({ data, name }) {
  const tag = data.customTags.find((t) => fold(t.name) === fold(name)) || {
    icon: "tag",
    color: palette[17],
  };
  return (
    <span className="tagChip" style={tone(tag.color)}>
      <Glyph tag={tag} />
      <span>{name}</span>
    </span>
  );
}
export function TagPicker({ data, selected, change, update }) {
  const [q, query] = useState(""),
    [color, pick] = useState(11),
    [icon, mark] = useState("tag");
  const options = allTags(data),
    term = q.replace(/^#+/, "").trim(),
    match = options.find((t) => fold(t.name) === fold(term));
  const has = (t) => selected.some((n) => fold(n) === fold(t.name));
  function toggle(t) {
    change(
      has(t)
        ? selected.filter((n) => fold(n) !== fold(t.name))
        : [...selected, t.name],
    );
  }
  async function add() {
    if (!term || match?.archived) return;
    if (match) {
      if (!has(match)) toggle(match);
    } else {
      if (
        !(await update({ newTag: { name: term, color: palette[color], icon } }))
      )
        return;
      change([...selected, term]);
    }
    query("");
  }
  const items = options.filter(
    (t) => (!t.archived || has(t)) && fold(t.name).includes(fold(term)),
  );
  return (
    <details
      className="extraFields tagPicker"
      onToggle={(e) => {
        if (e.currentTarget.open)
          e.currentTarget.scrollIntoView({ block: "nearest" });
      }}
    >
      <summary>
        <Tags />
        Štítky
        <span className="tagPreview">
          {selected.length
            ? selected
                .slice(0, 2)
                .map((name) => <Chip key={name} {...{ data, name }} />)
            : "Vybrat"}
          {selected.length > 2 && " +" + (selected.length - 2)}
        </span>
        <ChevronDown />
      </summary>
      <div className="tagSearch">
        <Search />
        <input
          aria-label="Hledat štítek"
          maxLength={40}
          placeholder="Najít nebo vytvořit štítek"
          value={q}
          onChange={(e) => query(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
        />
      </div>
      <div className="tagChoices">
        {items.map((t) => (
          <button
            type="button"
            key={t.name}
            style={tone(t.color)}
            aria-pressed={has(t)}
            onClick={() => toggle(t)}
          >
            <Glyph tag={t} />
            {t.name}
            {has(t) && <Check />}
          </button>
        ))}
      </div>
      {term && !match && (
        <div className="newTag">
          <div>
            {palette.map((c, i) => (
              <button
                type="button"
                key={c}
                aria-label={colors[i]}
                aria-pressed={color === i}
                style={{ background: c, color: ink(c) }}
                onClick={() => pick(i)}
              >
                {color === i && <Check />}
              </button>
            ))}
          </div>
          <div>
            {[
              "tag",
              "design",
              "web",
              "meeting",
              "people",
              "timer",
              "idea",
              "code",
              "coffee",
              "star",
            ].map((k) => (
              <button
                type="button"
                key={k}
                aria-label={labels[Object.keys(icons).indexOf(k)]}
                onClick={() => mark(k)}
                aria-pressed={icon === k}
              >
                <Glyph tag={{ icon: k }} />
              </button>
            ))}
          </div>
          <button type="button" onClick={add} style={tone(palette[color])}>
            <Plus /> Vytvořit „{term}“
          </button>
        </div>
      )}
    </details>
  );
}
