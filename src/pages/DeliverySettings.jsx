import { useRef, useState } from "react";
import {
  Bell,
  AlarmClock,
  Sunrise,
  CalendarClock,
  Globe2,
  Smartphone,
  Mail,
  ShieldCheck,
  ChevronRight,
  EyeOff,
  RotateCcw,
  CheckCheck,
  ArrowUp,
  ShieldAlert,
} from "lucide-react";
import { DesignRoot } from "../design/DesignRoot.jsx";
import { Panel, Button } from "../components/ui/index.js";
import { Switch, Dialog } from "../design/Controls.jsx";
import { Notice } from "../design/Feedback.jsx";
import { useDelivery } from "../hooks/useDelivery.js";
import { DeliveryPreview, Hour } from "./DeliveryPreview.jsx";
import "./settingsLayout.css";
import "./delivery.css";
import PageLoading from "../components/states/PageLoading.jsx";

const phases = {
  checking: [
    "Ověřuji zařízení",
    "Kontroluji oprávnění a odběr pro tento účet.",
  ],
  configuration: [
    "Chybí nastavení push",
    "Pro tuto instalaci není nastaven veřejný klíč push.",
  ],
  unregistered: [
    "Aplikace není připojená",
    "Tento prohlížeč nemá aktivní službu pro push. Ve vývojovém režimu ji aplikace neregistruje. V nainstalované aplikaci zkus obnovit stránku.",
  ],
  unsupported: [
    "Push není dostupný",
    "Tento prohlížeč nepodporuje push. Na iPhonu otevři Zentero z plochy. E-mail můžeš používat samostatně.",
  ],
  denied: [
    "Prohlížeč blokuje push",
    "V nastavení webu povol oznámení pro Zentero a vrať se sem. Aplikace sama oprávnění změnit nemůže.",
  ],
  error: [
    "Odběr nelze ověřit",
    "Zkontroluj připojení a zkus stav ověřit znovu.",
  ],
  on: [
    "Odběr je aktivní",
    "Tento prohlížeč přijímá push pro aktuální prostor. Vypnutím odběru nezměníš předvolby účtu.",
  ],
  other: [
    "Připojeno k jinému prostoru",
    "Toto zařízení může v účtu přijímat push pro jeden prostor. Přepnutím přestane odebírat upozornění z předchozího prostoru.",
  ],
  off: [
    "Odběr je vypnutý",
    "Zapnutím připojíš tento prohlížeč k aktuálnímu prostoru. Pokud se zobrazí žádost o oprávnění, povol oznámení.",
  ],
};
const rows = [
  [
    "task_reminders",
    "Připomínky úkolů",
    "V čase zadaném u úkolu",
    AlarmClock,
    "ai",
  ],
  [
    "daily_digest",
    "Denní souhrn",
    "Přehled úkolů a termínů",
    Sunrise,
    "warning",
  ],
];

function Label({ icon, tone = "action", title, children }) {
  const Icon = icon;
  return (
    <div className="dn-label">
      <span style={{ "--dn-tone": "var(--zt-" + tone + ")" }}>
        <Icon />
      </span>
      <div>
        <strong>{title}</strong>
        {children}
      </div>
    </div>
  );
}
function Device({ push, workspace, demo }) {
  const [open, show] = useState(false);
  const [error, warn] = useState("");
  const [label, info] = phases[push.phase];
  const available = ["on", "other", "off"].includes(push.phase);
  async function toggle() {
    warn("");
    try {
      const result = await (push.subscribed
        ? push.unsubscribe()
        : push.subscribe());
      if (result === "dismissed")
        warn("Oprávnění nebylo uděleno. Odběr zůstává vypnutý.");
    } catch {
      warn("Změnu odběru se nepodařilo dokončit. Ověř stav zařízení.");
    }
  }
  return (
    <>
      <div className="dn-between">
        <Label icon={Bell} title="Push na tomto zařízení">
          <button
            className={"dn-status " + (available ? "" : "dn-warning")}
            onClick={() => show(true)}
            type="button"
          >
            {available ? <ShieldCheck /> : <ShieldAlert />}
            {label}
            <ChevronRight />
          </button>
        </Label>
        <Switch
          checked={push.subscribed}
          disabled={push.loading || !available}
          onChange={() => (push.phase === "other" ? show(true) : toggle())}
          aria-label="Push na tomto zařízení"
        />
      </div>
      {error && <Notice title={error} type="error" />}
      {open && (
        <Dialog
          open
          title="Stav zařízení"
          onClose={() => show(false)}
          footer={
            <>
              <Button variant="secondary" onClick={() => show(false)}>
                Zavřít
              </Button>
              {push.phase === "other" ? (
                <Button
                  disabled={push.loading}
                  onClick={() => {
                    show(false);
                    toggle();
                  }}
                >
                  Přepnout prostor
                </Button>
              ) : (
                !demo && (
                  <Button
                    disabled={push.loading}
                    onClick={() => {
                      warn("");
                      push.refresh();
                      show(false);
                    }}
                  >
                    Znovu ověřit
                  </Button>
                )
              )}
            </>
          }
        >
          <div className="dn-flow">
            <Label icon={Smartphone} title={label}>
              <small>{workspace}</small>
            </Label>
            <p>{info}</p>
            {demo && (
              <>
                <strong>Simulovat stav zařízení</strong>
                {["on", "off", "denied", "unsupported", "other"].map(
                  (phase) => (
                    <Button
                      key={phase}
                      variant={push.phase === phase ? "primary" : "secondary"}
                      onClick={() => {
                        push.simulate(phase);
                        show(false);
                      }}
                    >
                      {phases[phase][0]}
                    </Button>
                  ),
                )}
              </>
            )}
          </div>
        </Dialog>
      )}
    </>
  );
}

