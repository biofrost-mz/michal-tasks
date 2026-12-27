import { IconImage } from "../../design/IconImage.jsx";
import { isIconImage } from "../../design/iconImage.js";
import { palette, fold } from "./catalog.mjs";
import { icons } from "../tags/icons.js";
import { ink, readable } from "./colors.mjs";
export function Glyph({ tag, size = 18 }) {
  if (isIconImage(tag.icon)) return <IconImage value={tag.icon} size={size} />;
  const Icon = Object.hasOwn(icons, tag.icon) ? icons[tag.icon] : icons.tag;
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
