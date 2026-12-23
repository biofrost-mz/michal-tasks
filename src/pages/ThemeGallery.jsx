import { uuid4 } from "../utils.js";
import { useState, useRef } from "react";
import {
  Check,
  ChevronDown,
  Copy,
  Ellipsis,
  Pencil,
  Plus,
  Trash2,
  Undo2,
} from "lucide-react";
import { Button, Input, Panel } from "../components/ui/index.js";
import { Dialog, Field } from "../design/Controls.jsx";
import {
  themes,
  themeNames,
  preset,
  matchesTheme,
  visualSettings,
  validateName,
} from "../design/themeOptions.js";
import { fonts } from "../design/theme.js";
import Landscape from "./ThemeLandscape.jsx";

const fontLabels = { ...fonts, original: "Satoshi" };
const modes = { dark: "Tmavý", light: "Světlý", system: "Systém" };

function ThemeSummary({ theme, colors }) {
  const { name, values } = theme;
  const color =
    values.accent === "custom" ? values.customHex : colors[values.accent];
  return (
    <>
      <span
        className="ap-chip"
        data-choice={values.font}
        style={{ "--chip-color": color }}
        aria-hidden="true"
      >
        Aa
      </span>
      <span className="ap-summary">
        <b>{name}</b>
        <small>
          {modes[values.themeMode]} · {fontLabels[values.font]} · {values.size}{" "}
          %
        </small>
      </span>
    </>
  );
}

function Manager({ entry, library, close, commit, colors, busy, error }) {
  const [action, choose] = useState(entry.id ? "manage" : "create");
  const [name, rename] = useState(entry.id ? entry.name : "");
  const deleting = action === "remove";
  const duplicate = action === "duplicate";
  const title = name.trim().normalize("NFC");
  const invalid = validateName(name, library, duplicate ? null : entry.id);
  const inputRef = useRef(null);
  const cancel = useRef(null);
  function confirm(e) {
    e.preventDefault();
    if (!invalid && !busy && (action !== "manage" || title !== entry.name))
      commit(action, title);
  }
  return (
    <Dialog
      open
      onClose={() => {
        if (!busy) close();
      }}
      title={
        deleting
          ? "Smazat motiv?"
          : duplicate
            ? "Duplikovat motiv"
            : entry.id
              ? "Správa motivu"
              : "Nový motiv"
      }
      initialFocus={entry.id ? cancel : inputRef}
      footer={
        <>
          <Button
            ref={cancel}
            variant="secondary"
            disabled={busy}
            onClick={close}
          >
            Zrušit
          </Button>
          {deleting ? (
            <Button
              variant="danger"
              loading={busy}
              onClick={() => commit("remove")}
            >
              Smazat motiv
            </Button>
          ) : (
            <Button
              form="ap-theme-name"
              type="submit"
              disabled={
                !!invalid || (action === "manage" && title === entry.name)
              }
              loading={busy}
            >
              {action === "manage" ? "Přejmenovat" : "Uložit motiv"}
            </Button>
          )}
        </>
      }
    >
      <div className="ap-manager">
        <div className="ap-entry">
          <ThemeSummary theme={entry} colors={colors} />
        </div>
        {deleting ? (
          <p>Motiv zmizí z galerie. Aktuální vzhled zůstane stejný.</p>
        ) : (
          <form id="ap-theme-name" onSubmit={confirm}>
            <Field
              label="Název motivu"
              error={name && invalid}
              hint={
                action === "create"
                  ? "Uloží se pouze do galerie. Pro použití v aplikaci pak zvol Uložit."
                  : null
              }
            >
              <Input
                ref={inputRef}
                value={name}
                onChange={(e) => rename(e.target.value)}
                placeholder="Třeba Večerní klid"
                maxLength={48}
                autoComplete="off"
                disabled={busy}
              />
            </Field>
          </form>
        )}
        {action === "manage" && (
          <div className="ap-manage-actions">
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => commit("edit")}
            >
              <Pencil />
              Upravit vzhled
            </Button>
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => {
                choose("duplicate");
                rename(entry.name.slice(0, 39) + " – kopie");
                inputRef.current.focus();
                inputRef.current.select();
              }}
            >
              <Copy />
              Duplikovat
            </Button>
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => {
                choose("remove");
                cancel.current.focus();
              }}
            >
              <Trash2 />
              Smazat
            </Button>
          </div>
        )}
        {error && <span role="alert">{error}</span>}
      </div>
    </Dialog>
  );
}

