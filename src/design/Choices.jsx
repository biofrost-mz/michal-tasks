// Stavební prvky společných typů oken: Výběr, Filtr a Akce. Vzhled je ve windows.css.
import { useState } from "react";
import { Check, ChevronRight, Search } from "lucide-react";

const fold = (text) => String(text).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

function Mark({ option: o }) {
  if (o.icon) return <span className="zt-choice-icon" style={o.color ? { color: o.color } : undefined} aria-hidden="true">{o.icon}</span>;
  if (o.dot) return <span className="zt-choice-icon" aria-hidden="true"><i className="zt-option-dot" style={{ background: o.dot }} /></span>;
  return null;
}

function moveFocus(e) {
  const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (!step && e.key !== "Home" && e.key !== "End") return;
  const items = [...e.currentTarget.querySelectorAll("[role=option]:not(:disabled)")];
  const at = items.indexOf(document.activeElement);
  const next = e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : Math.min(items.length - 1, Math.max(0, at + step));
  e.preventDefault();
  items[next]?.focus();
}

/**
 * Seznam možností. Jedna volba: value je hodnota a onChange dostane novou.
 * Více voleb (multi): value je pole a onChange dostane přepnutou hodnotu.
 * options: { value, label, icon | dot, color, hint, disabled }
 */
export function ChoiceList({ label, options, value, onChange, multi = false, tiles = false, search, disabled = false, empty = "Nic neodpovídá hledání." }) {
  const [query, setQuery] = useState("");
  const needle = fold(query.trim());
  const shown = needle ? options.filter((o) => o.keepOnSearch || fold(o.label).includes(needle)) : options;
  const isOn = (o) => (multi ? value.includes(o.value) : value === o.value);
  return (
    <>
      {search && (
        <label className="zt-search">
          <Search aria-hidden="true" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={search} aria-label={search} autoComplete="off" />
        </label>
      )}
      <div className={tiles ? "zt-tiles" : "zt-choices"} role="listbox" aria-label={label} aria-multiselectable={multi || undefined}
        data-multi={multi || undefined} onKeyDown={moveFocus}>
        {shown.map((o) => (
          <button type="button" role="option" className="zt-choice" key={o.value ?? ""} aria-selected={isOn(o)}
            disabled={disabled || o.disabled} onClick={() => onChange(o.value)}>
            <Mark option={o} />
            <span className="zt-choice-label">{o.label}</span>
            {o.hint && <small>{o.hint}</small>}
            <span className="zt-choice-check" aria-hidden="true"><Check /></span>
          </button>
        ))}
        {!shown.length && <p className="zt-choices-empty">{empty}</p>}
      </div>
    </>
  );
}

export const ChoiceTiles = (props) => <ChoiceList tiles {...props} />;

// Řádek, který otevře další stránku okna a ukazuje, co je vybrané.
export function PickerRow({ icon: Icon, children, empty, ...props }) {
  return (
    <button type="button" className="zt-picker" data-empty={empty || undefined} {...props}>
      {Icon && <Icon aria-hidden="true" />}
      <span>{children}</span>
      <ChevronRight aria-hidden="true" />
    </button>
  );
}

function Action({ label, icon: Icon, tone, danger, more, ...props }) {
  return (
    <button type="button" className="zt-choice" data-danger={danger || undefined} {...props}>
      {Icon && <span className="zt-choice-icon" style={tone ? { color: tone } : undefined} aria-hidden="true"><Icon /></span>}
      <span className="zt-choice-label">{label}</span>
      {more && <ChevronRight className="zt-choice-more" aria-hidden="true" />}
    </button>
  );
}

// Akce: { label, icon, tone, more, danger, onClick }. Prázdné položky přeskočí, mazání dá zvlášť dolů.
export function ActionList({ actions }) {
  const list = actions.filter(Boolean);
  return [list.filter((a) => !a.danger), list.filter((a) => a.danger)].map((group, i) => group.length > 0 && (
    <div className="zt-choices zt-actionlist" key={i}>
      {group.map((a) => <Action key={a.label} {...a} />)}
    </div>
  ));
}
