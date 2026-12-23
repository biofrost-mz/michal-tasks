import { useState, useEffect, useRef } from "react";
import {
  CalendarDays,
  Check,
  ChevronRight,
  Eye,
  KeyRound,
  LogOut,
  RotateCcw,
  Shield,
  SquarePen,
} from "lucide-react";
import { DesignRoot } from "../design/DesignRoot.jsx";
import { Dialog, Field, Select, Switch } from "../design/Controls.jsx";
import { FeedbackProvider, Notice } from "../design/Feedback.jsx";
import { LoadingState } from "../design/States.jsx";
import { useToast } from "../components/Toast.jsx";
import { Button, Input, Panel } from "../components/ui/index.js";
import {
  backgrounds,
  states,
  days,
  defaults,
  validHours,
  hours,
  readLocal,
  saveLocal,
  preferences,
  equal,
  effective,
  keyFor,
  expiry,
  timeLabel,
} from "../context/profilePreferences.js";
import { Banner } from "./ProfileArt.jsx";
import ProfileCard, { Portrait, Status } from "./ProfileCard.jsx";
import "./settingsLayout.css";
import "./profile.css";

function Row({ icon, label, hint, onClick, tone = "action", disabled }) {
  const Icon = icon;
  return (
    <button
      type="button"
      className="pf-row"
      data-tone={tone}
      onClick={onClick}
      disabled={disabled}
    >
      <span>
        <Icon />
      </span>
      <span>
        {label}
        {hint && <small>{hint}</small>}
      </span>
      <ChevronRight />
    </button>
  );
}

const privacy = [
  ["shareMail", "E-mail"],
  ["shareTime", "Pracovní doba"],
  ["shareStatus", "Dostupnost a vzkaz"],
];
function Options({ type, profile, close, apply }) {
  const [p, set] = useState(profile);
  const schedule = type === "hours";
  const valid = validHours(p);
  function toggle(i) {
    set({
      ...p,
      days: p.days.includes(i)
        ? p.days.filter((d) => d !== i)
        : [...p.days, i].sort(),
    });
  }
  return (
    <Dialog
      open
      title={schedule ? "Pracovní doba" : "Údaje v náhledu"}
      onClose={close}
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Zrušit
          </Button>
          <Button
            disabled={!valid}
            onClick={() =>
              apply(
                schedule
                  ? { days: p.days, from: p.from, to: p.to }
                  : Object.fromEntries(privacy.map(([key]) => [key, p[key]])),
              )
            }
          >
            Použít
          </Button>
        </>
      }
    >
      {schedule ? (
        <div className="pf-stack">
          <strong>Pracovní dny</strong>
          <div className="pf-days">
            {days.map((day, i) => (
              <button
                type="button"
                key={day}
                aria-label={day}
                aria-pressed={p.days.includes(i)}
                onClick={() => toggle(i)}
              >
                {day.slice(0, 2)}
              </button>
            ))}
          </div>
          <div className="pf-pair">
            {[
              ["from", "Začátek"],
              ["to", "Konec"],
            ].map(([key, label]) => (
              <Field key={key} label={label}>
                <Input
                  type="time"
                  value={p[key]}
                  onChange={(e) => set({ ...p, [key]: e.target.value })}
                />
              </Field>
            ))}
          </div>
          {!valid && (
            <span role="alert">
              {!p.days.length
                ? "Vyber alespoň jeden den."
                : "Začátek musí být dříve než konec."}
            </span>
          )}
          <small>
            Platí pro vizitku v tomto prohlížeči. Kalendář a termíny zůstanou
            stejné.
          </small>
        </div>
      ) : (
        <div className="pf-stack">
          {privacy.map(([key, label]) => (
            <Switch
              key={key}
              checked={p[key]}
              onChange={(checked) => set({ ...p, [key]: checked })}
            >
              {label}
            </Switch>
          ))}
          <small>
            Výběr upraví jen tvůj náhled. Nemění přístup členů prostoru k údajům
            účtu.
          </small>
        </div>
      )}
    </Dialog>
  );
}

