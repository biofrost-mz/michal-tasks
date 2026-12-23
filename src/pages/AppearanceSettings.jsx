import { useState, useRef, useEffect, useId } from "react";
import {
  ArrowUp,
  Check,
  CircleCheck,
  Circle,
  Layers,
  Monitor,
  Moon,
  RotateCcw,
  Sun,
  Blend,
  Waves,
  Star,
  Palette,
  Type,
  PanelsTopLeft,
  Pipette,
  Hash,
} from "lucide-react";
import { DesignBoundary } from "../design/DesignRoot.jsx";
import {
  Switch,
  SegmentedControl,
  Field,
  Select,
} from "../design/Controls.jsx";
import { FeedbackProvider, Notice } from "../design/Feedback.jsx";
import { LoadingState, SectionError } from "../design/States.jsx";
import { useToast } from "../components/Toast.jsx";
import { Button, Badge, Panel } from "../components/ui/index.js";
import { forest, appearanceOf, sameAppearance } from "../context/appearance.js";
import { accents, fonts } from "../design/theme.js";
import { loadSatoshi } from "../design/satoshi.js";
import ThemeGallery from "./ThemeGallery.jsx";
import {
  patterns,
  materials,
  backgrounds,
  isHex,
} from "../design/themeOptions.js";
import DockSample from "../shell/DockSample.jsx";
import "./appearance.css";
import "./gallery.css";

const modes = [
  ["light", "Světlý", Sun],
  ["dark", "Tmavý", Moon],
  ["system", "Systém", Monitor],
];
const swatches = {
  green: "#00954c",
  emerald: "#12b794",
  sky: "#2397de",
  violet: "#9054df",
  rose: "#e44972",
  amber: "#e99425",
  yellow: "#ffda32",
  peach: "#fa7d62",
  mono: "#24272c",
  slate: "#6e7c91",
};
const colorNames = {
  ...accents,
  sky: accents.blue,
  peach: "Meruňková",
  mono: "Černobílá",
  custom: "Vlastní",
};
const toOptions = (items) =>
  Object.entries(items).map(([value, label]) => ({ value, label }));