function Content({ userId, service, push, workspace }) {
  const state = useDelivery(userId, service);
  const { prefs, saving, hidden, change } = state;
  const [reset, show] = useState(false);
  const [type, setType] = useState("daily_digest");
  const [channel, setChannel] = useState("push");
  const anchor = useRef(null);
  if (state.failed)
    return (
      <Notice
        type="error"
        title="Předvolby se nepodařilo načíst."
        action={<Button onClick={state.retry}>Zkusit znovu</Button>}
      />
    );
  if (!prefs) return <PageLoading label="Načítám předvolby…" />;
  const hasDigest = prefs.email_daily_digest || prefs.push_daily_digest;
  return (
    <>
      <div className="dn-between dn-header">
        <h2>Upozornění</h2>
        <Button
          variant="ghost"
          size="sm"
          disabled={saving || state.isDefault}
          onClick={() => show(true)}
        >
          <RotateCcw />
          Výchozí
        </Button>
      </div>
      <div className="dn-layout">
        <DeliveryPreview
          {...{ anchor, prefs, type, setType, channel, setChannel }}
          hidden={hidden !== false}
          device={push.subscribed}
        />
        <div className="dn-flow">
          <Panel>
            <Device push={push} workspace={workspace} demo={!!service} />
            <div className="dn-matrix">
              <h3>Doručování</h3>
              <span>
                <Smartphone />
                Push
              </span>
              <span>
                <Mail />
                E-mail
              </span>
              {rows.map(([key, title, desc, icon, tone]) => (
                <div className="dn-delivery" key={key}>
                  <Label {...{ title, icon, tone }}>
                    <small>{desc}</small>
                  </Label>
                  {["push", "email"].map((c) => {
                    const field = c + "_" + key;
                    return (
                      <Switch
                        key={c}
                        aria-label={
                          title + " · " + (c === "push" ? "Push" : "E-mail")
                        }
                        checked={prefs[field]}
                        disabled={saving}
                        onChange={(v) => {
                          setChannel(c);
                          setType(key);
                          change({ [field]: v });
                        }}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
            <small>
              Platí pro celý účet. Push přijde jen na zařízení s aktivním
              odběrem.
            </small>
          </Panel>
          <Panel>
            <div className="dn-between">
              <Label icon={CalendarClock} tone="info" title="Čas souhrnu">
                <small>
                  <Globe2 />
                  Praha
                </small>
              </Label>
              <Hour
                label="Preferovaný čas souhrnu"
                disabled={saving || !hasDigest}
                hour={prefs.digest_hour}
                change={(v) => {
                  setType("daily_digest");
                  change({ digest_hour: v });
                }}
              />
            </div>
            <small>
              {hasDigest
                ? "Preferovanou hodinu uložíme do účtu. Čas odeslání zatím určuje server."
                : "Souhrn je vypnutý v obou kanálech."}
            </small>
          </Panel>
          <Panel>
            <div className="dn-between">
              <Label icon={EyeOff} tone="neutral" title="Skrýt obsah push">
                <small>Ve všech oznámeních Zentera v tomto prohlížeči</small>
              </Label>
              <Switch
                aria-label="Skrýt obsah push"
                disabled={hidden === null || saving}
                checked={hidden === true}
                onChange={(value) => {
                  setChannel("push");
                  change({ hidden: value });
                }}
              />
            </div>
            {state.privacyError && (
              <Notice
                type="warning"
                title="Nastavení soukromí není v tomto prohlížeči dostupné."
              />
            )}
          </Panel>
          {state.error && <Notice type="error" title={state.error} />}
          <div className="dn-saved" role="status">
            <CheckCheck />
            {saving
              ? "Ukládám…"
              : service
                ? "Testovací režim · pouze v prohlížeči"
                : "Změny se ukládají automaticky"}
            {state.undo && (
              <Button
                size="sm"
                variant="ghost"
                disabled={saving}
                onClick={() => change(state.undo)}
              >
                Vrátit obnovu
              </Button>
            )}
          </div>
          <Button
            className="dn-jump"
            variant="secondary"
            onClick={() => {
              anchor.current.focus({ preventScroll: true });
              anchor.current.scrollIntoView({ block: "start" });
            }}
          >
            Zpět na náhled
            <ArrowUp />
          </Button>
        </div>
      </div>
      {reset && (
        <Dialog
          open
          title="Obnovit výchozí nastavení?"
          onClose={() => show(false)}
          footer={
            <>
              <Button variant="secondary" onClick={() => show(false)}>
                Zrušit
              </Button>
              <Button
                onClick={() => {
                  show(false);
                  state.reset();
                }}
              >
                Obnovit
              </Button>
            </>
          }
        >
          Zapnou se oba typy upozornění pro push i e-mail a preferovaný čas se
          vrátí na 08:00. Odběr zařízení a skrytí obsahu se nezmění.
        </Dialog>
      )}
    </>
  );
}
export default function DeliverySettings({ settings, ...props }) {
  return (
    <DesignRoot settings={settings} className="dn-root">
      <Content {...props} />
    </DesignRoot>
  );
}
