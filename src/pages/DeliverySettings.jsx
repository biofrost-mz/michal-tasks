import { useState } from "react";
import {
  Bell,
  AlarmClock,
  Sunrise,
  Smartphone,
  Mail,
  ShieldCheck,
  ChevronRight,
  EyeOff,
  RotateCcw,
  CheckCheck,
  ShieldAlert,
} from "lucide-react";
import { DesignRoot } from "../design/DesignRoot.jsx";
import { Panel, Button } from "../components/ui/index.js";
import { Switch, Dialog, Select } from "../design/Controls.jsx";
import { Notice } from "../design/Feedback.jsx";
import { useDelivery } from "../hooks/useDelivery.js";
import { DeliveryPreview } from "./DeliveryPreview.jsx";
import "./settingsLayout.css";
import "./delivery.css";
import PageLoading from "../components/states/PageLoading.jsx";

const HOURS = Array.from({ length: 24 }, (_, h) => ({ value: String(h), label: `${h}:00` }));
const phases = {
  checking: [
    "Ověřuji zařízení",
    "Chvilku to trvá.",
  ],
  configuration: [
    "Chybí nastavení push",
    "Oznámení na serveru nejsou nastavená. E-mail funguje dál.",
  ],
  unregistered: [
    "Aplikace není připojená",
    "Zavři aplikaci, otevři ji znovu a zkus to ještě jednou.",
  ],
  unsupported: [
    "Push není dostupný",
    "Na iPhonu otevři Zentero z ikony na ploše. E-mail funguje i bez toho.",
  ],
  denied: [
    "Prohlížeč blokuje push",
    "Povol oznámení pro Zentero v nastavení telefonu nebo prohlížeče a vrať se sem.",
  ],
  error: [
    "Odběr nelze ověřit",
    "Zkontroluj připojení a zkus to znovu.",
  ],
  on: [
    "Odběr je aktivní",
    "Oznámení z tohoto prostoru chodí na tohle zařízení.",
  ],
  other: [
    "Připojeno k jinému prostoru",
    "Zařízení dostává oznámení vždy z jednoho prostoru. Přepnutím přestanou chodit z toho předchozího.",
  ],
  off: [
    "Odběr je vypnutý",
    "Zapni přepínač a povol oznámení, až se na ně zařízení zeptá.",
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
        warn("Oznámení zůstala nepovolená");
    } catch {
      warn("Odběr se nepodařilo změnit");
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
  if (state.failed)
    return (
      <Notice
        type="error"
        title="Upozornění se nepodařilo načíst"
        action={<Button onClick={state.retry}>Zkusit znovu</Button>}
      />
    );
  if (!prefs) return <PageLoading label="Načítám předvolby…" />;
  return (
    <>
      <div className="dn-between dn-header ws-head">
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
          {...{ prefs, type, setType, channel, setChannel }}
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
            {/* Sloupec přidává migrace 20261223120000; bez ní server čas souhrnu nerespektuje. */}
            {"digest_email_sent_on" in prefs && (prefs.push_daily_digest || prefs.email_daily_digest) && (
              <div className="dn-between">
                <Label icon={AlarmClock} tone="warning" title="Čas souhrnu" />
                <Select
                  aria-label="Čas souhrnu"
                  value={String(prefs.digest_hour)}
                  options={HOURS}
                  disabled={saving}
                  onChange={(hour) => {
                    setType("daily_digest");
                    change({ digest_hour: Number(hour) });
                  }}
                />
              </div>
            )}
          </Panel>
          <Panel>
            <div className="dn-between">
              <Label icon={EyeOff} tone="neutral" title="Skrýt obsah push">
                <small>Na zamčené obrazovce bez názvů</small>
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
                title="Tenhle prohlížeč skrytí obsahu neumí"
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
                : "Ukládá se samo"}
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
          Připomínky i denní souhrn se zapnou v pushi i e-mailu.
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