const categories = [
  {
    value: "colors",
    label: (
      <b>
        <Palette />
        Barvy
      </b>
    ),
  },
  {
    value: "font",
    label: (
      <b>
        <Type />
        Písmo
      </b>
    ),
  },
  {
    value: "surface",
    label: (
      <b>
        <PanelsTopLeft />
        Povrch
      </b>
    ),
  },
];
function Slider({ label, value, min = 0, max = 100, onChange }) {
  return (
    <label className="ap-slider">
      <span className="ap-row">
        <strong>{label}</strong>
        <small>{value} %</small>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step="5"
        aria-label={label}
        aria-valuetext={value + " %"}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}
const fontOptions = { ...fonts, original: "Satoshi" };
const spacing = [
  { value: "comfortable", label: "Pohodlné" },
  { value: "compact", label: "Kompaktní" },
];
const views = [
  { value: "detail", label: "Detail" },
  { value: "list", label: "Seznam" },
];

function Choices({ name, value, options, onChange, type, caption }) {
  const id = useId();
  return (
    <div
      className={"ap-choices ap-" + type}
      role="radiogroup"
      aria-label={name}
    >
      <div className="ap-row">
        <strong>{name}</strong>
        {caption && <small>{caption}</small>}
      </div>
      <div className="ap-options">
        {options.map((option) => {
          const [key, label, Icon] = option;
          return (
            <label key={key} title={label} data-choice={key}>
              <input
                type="radio"
                name={id}
                aria-label={label}
                value={key}
                checked={value === key}
                onChange={() => onChange(key)}
              />
              {type === "modes" && (
                <>
                  <span className="ap-screen" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                  <b>
                    <Icon />
                    {label}
                  </b>
                </>
              )}
              {type === "colors" && (
                <span
                  className="ap-color"
                  style={{ background: swatches[key] }}
                >
                  {value === key && (
                    <Check
                      color={
                        ["yellow", "amber", "emerald"].includes(key)
                          ? "#12291e"
                          : "#fff"
                      }
                    />
                  )}
                </span>
              )}
              {type === "patterns" && (
                <>
                  <span
                    className="ap-pattern"
                    aria-hidden="true"
                    data-ui-pattern={key}
                  />
                  {label}
                </>
              )}
              {type === "fonts" && (
                <>
                  <b>Aa</b>
                  <span>{label}</span>
                </>
              )}
            </label>
          );
        })}
      </div>
    </div>
  );
}

const steps = [
  "Sepsat hlavní sdělení",
  "Vybrat titulní fotografii",
  "Doladit mobilní verzi",
];
function Preview() {
  const [view, setView] = useState("detail");
  const [favorite, star] = useState(true);
  const [done, setDone] = useState([true, false, false]);
  const count = done.filter(Boolean).length;
  const complete = count === steps.length;
  return (
    <aside className="ap-preview" data-view={view} aria-label="Živý náhled">
      <div className="ap-row ap-preview-title">
        <strong>
          <i />
          Živý náhled
        </strong>
        <SegmentedControl
          label="Zobrazení náhledu"
          value={view}
          options={views}
          onChange={setView}
        />
      </div>
      <div className="ap-sample">
        <div className="ap-row ap-project">
          <b>
            <Layers />
            Studio Forma
          </b>
          <button
            type="button"
            aria-label="Oblíbený úkol v náhledu"
            aria-pressed={favorite}
            onClick={() => star(!favorite)}
          >
            <Star fill={favorite ? "currentColor" : "none"} />
          </button>
        </div>
        {view === "detail" ? (
          <>
            <h3>
              Připravit návrh <br />
              nového webu
            </h3>
            <div className="ap-badges">
              <Badge tone={complete ? "success" : "info"}>
                {complete ? (
                  <CircleCheck />
                ) : (
                  <svg viewBox="0 0 20 20" aria-hidden="true">
                    <circle
                      cx="10"
                      cy="10"
                      r="8"
                      fill="none"
                      stroke="currentColor"
                    />
                    <path d="M10 5a5 5 0 0 1 0 10Z" fill="currentColor" />
                  </svg>
                )}
                {complete ? "Hotovo" : "Rozpracováno"}
              </Badge>
              <Badge tone="error">
                <ArrowUp />
                Vysoká
              </Badge>
            </div>
          </>
        ) : (
          <h3>Úkoly projektu</h3>
        )}
        <div className="ap-steps">
          <div className="ap-row">
            <b>{view === "detail" ? "Podúkoly" : "Úkoly"}</b>
            <small>
              {count} / {steps.length}
            </small>
          </div>
          <div className="ap-track">
            <i style={{ width: (count / steps.length) * 100 + "%" }} />
          </div>
          {steps.map((step, i) => (
            <button
              type="button"
              key={step}
              role="checkbox"
              aria-checked={done[i]}
              onClick={() =>
                setDone((items) => items.map((v, j) => (j === i ? !v : v)))
              }
            >
              {done[i] ? <CircleCheck /> : <Circle />}
              <span>{step}</span>
              {view === "list" && <small>{["Včera", "Dnes", "Pá"][i]}</small>}
            </button>
          ))}
        </div>
        <div className="ap-row ap-foot">
          <small>{Math.round((count / steps.length) * 100)} % hotovo</small>
          <Button
            onClick={() =>
              setDone(complete ? [true, false, false] : steps.map(() => true))
            }
          >
            {complete ? <RotateCcw /> : <Check />}
            {complete ? "Obnovit" : "Dokončit"}
          </Button>
        </div>
      </div>
    </aside>
  );
}

function Editor({
  value,
  change,
  dirty,
  cancel,
  busy,
  failure,
  submit,
  library,
  saveGallery,
  editing,
  edit,
  hex,
  setHex,
}) {
  const [tab, open] = useState("colors");
  const invalid = hex !== null && !isHex(hex);
  function apply(patch) {
    setHex(null);
    change({ ...value, ...patch });
  }
  function custom(text) {
    setHex(text);
    if (isHex(text))
      change({ ...value, accent: "custom", customHex: text.toLowerCase() });
  }
  const toast = useToast();
  const actions = useRef(null);
  useEffect(() => {
    if (failure) actions.current?.scrollIntoView?.({ block: "nearest" });
  }, [failure]);
  // Ukázka písma Satoshi ve výběru.
  useEffect(() => {
    if (tab === "font") loadSatoshi();
  }, [tab]);
  const colorLabel = colorNames[value.accent];
  const field = (key) => (v) => change({ ...value, [key]: v });
  async function save(e) {
    e.preventDefault();
    if (!invalid && !editing && (await submit()))
      toast("Vzhled uložen", "success");
  }
  return (
    <div className="ap-layout">
      <div className="ap-row ap-heading ws-head">
        <h2>Vzhled</h2>
        <Button
          variant="ghost"
          size="sm"
          onClick={() =>
            apply({
              ...forest,
              reducedMotion: value.reducedMotion,
              reducedTransparency: value.reducedTransparency,
              navBadges: value.navBadges,
            })
          }
          disabled={
            busy ||
            (!invalid &&
              sameAppearance(value, {
                ...forest,
                reducedMotion: value.reducedMotion,
                reducedTransparency: value.reducedTransparency,
                navBadges: value.navBadges,
              }))
          }
        >
          <RotateCcw />
          Výchozí vzhled
        </Button>
      </div>
      <Preview />
      <div className="ap-config">
        <ThemeGallery
          value={value}
          apply={apply}
          colors={swatches}
          library={library}
          save={saveGallery}
          editing={editing}
          edit={edit}
          invalid={invalid}
          busy={busy}
        />
        <form onSubmit={save} className="ap-form">
          <fieldset disabled={busy}>
            <Panel className="ap-group">
              <SegmentedControl
                label="Úpravy motivu"
                options={categories}
                value={tab}
                onChange={open}
              />
              {tab === "colors" && (
                <>
                  <Choices
                    name="Režim"
                    type="modes"
                    value={value.themeMode}
                    options={modes}
                    onChange={field("themeMode")}
                  />
                  <Choices
                    name="Barva zvýraznění"
                    type="colors"
                    value={value.accent}
                    caption={colorLabel}
                    options={Object.keys(swatches).map((key) => [
                      key,
                      colorNames[key],
                    ])}
                    onChange={(accent) => apply({ accent })}
                  />
                  <div className="ap-custom">
                    <button
                      type="button"
                      aria-pressed={value.accent === "custom"}
                      onClick={() => custom(value.customHex)}
                    >
                      <i style={{ background: value.customHex }} />
                      Vlastní barva
                    </button>
                    <label className="ap-pick">
                      <Pipette />
                      <input
                        type="color"
                        aria-label="Vybrat vlastní barvu"
                        value={value.customHex}
                        onChange={(e) => custom(e.target.value)}
                      />
                    </label>
                    <input
                      className="ap-hex"
                      type="text"
                      maxLength={7}
                      aria-label="Barva HEX"
                      aria-invalid={invalid}
                      aria-describedby={invalid ? "hex-error" : undefined}
                      value={hex ?? value.customHex}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => custom(e.target.value.trim())}
                      onBlur={() => {
                        if (hex && isHex(hex)) setHex(null);
                      }}
                    />
                  </div>
                  {value.accent === "custom" && !invalid && (
                    <small>
                      Odstín textu a tlačítek se přizpůsobí kontrastu pozadí.
                    </small>
                  )}
                  <Field label="Pozadí">
                    <Select
                      options={toOptions(backgrounds)}
                      value={value.background}
                      onChange={field("background")}
                    />
                  </Field>
                </>
              )}
              {invalid && (
                <span role="alert" id="hex-error">
                  V části Barvy zadej kód ve tvaru #12AB34.
                </span>
              )}
              {tab === "font" && (
                <>
                  <Choices
                    name="Písmo"
                    type="fonts"
                    value={value.font}
                    options={Object.entries(fontOptions)}
                    onChange={field("font")}
                  />
                  <div className="ap-spacing">
                    <strong>Rozestupy</strong>
                    <SegmentedControl
                      label="Rozestupy"
                      value={value.density}
                      options={spacing}
                      onChange={field("density")}
                    />
                  </div>
                  <Slider
                    label="Velikost textu úkolů"
                    min={90}
                    max={125}
                    value={value.size}
                    onChange={field("size")}
                  />
                </>
              )}
              {tab === "surface" && (
                <>
                  <Choices
                    name="Vzor záhlaví"
                    value={value.pattern}
                    options={Object.entries(patterns)}
                    type="patterns"
                    onChange={field("pattern")}
                  />
                  {value.pattern !== "none" && (
                    <Slider
                      label="Intenzita vzoru"
                      value={value.intensity}
                      onChange={field("intensity")}
                    />
                  )}
                </>
              )}
            </Panel>
            <div className="ap-dock" role="group" aria-label="Spodní lišta">
              <Panel className="ap-group">
                <div className="ap-row">
                  <strong>Spodní lišta</strong>
                  <small>Na telefonu</small>
                </div>
                <DockSample
                  material={value.reducedTransparency ? "plain" : value.material}
                  badges={value.navBadges}
                />
                <SegmentedControl
                  label="Materiál"
                  options={toOptions(materials)}
                  value={value.material}
                  onChange={field("material")}
                />
                {value.material !== "plain" && value.reducedTransparency && (
                  <small>
                    Průhlednost je vypnutá, lišta zůstane plná.
                  </small>
                )}
                {!editing && (
                  <Switch
                    checked={value.navBadges}
                    onChange={field("navBadges")}
                  >
                    <b>
                      <Hash />
                      Zobrazovat číslovky
                    </b>
                  </Switch>
                )}
              </Panel>
            </div>
            {!editing && (
              <Panel className="ap-effects" padding="0">
                <Switch
                  checked={value.reducedMotion}
                  onChange={field("reducedMotion")}
                >
                  <b>
                    <Waves />
                    Omezit animace
                  </b>
                </Switch>
                <Switch
                  checked={value.reducedTransparency}
                  onChange={field("reducedTransparency")}
                >
                  <b>
                    <Blend />
                    Omezit průhlednost
                  </b>
                </Switch>
              </Panel>
            )}
          </fieldset>
          {!editing && (
            <>
              {failure && (
                <Notice
                  type="error"
                  title={
                    failure === "conflict"
                      ? "Vzhled se mezitím změnil"
                      : "Vzhled se neuložil"
                  }
                >
                  {failure === "conflict"
                    ? "Zrušit načte novější nastavení. Přepsat použije tvůj návrh."
                    : "Návrh zůstal v editoru. Zkontroluj, zda má prohlížeč povolené místní úložiště."}
                </Notice>
              )}
              <div ref={actions} className="ap-row ap-save">
                <Button
                  className="ap-jump"
                  variant="ghost"
                  onClick={() =>
                    actions.current
                      .closest(".ap-layout")
                      .querySelector(".ap-preview")
                      .scrollIntoView({ block: "center" })
                  }
                >
                  Náhled
                </Button>
                <Button
                  variant="secondary"
                  disabled={(!dirty && !invalid) || busy}
                  onClick={cancel}
                >
                  Zrušit
                </Button>
                <Button
                  type="submit"
                  disabled={!dirty || invalid}
                  loading={busy}
                >
                  {busy
                    ? "Ukládám…"
                    : failure === "conflict"
                      ? "Přepsat"
                      : failure
                        ? "Zkusit znovu"
                        : "Uložit"}
                </Button>
              </div>
              <small role="status" className="ap-note">
                {dirty
                  ? "Změny zatím vidíš jen v náhledu."
                  : "Nastavení platí v tomto prohlížeči."}
              </small>
            </>
          )}
        </form>
      </div>
    </div>
  );
}

