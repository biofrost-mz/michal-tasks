import { IconUpload } from "../../design/IconImage.jsx";
import { DateField } from "../../design/Calendar.jsx";
import { useState, useRef } from "react";
import { Check, Trash2, Pencil, Plus } from "lucide-react";
import {
  Field,
  Select,
  SegmentedControl,
  IconButton,
} from "../../design/Controls.jsx";
import { Button } from "../../components/ui/index.js";
import { uuid4 } from "../../utils.js";
import { rules, duplicate, validColor } from "../../context/tagStudio.js";
import { useStudio, Pin, Chip, Sheet, Glyph, colorVars } from "./Elements.jsx";
import { palette, colors } from "./palette.js";
import { icons, labels } from "./icons.js";
import { ink } from "./color.js";

const swatches = [
  palette,
  [
    "#fca5a5",
    "#fdba74",
    "#fcd34d",
    "#fde047",
    "#bef264",
    "#86efac",
    "#6ee7b7",
    "#67e8f9",
    "#7dd3fc",
    "#93c5fd",
    "#a5b4fc",
    "#c4b5fd",
    "#d8b4fe",
    "#f0abfc",
    "#f9a8d4",
    "#fda4af",
    "#d6d3d1",
    "#cbd5e1",
  ],
  [
    "#991b1b",
    "#9a3412",
    "#92400e",
    "#854d0e",
    "#3f6212",
    "#166534",
    "#065f46",
    "#155e75",
    "#075985",
    "#1e40af",
    "#3730a3",
    "#5b21b6",
    "#6b21a8",
    "#86198f",
    "#9d174d",
    "#9f1239",
    "#44403c",
    "#334155",
  ],
];
export const styles = [
  { value: "fill", label: "Výplň" },
  { value: "outline", label: "Obrys" },
  { value: "dot", label: "Tečka" },
];
export function Editor({ row, initialTab }) {
  const { prefs, rows, saveTags, today, busy, app } = useStudio();
  const [name, rename] = useState(row?.name || "");
  const [color, paint] = useState(row?.color || palette[11]);
  const [meta, change] = useState({ icon: "tag", style: "fill", ...row?.meta });
  const [tab, set] = useState(initialTab || "look");
  const [pal, tint] = useState("0");
  const input = useRef(null);
  const [id] = useState(() => row?.id || uuid4());
  const taken = duplicate(rows, name, row?.id);
  const valid =
    name.trim() &&
    !taken &&
    validColor(color) &&
    (meta.rule !== "text" || meta.words?.trim());
  const update = (patch) => change({ ...meta, ...patch });
  const preview = {
    name: name.trim() || "Nový štítek",
    color: validColor(color) ? color : "#64748b",
    meta,
  };
  const commit = () => {
    if (valid && !busy) saveTags([{ ...preview, id }], !!row);
  };
  return (
    <Sheet
      title={row ? "Upravit štítek" : "Nový štítek"}
      initialFocus={initialTab ? null : input}
      action={commit}
      disabled={!valid}
    >
      <fieldset className="tg-stack" disabled={busy}>
        <div className="tg-preview">
          {["light", "dark"].map((mode) => (
            <div key={mode} style={{ colorScheme: mode }}>
              <Chip row={preview} />
            </div>
          ))}
        </div>
        <div className="tg-inline">
          <input
            className="tg-input"
            aria-label="Název štítku"
            ref={input}
            placeholder="Název štítku"
            value={name}
            onChange={(e) => rename(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) commit();
            }}
          />
          <Pin active={meta.pin} onClick={() => update({ pin: !meta.pin })} />
        </div>
        {taken && (
          <small role="alert" className="tg-danger">
            Tento název už používá jiný štítek. Zkontroluj také archiv.
          </small>
        )}
        <SegmentedControl
          label="Nastavení štítku"
          value={tab}
          onChange={set}
          options={[
            { value: "look", label: "Vzhled" },
            { value: "group", label: "Zařazení" },
            { value: "rule", label: "Pravidlo" },
            { value: "action", label: "Akce" },
          ]}
        />
        {tab === "look" && (
          <>
            <h3>Ikona a styl</h3>
            <div className="tg-icons" style={colorVars(preview.color)}>
              {Object.keys(icons).map((id, i) => (
                <button
                  key={id}
                  title={labels[i]}
                  aria-label={labels[i]}
                  aria-pressed={meta.icon === id}
                  onClick={() => update({ icon: id })}
                >
                  <Glyph name={id} />
                </button>
              ))}
            </div>
            <IconUpload value={meta.icon} reset="tag" onChange={(icon) => update({ icon })} />
            <SegmentedControl
              label="Styl"
              value={meta.style}
              options={styles}
              onChange={(style) => update({ style })}
            />
            <h3>Barva</h3>
            <SegmentedControl
              label="Paleta"
              value={pal}
              onChange={tint}
              options={["Syté", "Pastelové", "Tmavé"].map((label, i) => ({
                label,
                value: String(i),
              }))}
            />
            <div className="tg-colors">
              {swatches[pal].map((c, i) => (
                <button
                  key={c}
                  title={colors[i]}
                  aria-label={colors[i]}
                  aria-pressed={color.toLowerCase() === c}
                  onClick={() => paint(c)}
                >
                  <i style={{ background: c, color: ink(c) }}>
                    {color.toLowerCase() === c && <Check size={16} />}
                  </i>
                </button>
              ))}
            </div>
            <div className="tg-inline">
              <input
                aria-label="Vlastní barva"
                type="color"
                value={preview.color}
                onChange={(e) => paint(e.target.value)}
              />
              <input
                aria-label="Kód barvy"
                className="tg-input"
                value={color}
                onChange={(e) => paint(e.target.value)}
                maxLength={7}
              />
            </div>
            {!validColor(color) && (
              <small role="alert">Zadej šest číslic ve tvaru #123abc.</small>
            )}
          </>
        )}
        {tab === "group" && (
          <>
            <Field label="Skupina">
              <Select
                options={[
                  { value: "none", label: "Bez skupiny" },
                  ...prefs.groups.map((g) => ({ value: g.id, label: g.name })),
                ]}
                value={meta.group || "none"}
                onChange={(group) => update({ group })}
              />
            </Field>
            <Field label="Popis">
              <textarea
                rows={3}
                value={meta.description || ""}
                maxLength={500}
                onChange={(e) => update({ description: e.target.value })}
              />
            </Field>
            <Field
              label="Platnost do"
              hint="Po tomto dni se štítek přesune do místního archivu. Vazby na úkoly zůstanou."
            >
              <DateField min={today} value={meta.until} clearLabel="Bez omezení" placeholder="Bez omezení" onChange={(until) => update({ until })} />
            </Field>
          </>
        )}
        {tab === "rule" && (
          <>
            <Field label="Zobrazit také otevřené úkoly">
              <Select
                options={Object.entries(rules).map(([value, label]) => ({
                  value,
                  label,
                }))}
                value={meta.rule || "none"}
                onChange={(rule) => update({ rule })}
              />
            </Field>
            {meta.rule === "text" && (
              <Field label="Název obsahuje">
                <input
                  value={meta.words || ""}
                  onChange={(e) => update({ words: e.target.value })}
                />
              </Field>
            )}
            <small>
              Pravidlo doplňuje výsledky tady ve Štítcích. Úkolům v týmu se
              štítek přidá až po tvém potvrzení.
            </small>
          </>
        )}
        {tab === "action" && (
          <>
            <Field label="Při přiřazení po potvrzení">
              <Select
                value={meta.action || "none"}
                onChange={(action) => update({ action, actionValue: "" })}
                options={[
                  { value: "none", label: "Bez akce" },
                  { value: "priority", label: "Nastavit prioritu" },
                  { value: "assignee", label: "Přiřadit řešitele" },
                  { value: "remind", label: "Nastavit připomínku" },
                  { value: "steps", label: "Doplnit podúkoly" },
                ]}
              />
            </Field>
            {meta.action === "priority" && (
              <Field label="Priorita">
                <Select
                  value={meta.actionValue || ""}
                  placeholder="Vybrat prioritu"
                  onChange={(actionValue) => update({ actionValue })}
                  options={[
                    { value: "low", label: "Nízká" },
                    { value: "medium", label: "Střední" },
                    { value: "high", label: "Vysoká" },
                  ]}
                />
              </Field>
            )}
            {meta.action === "assignee" && (
              <Field label="Řešitel">
                <Select
                  value={meta.actionValue || ""}
                  placeholder="Vybrat člena"
                  onChange={(actionValue) => update({ actionValue })}
                  options={(app.workspaceMembers || [])
                    .filter((m) => m.role !== "viewer")
                    .map((m) => ({
                      value: m.userId,
                      label: m.displayName || m.email || m.userId,
                    }))}
                />
              </Field>
            )}
            {meta.action === "steps" && (
              <Field label="Podúkoly, každý na řádek">
                <textarea
                  rows={4}
                  value={meta.actionValue || ""}
                  onChange={(e) => update({ actionValue: e.target.value })}
                />
              </Field>
            )}
            {meta.action === "remind" && (
              <Field label="Připomenout za (dní)">
                <input
                  type="number"
                  min="1"
                  max="365"
                  value={meta.actionValue || ""}
                  onChange={(e) => update({ actionValue: e.target.value })}
                />
              </Field>
            )}
            <label className="tg-between">
              Odebrat z úkolů po vypršení platnosti
              <input
                type="checkbox"
                checked={!!meta.detach}
                onChange={(e) => update({ detach: e.target.checked })}
              />
            </label>
            <label className="tg-between">
              Odebrat z dokončených úkolů
              <input
                type="checkbox"
                checked={!!meta.finish}
                onChange={(e) => update({ finish: e.target.checked })}
              />
            </label>
            <small>
              Akce se provádí po potvrzení ve Štítcích. Zpracování platnosti je
              dostupné v Automatizacích.
            </small>
          </>
        )}
        <small>
          Název a barvu vidí tým. Ostatní volby zůstanou v tomto prohlížeči.
        </small>
      </fieldset>
    </Sheet>
  );
}
export function Groups() {
  const { prefs, local } = useStudio();
  const [name, rename] = useState("");
  const [id, edit] = useState(null);
  const [pending, remove] = useState(null);
  const [exclusive, setExclusive] = useState(false);
  const taken = duplicate(prefs.groups, name, id);
  const reset = () => {
    edit(null);
    rename("");
    remove(null);
    setExclusive(false);
  };
  const save = () => {
    if (!name.trim() || taken) return;
    const item = { id: id || uuid4(), name: name.trim(), exclusive };
    if (
      local({
        ...prefs,
        groups: id
          ? prefs.groups.map((g) => (g.id === id ? item : g))
          : [...prefs.groups, item],
      })
    )
      reset();
  };
  function erase() {
    const meta = Object.fromEntries(
      Object.entries(prefs.meta).map(([key, m]) => [
        key,
        m.group === pending.id ? { ...m, group: "none" } : m,
      ]),
    );
    if (
      local({
        ...prefs,
        meta,
        groups: prefs.groups.filter((g) => g.id !== pending.id),
      })
    )
      reset();
  }
  return (
    <Sheet
      title={pending ? "Odebrat skupinu?" : "Skupiny"}
      action={pending ? erase : null}
      danger
      label="Odebrat"
    >
      {pending ? (
        <p>
          Skupina „{pending.name}“ zmizí. Všechny její štítky zůstanou bez
          skupiny.
        </p>
      ) : (
        <>
          <small>Skupiny jsou osobní a zůstávají v tomto prohlížeči.</small>
          {prefs.groups.map((g) => (
            <div key={g.id} className="tg-inline">
              <strong className="tg-grow">{g.name}</strong>
              <IconButton
                icon={Pencil}
                label={"Upravit " + g.name}
                onClick={() => {
                  edit(g.id);
                  rename(g.name);
                  setExclusive(!!g.exclusive);
                }}
              />
              <IconButton
                icon={Trash2}
                label={"Odebrat " + g.name}
                onClick={() => remove(g)}
              />
            </div>
          ))}
          <label className="tg-between">
            Výlučná skupina
            <input
              type="checkbox"
              checked={exclusive}
              onChange={(e) => setExclusive(e.target.checked)}
            />
          </label>
          <small>
            V této sekci lze z výlučné skupiny přiřadit jen jeden štítek.
            Existující vazby se nemění.
          </small>
          <Field
            label={id ? "Název skupiny" : "Nová skupina"}
            error={taken ? "Skupina už existuje." : ""}
          >
            <input
              value={name}
              onChange={(e) => rename(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") save();
              }}
            />
          </Field>
          <Button disabled={!name.trim() || taken} onClick={save}>
            {id ? <Check /> : <Plus />}
            {id ? "Uložit" : "Přidat skupinu"}
          </Button>
          {id && (
            <Button variant="ghost" onClick={reset}>
              Zrušit úpravu
            </Button>
          )}
        </>
      )}
    </Sheet>
  );
}
