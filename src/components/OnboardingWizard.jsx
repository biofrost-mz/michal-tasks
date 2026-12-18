// První spuštění (etapa 7): krátký průvodce v novém stylu. Tři kroky (prostor a vzhled,
// e-mailová upozornění, hotovo), dá se kdykoli přeskočit a vrátí se jen účtu, který ho
// ještě nedokončil (onboarded_at v profilu). Zápisy jdou přes AppContext a služby.
import React, { useRef, useState } from "react";
import { Check, Mail, Monitor, Moon, Sun } from "lucide-react";
import { DesignRoot } from "../design/DesignRoot.jsx";
import { Dialog, Switch } from "../design/Controls.jsx";
import { Notice } from "../design/Feedback.jsx";
import Button from "./ui/Button.jsx";
import { useApp } from "../context/AppContext.jsx";
import { saveNotificationPreferences } from "../services/notificationPreferencesService.js";
import "../onboarding/onboarding.css";

const THEMES = [
  { id: "system", label: "Podle zařízení", icon: <Monitor size={20} strokeWidth={1.75} aria-hidden="true" /> },
  { id: "light", label: "Světlý", icon: <Sun size={20} strokeWidth={1.75} aria-hidden="true" /> },
  { id: "dark", label: "Tmavý", icon: <Moon size={20} strokeWidth={1.75} aria-hidden="true" /> },
];

const EMAIL_ITEMS = [
  { key: "email_task_reminders", name: "Připomenutí termínů", desc: "E-mail, když se blíží termín úkolu." },
  { key: "email_daily_digest", name: "Ranní souhrn", desc: "Každé ráno přehled úkolů na den." },
];