export default function ThemeGallery({
  value,
  apply,
  colors,
  library,
  save,
  editing,
  edit,
  invalid,
  busy,
}) {
  const [expanded, expand] = useState(false);
  const [dialog, open] = useState(null);
  const [pending, setPending] = useState(false);
  const [previous, backup] = useState(null);
  const [error, warn] = useState("");
  const [selection, select] = useState(null);
  const saving = useRef(false);
  const own =
    selection !== "preset" &&
    (library.find((t) => t.id === selection && matchesTheme(value, t.values)) ??
      library.find((t) => matchesTheme(value, t.values)));
  const active = Object.keys(themes).find((name) =>
    matchesTheme(value, preset(name)),
  );
  const visible = expanded ? library : library.slice(0, 3);
  if (own && !visible.includes(own)) visible[2] = own;
  function show(entry) {
    warn("");
    open(entry ? { entry, library } : null);
  }
  async function store(next, base, message) {
    if (saving.current) return;
    saving.current = true;
    setPending(true);
    warn("");
    try {
      const result = await save({ themes: next }, { themes: base });
      if (!result.ok) {
        warn(
          result.reason === "conflict"
            ? "Galerie se mezitím změnila. Zavři úpravu a zkontroluj nové motivy."
            : "Změna se neuložila. Zkus to znovu.",
        );
        return;
      }
      backup(message ? { library: base, expected: next, message } : null);
      show(null);
      return true;
    } finally {
      setPending(false);
      saving.current = false;
    }
  }
  async function commit(action, name) {
    const { entry, library: base } = dialog;
    if (action === "edit") {
      show(null);
      edit({ ...entry, base, original: value });
      select(entry.id);
      apply(entry.values);
      return;
    }
    if (action === "remove")
      return store(
        base.filter((t) => t.id !== entry.id),
        base,
        "Motiv smazán",
      );
    if (action === "manage")
      return store(
        base.map((t) => (t.id === entry.id ? { ...t, name } : t)),
        base,
        "Motiv přejmenován",
      );
    const id = uuid4();
    if (
      await store(
        [{ id, name, values: entry.values }, ...base],
        base,
        "Motiv uložen",
      )
    )
      select(id);
  }
  async function update() {
    const next = editing.base.map((t) =>
      t.id === editing.id ? { ...t, values: visualSettings(value) } : t,
    );
    if (await store(next, editing.base, "Motiv aktualizován")) edit(null);
  }
  function cancel() {
    apply(editing.original);
    edit(null);
    warn("");
  }
  return (
    <Panel className="ap-gallery">
      {editing ? (
        <div className="ap-editing">
          <small>Úprava motivu</small>
          <strong>{editing.name}</strong>
          <div className="ap-row">
            <Button variant="secondary" disabled={pending} onClick={cancel}>
              Zrušit úpravu
            </Button>
            <Button
              loading={pending}
              disabled={invalid || matchesTheme(value, editing.values)}
              onClick={update}
            >
              Uložit motiv
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div className="ap-row">
            <strong>Motivy</strong>
            <small>{own?.name ?? themeNames[active] ?? "Vlastní kombinace"}</small>
          </div>
          <div className="ap-themes">
            {Object.keys(themes).map((name) => (
              <button
                type="button"
                key={name}
                aria-pressed={!own && active === name}
                onClick={() => {
                  select("preset");
                  apply(preset(name));
                }}
              >
                <span>
                  <Landscape name={name} />
                  <i>
                    <Check />
                  </i>
                </span>
                {themeNames[name]}
              </button>
            ))}
            <button
              type="button"
              aria-label="Uložit jako nový motiv"
              disabled={invalid}
              onClick={() =>
                show({
                  name: "Aktuální návrh",
                  values: visualSettings(value),
                  id: null,
                })
              }
            >
              <span>
                <Plus />
              </span>
              Nový motiv
            </button>
          </div>
          {!!library.length && (
            <div className="ap-library">
              <div className="ap-row">
                <strong>Moje motivy · {library.length}</strong>
                {library.length > 3 && (
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-expanded={expanded}
                    onClick={() => expand(!expanded)}
                  >
                    {expanded ? "Sbalit" : "Zobrazit vše"}
                    <ChevronDown />
                  </Button>
                )}
              </div>
              {visible.map((t) => (
                <div key={t.id} className="ap-row ap-saved">
                  <button
                    type="button"
                    className="ap-entry"
                    aria-pressed={own === t}
                    aria-label={t.name}
                    title={t.name}
                    onClick={() => {
                      select(t.id);
                      apply(t.values);
                    }}
                  >
                    <ThemeSummary theme={t} colors={colors} />
                    {own === t && <Check />}
                  </button>
                  <Button
                    variant="ghost"
                    aria-label={"Upravit motiv " + t.name}
                    aria-haspopup="dialog"
                    disabled={pending}
                    onClick={() => show(t)}
                  >
                    <Ellipsis />
                  </Button>
                </div>
              ))}
            </div>
          )}
          {previous && (
            <div className="ap-row ap-undo" role="status">
              <small>{previous.message}</small>
              <Button
                variant="ghost"
                disabled={pending || busy}
                onClick={() => store(previous.library, previous.expected, null)}
              >
                <Undo2 />
                Vrátit
              </Button>
            </div>
          )}
        </>
      )}
      {error && !dialog && <span role="alert">{error}</span>}
      {dialog && (
        <Manager
          entry={dialog.entry}
          library={dialog.library}
          commit={commit}
          colors={colors}
          busy={pending}
          error={error}
          close={() => show(null)}
        />
      )}
    </Panel>
  );
}