function AccountAction({ action, close, account, dirty }) {
  const logout = action === "logout";
  const [pending, wait] = useState(false);
  const [failed, fail] = useState(false);
  const toast = useToast();
  const cancel = useRef(null);
  async function submit() {
    if (pending) return;
    wait(true);
    fail(false);
    try {
      if (!account.demo)
        await (logout ? account.logout() : account.resetPassword());
      toast(
        account.demo
          ? "Ukázka dokončena. Účet zůstal beze změny."
          : logout
            ? "Odhlášeno."
            : "Odkaz pro obnovu hesla byl odeslán.",
        "success",
      );
      close();
    } catch {
      fail(true);
    } finally {
      wait(false);
    }
  }
  return (
    <Dialog
      open
      title={logout ? "Odhlásit se?" : "Obnovit heslo"}
      initialFocus={cancel}
      onClose={() => {
        if (!pending) close();
      }}
      footer={
        <>
          <Button
            ref={cancel}
            variant="secondary"
            disabled={pending}
            onClick={close}
          >
            Zrušit
          </Button>
          <Button
            variant={logout ? "danger" : "primary"}
            loading={pending}
            onClick={submit}
          >
            {logout ? "Odhlásit" : "Odeslat odkaz"}
          </Button>
        </>
      }
    >
      <div className="pf-stack">
        {account.demo
          ? "Testovací profil pouze ukáže tento krok. Žádná zpráva se neodešle."
          : logout
            ? "Ukončíš přihlášení k Zenteru."
            : "Odkaz pro změnu hesla pošleme na " + account.email + "."}
        {logout && dirty && !account.demo && (
          <strong>Neuložené úpravy profilu se zahodí.</strong>
        )}
        {failed && (
          <Notice type="error" title="Akce se nezdařila">
            Zkontroluj připojení a zkus to znovu.
          </Notice>
        )}
      </div>
    </Dialog>
  );
}
const durations = [
  ["none", "Bez omezení"],
  ["30", "30 minut"],
  ["60", "1 hodina"],
  ["120", "2 hodiny"],
  ["day", "Do půlnoci"],
].map(([value, label]) => ({ value, label }));