export default function OnboardingWizard() {
  const { userId, uiSettings, updateUiSettings, renameWorkspace, workspaces, activeWorkspaceId, workspaceRole, completeOnboarding } = useApp();
  const active = workspaces.find((w) => w.id === activeWorkspaceId);
  const canRename = workspaceRole === "owner";

  const [step, setStep] = useState(1);
  const [wsName, setWsName] = useState(active?.name || "Osobní");
  const [theme, setTheme] = useState(uiSettings?.themeMode || "system");
  const [prefs, setPrefs] = useState({ email_task_reminders: true, email_daily_digest: true });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState({ name: null, emails: false });
  const nameRef = useRef(null);
  const nextRef = useRef(null);

  const skip = () => { void completeOnboarding(); };

  const pickTheme = (id) => {
    setTheme(id);
    updateUiSettings({ themeMode: id }); // náhled hned; volba se ukládá jako v Nastavení
  };

  const step1 = async (ev) => {
    ev?.preventDefault();
    setError(null);
    const name = wsName.trim();
    if (canRename && !name) { setError({ field: "name", text: "Vyplň název prostoru." }); nameRef.current?.focus(); return; }
    if (canRename && name !== (active?.name ?? "")) {
      setBusy(true);
      try {
        await renameWorkspace(name);
        setSaved((s) => ({ ...s, name }));
      } catch {
        setBusy(false);
        setError({ field: "name", text: "Název se nepodařilo uložit. Zkus to znovu, nebo pokračuj s původním." });
        return;
      }
      setBusy(false);
    }
    setStep(2);
  };

  const step2 = async () => {
    setError(null);
    setBusy(true);
    try {
      await saveNotificationPreferences(userId, prefs);
      setSaved((s) => ({ ...s, emails: true }));
      setStep(3);
    } catch {
      setError({ text: "Nastavení upozornění se nepodařilo uložit. Zkus to znovu, nebo ho nech na později v Nastavení." });
    } finally {
      setBusy(false);
    }
  };

  const titles = { 1: "Vítej v Zenteru", 2: "Upozornění e-mailem", 3: "Hotovo" };
  const progress = (
    <div className="ob-progress" aria-label={`Krok ${step} ze 3`}>
      <span>Krok {step} ze 3</span>
      <div className="ob-bar" aria-hidden="true">{[1, 2, 3].map((n) => <i key={n} data-on={n <= step || undefined} />)}</div>
    </div>
  );

  let body;
  let footer;
  if (step === 1) {
    body = (
      <form id="ob-step1" className="ob-stack" onSubmit={step1} noValidate>
        {progress}
        <p className="ob-lead">Nastavíme dvě věci a můžeš začít. Všechno půjde později změnit v Nastavení.</p>
        {canRename ? (
          <div className="zt-field">
            <label htmlFor="ob-ws">Název tvého prostoru</label>
            <div className="input-wrap">
              <input id="ob-ws" ref={nameRef} className="input-wrap__field ob-input" value={wsName} maxLength={60}
                onChange={(e) => setWsName(e.target.value)} aria-invalid={error?.field === "name" || undefined}
                aria-describedby={error?.field === "name" ? "ob-ws-error" : "ob-ws-hint"} autoComplete="off" />
            </div>
            {error?.field === "name"
              ? <small id="ob-ws-error" role="alert">{error.text}</small>
              : <small id="ob-ws-hint">Třeba „Osobní“, „Domácnost“ nebo název firmy.</small>}
          </div>
        ) : (
          <p className="ob-muted">Jsi v prostoru <strong>{active?.name || "—"}</strong>. Jeho název mění vlastník.</p>
        )}
        <fieldset className="ob-themes">
          <legend>Vzhled</legend>
          <div className="ob-theme-grid">
            {THEMES.map(({ id, label, icon }) => (
              <label key={id} className="ob-theme" data-on={theme === id || undefined}>
                <input type="radio" name="ob-theme" value={id} checked={theme === id} onChange={() => pickTheme(id)} />
                {icon}
                <span>{label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </form>
    );
    footer = (
      <>
        <Button variant="ghost" onClick={skip}>Přeskočit průvodce</Button>
        <Button ref={nextRef} type="submit" form="ob-step1" variant="primary" loading={busy}>{busy ? "Ukládám…" : "Pokračovat"}</Button>
      </>
    );
  } else if (step === 2) {
    body = (
      <div className="ob-stack">
        {progress}
        <p className="ob-lead">Mám ti posílat e-maily? Upozornění v prohlížeči zapneš v Nastavení, až je prohlížeč povolí.</p>
        <ul className="ob-switches">
          {EMAIL_ITEMS.map((item) => (
            <li key={item.key}>
              <Mail size={18} strokeWidth={1.75} aria-hidden="true" />
              <span className="ob-switch-text" id={`ob-${item.key}`}>
                <strong>{item.name}</strong>
                <span>{item.desc}</span>
              </span>
              <Switch checked={prefs[item.key]} onChange={(v) => setPrefs((p) => ({ ...p, [item.key]: v }))} aria-labelledby={`ob-${item.key}`} />
            </li>
          ))}
        </ul>
        {error && <Notice type="error" title="Neuloženo">{error.text}</Notice>}
      </div>
    );
    footer = (
      <>
        <Button variant="ghost" onClick={() => { setError(null); setStep(1); }}>Zpět</Button>
        {error && <Button variant="secondary" onClick={() => { setError(null); setStep(3); }}>Nechat na později</Button>}
        <Button variant="primary" onClick={step2} loading={busy}>{busy ? "Ukládám…" : error ? "Zkusit znovu" : "Pokračovat"}</Button>
      </>
    );
  } else {
    const name = saved.name || active?.name || "Osobní";
    body = (
      <div className="ob-stack">
        {progress}
        <div className="ob-done-mark" aria-hidden="true"><Check size={26} strokeWidth={2} /></div>
        <p className="ob-lead">Prostor <strong>{name}</strong> je připravený.</p>
        <ul className="ob-summary">
          <li><Check size={16} strokeWidth={2} aria-hidden="true" /> Vzhled: {THEMES.find((t) => t.id === theme)?.label}</li>
          <li>
            <Check size={16} strokeWidth={2} aria-hidden="true" />
            {saved.emails
              ? `E-maily: ${[prefs.email_task_reminders && "připomenutí", prefs.email_daily_digest && "ranní souhrn"].filter(Boolean).join(" a ") || "vypnuté"}`
              : "E-maily: beze změny, nastavíš je v Nastavení"}
          </li>
        </ul>
        <p className="ob-muted">Na přehledu najdeš kartu První kroky s tím, co vyzkoušet dál.</p>
      </div>
    );
    footer = <Button variant="primary" onClick={skip} className="ob-wide">Začít</Button>;
  }

  return (
    <DesignRoot settings={uiSettings} className="ob-root">
      <Dialog open onClose={skip} title={titles[step]} footer={footer} initialFocus={step === 1 && canRename ? nameRef : undefined}>
        {body}
      </Dialog>
    </DesignRoot>
  );
}