export default function AppearanceSettings({
  preferences,
  onDirty,
  enabled = true,
  fallback = null,
}) {
  const { uiSettings, saveAppearance, settingsStatus, reloadSettings } =
    preferences;
  const [draft, setDraft] = useState(null);
  const [editing, edit] = useState(null);
  const [hex, setHex] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const saving = useRef(false);
  const stored = appearanceOf(uiSettings);
  const current = draft?.value ?? stored;
  const dirty = !sameAppearance(current, stored);
  const conflict = dirty && !sameAppearance(draft.base, stored);
  const pending = dirty || !!editing || (hex !== null && !isHex(hex));
  function change(value) {
    setError(null);
    setDraft(
      sameAppearance(value, stored)
        ? null
        : { base: draft?.base ?? stored, value },
    );
  }
  useEffect(() => {
    onDirty?.(pending);
    if (!pending) return;
    function warn(e) {
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      onDirty?.(false);
    };
  }, [pending, onDirty]);
  async function submit() {
    if (!dirty || saving.current) return false;
    saving.current = true;
    setBusy(true);
    try {
      const result = await saveAppearance(current, stored);
      if (!result.ok) {
        setError(result.reason);
        return false;
      }
      setDraft(null);
      setError(null);
      return true;
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  return (
    <DesignBoundary
      enabled={enabled}
      fallback={fallback}
      settings={current}
      className="ap-root"
    >
      <FeedbackProvider>
        {settingsStatus === "loading" ? (
          <LoadingState />
        ) : settingsStatus === "error" ? (
          <SectionError
            message="Předvolby nelze přečíst. Původní nastavení zůstalo beze změny."
            retry={reloadSettings}
          />
        ) : (
          <Editor
            value={current}
            change={change}
            dirty={dirty}
            cancel={() => {
              setHex(null);
              change(stored);
            }}
            library={uiSettings.themes}
            saveGallery={saveAppearance}
            editing={editing}
            edit={edit}
            hex={hex}
            setHex={setHex}
            busy={busy}
            failure={conflict ? "conflict" : error}
            submit={submit}
          />
        )}
      </FeedbackProvider>
    </DesignBoundary>
  );
}