function Editor({ account, storageKey, initial }) {
  const { name, email, workspace, role, onDirty, demo, admin } = account;
  const [stored, store] = useState(initial);
  const [draft, set] = useState({});
  const [choice, choose] = useState("keep");
  const [modal, open] = useState("");
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  const [now, tick] = useState(Date.now);
  const toast = useToast();
  const close = () => open("");
  const base = effective(stored ?? defaults, now);
  const p = { ...base, name, ...draft };
  if (choice !== "keep") p.until = expiry(choice, now);
  const localDirty = !equal(preferences(p), base);
  const nameDirty = p.name.trim() !== name.trim();
  const dirty = localDirty || nameDirty;
  const invalid =
    !p.name.trim() && (nameDirty || (Object.hasOwn(draft, "name") && !!p.name));
  const visible = privacy.filter(([key]) => p[key]).length;
  const card = { profile: p, email, role, workspace };
  const failureRef = useRef(null);
  useEffect(() => {
    if (error) failureRef.current?.scrollIntoView({ block: "center" });
  }, [error]);
  const deadline = stored?.until;
  useEffect(() => {
    if (!deadline) return;
    const refresh = () => tick(Date.now());
    const timer = setTimeout(
      refresh,
      Math.min(2147483647, Math.max(0, deadline - Date.now() + 1)),
    );
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [deadline]);
  useEffect(() => {
    onDirty?.(dirty || invalid);
    if (!dirty && !invalid) return;
    const prevent = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", prevent);
    return () => {
      onDirty?.(false);
      window.removeEventListener("beforeunload", prevent);
    };
  }, [dirty, invalid, onDirty]);
  function patch(values) {
    set((prev) => ({ ...prev, ...values }));
    warn("");
  }
  function changeDuration(value) {
    // Preserve the text when extending a status that was about to expire.
    if (value !== "keep" && p.until)
      set((prev) => ({ status: p.status, note: p.note, ...prev }));
    choose(value);
    tick(Date.now());
    warn("");
  }
  function discard() {
    set({});
    choose("keep");
    warn("");
    tick(Date.now());
  }
  async function reload() {
    const fresh = await readLocal(storageKey);
    if (fresh) {
      store(fresh);
      if (stored) discard();
      else warn("");
    } else warn("read");
  }
  async function save(e) {
    e.preventDefault();
    if (invalid || !dirty || busy || error === "conflict") return;
    wait(true);
    warn("");
    const time = Date.now();
    const next = preferences({
      ...p,
      until: choice === "keep" ? p.until : expiry(choice, time),
    });
    try {
      if (nameDirty) await account.saveName(p.name.trim());
      if (localDirty) {
        const result = await saveLocal(storageKey, stored, next);
        if (result !== "ok") {
          warn(
            result === "conflict"
              ? "conflict"
              : nameDirty
                ? "partial"
                : "write",
          );
          return;
        }
        store(next);
      }
      discard();
      toast(demo ? "Testovací profil uložen" : "Profil uložen", "success");
    } catch {
      warn("name");
    } finally {
      wait(false);
    }
  }
  const errors = {
    name: "Jméno se nepodařilo uložit do účtu. Zkus to znovu.",
    read: "Předvolby nelze načíst.",
    partial: "Jméno je uložené v účtu. Úpravy vizitky se nepodařilo uložit.",
    write: "Vizitku se nepodařilo uložit. Zkontroluj místní úložiště.",
    conflict:
      "Vizitka se mezitím změnila v jiné kartě. Načtením zahodíš zdejší návrh a uvidíš poslední uložené údaje.",
  };
  const lengthOptions =
    p.until && choice === "keep"
      ? [{ value: "keep", label: "Do " + timeLabel(p.until) }, ...durations]
      : durations;
  return (
    <>
      <form className="pf-layout" onSubmit={save}>
        <div className="pf-spread pf-heading ws-head">
          <h2>Můj profil</h2>
          <Button
            variant="ghost"
            size="sm"
            disabled={busy || !stored}
            onClick={() => {
              patch({ ...defaults, name: name || p.name });
              changeDuration("none");
            }}
          >
            <RotateCcw />
            Výchozí profil
          </Button>
        </div>
        <div className="pf-left">
          <Panel className="pf-basics">
            <div className="pf-spread">
              <strong>Profilový obrázek</strong>
              <small>{p.art === 7 ? "Iniciály" : "Ilustrace"}</small>
            </div>
            <div className="pf-faces">
              {Array.from({ length: 8 }, (_, art) => (
                <button
                  key={art}
                  type="button"
                  disabled={busy || !stored}
                  aria-pressed={p.art === art}
                  aria-label={art === 7 ? "Iniciály" : "Ilustrace " + (art + 1)}
                  onClick={() => patch({ art })}
                >
                  <Portrait art={art} name={p.name} />
                </button>
              ))}
            </div>
            <div className="pf-pair">
              <Field
                label="Zobrazované jméno"
                error={invalid ? "Doplň jméno." : null}
              >
                <Input
                  disabled={busy}
                  autoComplete="name"
                  maxLength={100}
                  value={p.name}
                  onChange={(e) => patch({ name: e.target.value })}
                  placeholder="Tvoje jméno"
                />
              </Field>
              <Field label="Pozice v týmu">
                <Input
                  disabled={busy || !stored}
                  maxLength={64}
                  value={p.title}
                  onChange={(e) => patch({ title: e.target.value })}
                  placeholder="Třeba designér"
                />
              </Field>
            </div>
            <div className="pf-spread">
              <strong>Pozadí profilu</strong>
              <small>{backgrounds[p.theme]}</small>
            </div>
            <div className="pf-themes">
              {backgrounds.map((label, theme) => (
                <button
                  key={label}
                  type="button"
                  disabled={busy || !stored}
                  aria-label={label}
                  aria-pressed={p.theme === theme}
                  onClick={() => patch({ theme })}
                >
                  <Banner theme={theme} tiny />
                  {p.theme === theme && <Check />}
                </button>
              ))}
            </div>
          </Panel>
          <Panel className="pf-availability">
            <fieldset className="pf-stack" disabled={busy || !stored}>
              <div className="pf-spread">
                <strong>Dostupnost</strong>
                <small>{workspace}</small>
              </div>
              <div className="pf-statuses">
                {states.map((label, status) => (
                  <button
                    type="button"
                    key={label}
                    aria-pressed={p.status === status}
                    onClick={() => {
                      patch({ status });
                      changeDuration(["none", "60", "30", "day"][status]);
                    }}
                  >
                    <Status code={status} />
                  </button>
                ))}
              </div>
              <Input
                aria-label="Krátký vzkaz"
                placeholder="Krátký vzkaz"
                suffix={<SquarePen />}
                maxLength={120}
                value={p.note}
                onChange={(e) => {
                  patch({ note: e.target.value });
                }}
              />
              <Field label="Platnost stavu a vzkazu">
                <Select
                  value={choice === "keep" && !p.until ? "none" : choice}
                  onChange={changeDuration}
                  options={lengthOptions}
                />
              </Field>
              <Row
                icon={CalendarDays}
                label="Pracovní doba"
                hint={hours(p)}
                onClick={() => open("hours")}
              />
            </fieldset>
          </Panel>
        </div>
        <div className="pf-right">
          <div className="pf-preview">
            <ProfileCard {...card} />
          </div>
          <Panel className="pf-account">
            <strong>Účet a vizitka</strong>
            <Row
              icon={Eye}
              disabled={busy || !stored}
              label="Údaje v náhledu"
              hint={visible === 3 ? "Všechny údaje" : visible + " ze 3 údajů"}
              onClick={() => open("visibility")}
            />
            {admin && (
              <Row
                icon={Shield}
                label="Administrace systému"
                disabled={busy}
                onClick={admin}
              />
            )}
            <Row
              icon={KeyRound}
              tone="info"
              label="Obnovit heslo"
              hint={email}
              onClick={() => open("password")}
              disabled={busy || !email}
            />
            <Row
              icon={LogOut}
              tone="danger"
              label="Odhlásit se"
              onClick={() => open("logout")}
              disabled={busy}
            />
          </Panel>
        </div>{" "}
        <small className="pf-info">
          {demo
            ? "Testovací profil · změny jen v tomto prohlížeči."
            : "Jméno uvidí členové tvých prostorů. Ostatní úpravy vizitky zůstanou v tomto prohlížeči pro tento prostor."}
        </small>
        {(!stored || error) && (
          <div ref={failureRef} className="pf-error">
            <Notice
              type="error"
              title={
                !stored
                  ? "Místní vizitku nelze načíst. Jméno a účet můžeš dál spravovat."
                  : errors[error]
              }
              action={
                (!stored || error === "conflict") && (
                  <Button variant="secondary" onClick={reload}>
                    Načíst znovu
                  </Button>
                )
              }
            />
          </div>
        )}
        {(dirty || invalid) && (
          <div className="pf-actions pf-spread">
            <Button variant="secondary" onClick={discard} disabled={busy}>
              Zrušit
            </Button>
            <Button
              variant="ghost"
              className="pf-quick"
              onClick={() => open("preview")}
            >
              <Eye />
              Náhled
            </Button>
            <Button
              type="submit"
              disabled={invalid || error === "conflict"}
              loading={busy}
            >
              Uložit
            </Button>
          </div>
        )}
      </form>
      {["hours", "visibility"].includes(modal) && (
        <Options
          type={modal}
          profile={p}
          close={close}
          apply={(v) => {
            patch(v);
            close();
          }}
        />
      )}
      {["password", "logout"].includes(modal) && (
        <AccountAction
          account={account}
          action={modal}
          dirty={dirty}
          close={close}
        />
      )}
      {modal === "preview" && (
        <Dialog open title="Náhled" onClose={close}>
          <ProfileCard {...card} />
        </Dialog>
      )}
    </>
  );
}

export default function ProfileSettings(account) {
  const [initial, load] = useState();
  const storageKey = keyFor(account.userId, account.workspaceId);
  useEffect(() => {
    let active = true;
    readLocal(storageKey).then((result) => {
      if (active) load(result);
    });
    return () => {
      active = false;
    };
  }, [storageKey]);
  return (
    <DesignRoot settings={account.settings} className="pf-root">
      <FeedbackProvider>
        {initial === undefined ? (
          <LoadingState />
        ) : (
          <Editor account={account} storageKey={storageKey} initial={initial} />
        )}
      </FeedbackProvider>
    </DesignRoot>
  );
}
