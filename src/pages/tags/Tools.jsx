import { useState } from "react";
import {
  Pencil,
  Trash2,
  Star,
  ChevronRight,
  Zap,
  Archive,
  Search,
} from "lucide-react";
import { Button } from "../../components/ui/index.js";
import {
  Field,
  SegmentedControl,
  IconButton,
  Switch,
} from "../../design/Controls.jsx";
import { uuid4 } from "../../utils.js";
import {
  rules,
  combination,
  duplicate,
  foldTag,
} from "../../context/tagStudio.js";
import { useStudio, Sheet, Chip, Task, Glyph, Project } from "./Elements.jsx";
import { styles } from "./Editor.jsx";
import { packs } from "./packs.js";
import { palette } from "./palette.js";
export function Library() {
  const { rows, saveTags, prefs, busy } = useStudio();
  const [pack, choose] = useState(null);
  const [selection, set] = useState([]);
  const [ids] = useState(
    () =>
      new Map(
        packs.flatMap((p) => p.items.map((item) => [item.name, uuid4()])),
      ),
  );
  const install = () => {
    const group = prefs.groups.find(
      (g) => foldTag(g.name) === foldTag(pack.name),
    ) || { id: uuid4(), name: pack.name };
    saveTags(
      selection.map(({ name, index, icon }) => ({
        id: ids.get(name),
        name,
        color: palette[index],
        meta: { group: group.id, icon },
      })),
      false,
      group,
    );
  };
  return (
    <Sheet
      title={pack?.name || "Knihovna sad"}
      action={pack && install}
      disabled={!selection.length}
      label={"Přidat štítky · " + selection.length}
    >
      {pack ? (
        <>
          <small>
            Vybrané štítky vzniknou v tomto prostoru. Skupina se uloží jen tobě.
          </small>
          {pack.items.map((item) => (
            <label key={item.name} className="tg-between">
              <Chip row={{ ...item, color: palette[item.index], meta: item }} />
              {duplicate(rows, item.name) ? (
                <small>Už existuje</small>
              ) : (
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={selection.includes(item)}
                  onChange={(e) =>
                    set(
                      e.target.checked
                        ? [...selection, item]
                        : selection.filter((i) => i !== item),
                    )
                  }
                />
              )}
            </label>
          ))}
          <Button
            disabled={busy}
            variant="secondary"
            onClick={() => choose(null)}
          >
            Zpět na sady
          </Button>
        </>
      ) : (
        <div className="tg-packs">
          {packs.map((p) => (
            <button
              key={p.name}
              style={{ "--deep": p.color, "--soft": p.light }}
              onClick={() => {
                choose(p);
                set(p.items.filter((i) => !duplicate(rows, i.name)));
              }}
            >
              <Glyph name={p.icon} size={22} />
              <strong>{p.name}</strong>
              <span>
                Nové · {p.items.filter((i) => !duplicate(rows, i.name)).length}
              </span>
            </button>
          ))}
        </div>
      )}
    </Sheet>
  );
}
const blank = { name: "", include: [], exclude: [], any: false, pin: false };
export function Combos({ initial }) {
  const { prefs, rows, local, close } = useStudio();
  const [value, set] = useState(initial || blank);
  const [side, change] = useState("include");
  const { include, exclude, pin, name, id, any } = value;
  const patch = (next) => set({ ...value, ...next });
  const items = combination(rows, value);
  const taken = duplicate(prefs.combos, name, id);
  const save = () => {
    const combo = { ...value, name: name.trim(), id: id || uuid4() };
    if (
      local({
        ...prefs,
        combos: id
          ? prefs.combos.map((c) => (c.id === id ? combo : c))
          : [...prefs.combos, combo],
      })
    )
      close();
  };
  function toggle(key) {
    const other = side === "include" ? "exclude" : "include";
    patch({
      [side]: value[side].includes(key)
        ? value[side].filter((i) => i !== key)
        : [...value[side], key],
      [other]: value[other].filter((i) => i !== key),
    });
  }
  const missing = [...include, ...exclude].some(
    (key) => !rows.some((r) => r.id === key && !r.archived),
  );
  return (
    <Sheet
      title="Kombinace"
      action={save}
      label={id ? "Uložit změny" : "Uložit kombinaci"}
      disabled={!items || !name.trim() || taken}
    >
      {!!prefs.combos.length && (
        <div className="tg-wrap">
          {prefs.combos.map((c) => (
            <Button
              size="sm"
              key={c.id}
              variant={id === c.id ? "primary" : "secondary"}
              onClick={() => set(c)}
            >
              {c.name}
            </Button>
          ))}
          <Button size="sm" variant="ghost" onClick={() => set(blank)}>
            Nová
          </Button>
        </div>
      )}
      <SegmentedControl
        label="Výběr štítků"
        options={[
          { value: "include", label: "Zahrnout · " + include.length },
          { value: "exclude", label: "Vyloučit · " + exclude.length },
        ]}
        value={side}
        onChange={change}
      />
      <div className="tg-wrap">
        {rows
          .filter((t) => !t.archived)
          .map((t) => (
            <button
              key={t.id}
              className="tg-choice"
              aria-pressed={value[side].includes(t.id)}
              onClick={() => toggle(t.id)}
            >
              <Chip row={t} />
            </button>
          ))}
      </div>
      {missing && (
        <Button
          variant="secondary"
          onClick={() => patch({ include: [], exclude: [] })}
        >
          Nedostupný štítek · Vyčistit výběr
        </Button>
      )}
      <SegmentedControl
        label="Podmínka"
        value={any ? "any" : "all"}
        onChange={(v) => patch({ any: v === "any" })}
        options={[
          { value: "all", label: "Všechny vybrané" },
          { value: "any", label: "Alespoň jeden" },
        ]}
      />
      <Field
        label="Název kombinace"
        error={taken ? "Tento název už používáš." : ""}
      >
        <input value={name} onChange={(e) => patch({ name: e.target.value })} />
      </Field>
      <Switch checked={pin} onChange={(pin) => patch({ pin })}>
        <span className="tg-inline">
          <Star size={16} /> Připnout nad seznam
        </span>
      </Switch>
      {id && (
        <Button
          variant="ghost"
          onClick={() => {
            if (
              local({
                ...prefs,
                combos: prefs.combos.filter((c) => c.id !== id),
              })
            )
              set(blank);
          }}
        >
          <Trash2 size={16} />
          Odstranit kombinaci
        </Button>
      )}
      {items ? (
        <div>
          <h3>Otevřené úkoly · {items.length}</h3>
          {items.map((t) => (
            <Task key={t.id} task={t} />
          ))}
        </div>
      ) : (
        <small>Vyber alespoň jeden štítek k zahrnutí.</small>
      )}
    </Sheet>
  );
}
export function Cards() {
  const { prefs, rows, local, close, wide } = useStudio();
  const [device, set] = useState(wide ? "wide" : "small");
  const [cards, update] = useState(prefs.cards);
  const opts = {
    style: "own",
    limit: device === "wide" ? 4 : 2,
    ...cards[device],
  };
  const change = (patch) =>
    update({ ...cards, [device]: { ...opts, ...patch } });
  const example = rows.filter((t) => !t.archived).slice(0, 7);
  if (opts.alpha) example.sort((a, b) => a.name.localeCompare(b.name, "cs"));
  return (
    <Sheet
      title="Vzhled na kartě"
      action={() => {
        if (local({ ...prefs, cards })) close();
      }}
    >
      <SegmentedControl
        label="Rozložení"
        value={device}
        onChange={set}
        options={[
          { value: "wide", label: "Počítač" },
          { value: "small", label: "Mobil" },
        ]}
      />
      <div className="tg-example tg-stack">
        <strong>Připravit návrh nového webu</strong>
        <div className="tg-wrap">
          {example.slice(0, opts.limit).map((t) => (
            <Chip row={t} key={t.id} style={opts.style} />
          ))}
          {example.length > opts.limit && "+" + (example.length - opts.limit)}
        </div>
      </div>
      <SegmentedControl
        label="Styl"
        value={opts.style}
        onChange={(style) => change({ style })}
        options={[{ value: "own", label: "Vlastní" }, ...styles]}
      />
      <Field label={"Počet viditelných štítků · " + opts.limit}>
        <input
          type="range"
          min="1"
          max="6"
          value={opts.limit}
          onChange={(e) => change({ limit: Number(e.target.value) })}
        />
      </Field>
      <Switch checked={!!opts.alpha} onChange={(alpha) => change({ alpha })}>
        Řadit abecedně
      </Switch>
      <small>
        Platí pro rozbalené úkoly v této sekci a v kombinacích na tomto
        zařízení.
      </small>
    </Sheet>
  );
}
export function Rules() {
  const { rows, show } = useStudio();
  const [term, set] = useState("");
  const filtered = rows.filter(
    (r) => !r.archived && foldTag(r.name).includes(foldTag(term)),
  );
  return (
    <Sheet title="Automatizace">
      <small>
        Vyber štítek a nastav pravidlo pro automatické zobrazení úkolů nebo
        datum archivace v tomto prohlížeči.
      </small>
      <input
        className="tg-input"
        aria-label="Hledat pravidlo"
        placeholder="Hledat štítek"
        value={term}
        onChange={(e) => set(e.target.value)}
      />
      {filtered.map((t) => (
        <button
          key={t.id}
          className="tg-between"
          onClick={() => show("edit", t, { initialTab: "rule" })}
        >
          <Chip row={t} />
          <small className="tg-inline">
            {t.meta.rule && t.meta.rule !== "none" ? (
              <Zap size={14} />
            ) : (
              <Pencil size={14} />
            )}
            {rules[t.meta.rule] || "Nastavit"}
            <ChevronRight size={14} />
          </small>
        </button>
      ))}
      {!filtered.length && <small>Žádné aktivní štítky.</small>}
    </Sheet>
  );
}
export function Assign({ row }) {
  const { app, show } = useStudio();
  const [term, set] = useState("");
  const list = app.tasks.filter(
    (t) =>
      !t.tagIds.includes(row.id) &&
      t.status !== "deleted" &&
      foldTag(t.title).includes(foldTag(term)),
  );
  return (
    <Sheet title="Přiřadit štítek">
      <Chip row={row} />
      <label className="tg-search">
        <Search size={16} />
        <input
          aria-label="Hledat úkol"
          placeholder="Hledat úkol"
          value={term}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      {list.map((t) => (
        <button
          key={t.id}
          className="tg-between"
          onClick={() => show("link", row, { task: t })}
        >
          <span>
            <strong>{t.title}</strong>
            <Project task={t} />
          </span>
          <ChevronRight size={16} />
        </button>
      ))}
      {!list.length && <small>Žádné další úkoly.</small>}
    </Sheet>
  );
}
export function Actions({ row }) {
  const { canEdit, pin, show, archive } = useStudio();
  return (
    <Sheet title={row.name}>
      <Button variant="secondary" onClick={() => pin(row)}>
        <Star />
        {row.meta.pin ? "Odebrat z oblíbených" : "Přidat do oblíbených"}
      </Button>
      {canEdit && (
        <Button variant="secondary" onClick={() => show("edit", row)}>
          <Pencil />
          Upravit štítek
        </Button>
      )}
      <Button variant="secondary" onClick={() => archive([row])}>
        <Archive />
        {row.archived ? "Vrátit z archivu" : "Archivovat u mě"}
      </Button>
      {canEdit && (
        <Button
          variant="ghost"
          className="tg-danger"
          onClick={() => show("delete", row)}
        >
          <Trash2 />
          Smazat štítek
        </Button>
      )}
    </Sheet>
  );
}
