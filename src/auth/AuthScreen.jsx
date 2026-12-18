import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft, Check, CircleAlert, Eye, EyeOff, FolderKanban, KeyRound, Lock, Mail, MailCheck, NotebookPen, Sparkles, User, X,
} from "lucide-react";
import { DesignRoot } from "../design/DesignRoot.jsx";
import { Notice } from "../design/Feedback.jsx";
import { SegmentedControl } from "../design/Controls.jsx";
import Button from "../components/ui/Button.jsx";
import { useApp } from "../context/AppContext.jsx";
import { useToast } from "../components/Toast.jsx";
import { supabase } from "../supabase.js";
import {
  RESEND_COOLDOWN_SECONDS, authErrorMessage, authRedirectUrl, isPasswordStrongEnough, isValidEmail, normalizeEmail, passwordChecklist,
} from "./authLogic.js";
import "./auth.css";

// Přístup k účtu (etapa 7) v novém stylu: přihlášení heslem nebo odkazem,
// registrace, zapomenuté heslo, nastavení nového hesla. Chyby u pole nebo pod tlačítkem.

const FEATURES = [
  { icon: <FolderKanban size={20} strokeWidth={1.75} aria-hidden="true" />, title: "Úkoly a projekty", text: "Stavy, termíny, priority a přehled toho, co hoří." },
  { icon: <NotebookPen size={20} strokeWidth={1.75} aria-hidden="true" />, title: "Poznámky u projektů", text: "Zápisy a šablony vedle úkolů, ke kterým patří." },
  { icon: <Sparkles size={20} strokeWidth={1.75} aria-hidden="true" />, title: "Plán dne s AI", text: "Návrh, čemu se dnes věnovat, z tvých vlastních úkolů." },
];

function TextField({ id, label, icon: Icon, error, hint, inputRef, trailing, ...input }) {
  return (
    <div className="zt-field">
      <label htmlFor={id}>{label}</label>
      <div className="input-wrap ag-input">
        {Icon && <Icon size={18} strokeWidth={1.75} className="input-wrap__icon" aria-hidden="true" />}
        <input
          id={id}
          ref={inputRef}
          className="input-wrap__field"
          aria-invalid={error ? true : undefined}
          aria-describedby={[hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined}
          {...input}
        />
        {trailing}
      </div>
      {hint && <small id={`${id}-hint`}>{hint}</small>}
      {error && <small id={`${id}-error`} role="alert">{error}</small>}
    </div>
  );
}

function PasswordField({ id, label, value, onChange, error, autoComplete, inputRef, checklist = false }) {
  const [show, setShow] = useState(false);
  const rules = passwordChecklist(value);
  return (
    <div className="ag-stack-sm">
      <TextField
        id={id} label={label} icon={Lock} error={error} inputRef={inputRef}
        type={show ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        trailing={(
          <button type="button" className="ag-eye" onClick={() => setShow((v) => !v)} aria-label={show ? "Skrýt heslo" : "Zobrazit heslo"} title={show ? "Skrýt heslo" : "Zobrazit heslo"}>
            {show ? <EyeOff size={18} strokeWidth={1.75} /> : <Eye size={18} strokeWidth={1.75} />}
          </button>
        )}
      />
      {checklist && (
        <ul className="ag-rules" aria-label="Pravidla hesla">
          {rules.map((r) => (
            <li key={r.label} data-ok={r.ok || undefined}>
              {r.ok ? <Check size={14} strokeWidth={2} aria-hidden="true" /> : <X size={14} strokeWidth={2} aria-hidden="true" />}
              <span>{r.label}</span>
              <span className="ag-sr">{r.ok ? "splněno" : "nesplněno"}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function FormError({ children }) {
  if (!children) return null;
  return (
    <p className="ag-form-error" role="alert">
      <CircleAlert size={16} strokeWidth={1.75} aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

function Brand({ compact }) {
  return (
    <div className="ag-brand-head">
      <img className="ag-logo" src="/icon-192.png" width={compact ? 40 : 56} height={compact ? 40 : 56} alt="" />
      <span className="ag-word">Zentero</span>
    </div>
  );
}

export default function AuthScreen({ recovery = false, sessionKnown = true, hasSession = false, invite = false, linkError = null, onRecoveryDone }) {
  const { uiSettings, isMobile } = useApp();
  const toast = useToast();
  const [view, setView] = useState(recovery ? "reset" : linkError ? "magic" : "signin"); // signin | magic | signup | forgot | sent | reset
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [sending, setSending] = useState(false);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [sent, setSent] = useState(null); // { type: magic|signup|reset, email }
  const [resendIn, setResendIn] = useState(0);
  const refs = { email: useRef(null), password: useRef(null), name: useRef(null), newPassword: useRef(null) };
  const headingRef = useRef(null);

  useEffect(() => {
    if (resendIn <= 0) return undefined;
    const id = window.setInterval(() => setResendIn((v) => Math.max(0, v - 1)), 1000);
    return () => window.clearInterval(id);
  }, [resendIn]);

  // Po přepnutí pohledu přesunout fokus na nadpis (čtečka oznámí nový krok); ne při prvním zobrazení.
  const firstViewRef = useRef(true);
  useEffect(() => {
    if (firstViewRef.current) { firstViewRef.current = false; return; }
    headingRef.current?.focus?.({ preventScroll: true });
  }, [view]);

  const go = (next) => {
    setErrors({});
    setFormError(null);
    setView(next);
  };

  // Zobrazí chyby u polí a zaměří první z nich.
  const fail = (fieldErrors) => {
    setErrors(fieldErrors);
    const first = ["name", "email", "password", "newPassword"].find((k) => fieldErrors[k]);
    if (first) refs[first].current?.focus();
    return true;
  };

  const checkEmail = () => {
    const e = normalizeEmail(email);
    if (!e) return { e, err: "Vyplň e-mail." };
    if (!isValidEmail(e)) return { e, err: "Zadej e-mail ve tvaru jmeno@domena.cz." };
    return { e, err: null };
  };

  const run = async (fn) => {
    setFormError(null);
    setSending(true);
    try {
      await fn();
    } finally {
      setSending(false);
    }
  };

  const signIn = (ev) => {
    ev.preventDefault();
    const { e, err } = checkEmail();
    const fe = {};
    if (err) fe.email = err;
    if (!password) fe.password = "Vyplň heslo.";
    if (Object.keys(fe).length) return fail(fe);
    setErrors({});
    return run(async () => {
      const { error } = await supabase.auth.signInWithPassword({ email: e, password });
      if (error) {
        setFormError(authErrorMessage(error, "signin"));
        if (String(error.message || "").toLowerCase().includes("invalid")) refs.password.current?.select();
      }
    });
  };

  const sendMagic = (ev) => {
    ev?.preventDefault();
    const { e, err } = checkEmail();
    if (err) return fail({ email: err });
    setErrors({});
    return run(async () => {
      const { error } = await supabase.auth.signInWithOtp({
        email: e,
        // Odkaz jen pro existující účty; nový účet vzniká registrací se jménem a heslem.
        options: { emailRedirectTo: authRedirectUrl(window.location.href), shouldCreateUser: false },
      });
      if (error) { setFormError(authErrorMessage(error, "magic")); return; }
      setEmail(e);
      setSent({ type: "magic", email: e });
      setResendIn(RESEND_COOLDOWN_SECONDS);
      go("sent");
    });
  };

  const signUp = (ev) => {
    ev.preventDefault();
    const { e, err } = checkEmail();
    const fe = {};
    if (!fullName.trim()) fe.name = "Vyplň jméno.";
    if (err) fe.email = err;
    if (!password) fe.password = "Vyplň heslo.";
    else if (!isPasswordStrongEnough(password)) fe.password = "Heslo ještě nesplňuje pravidla níže.";
    if (Object.keys(fe).length) return fail(fe);
    setErrors({});
    return run(async () => {
      const { data, error } = await supabase.auth.signUp({
        email: e,
        password,
        options: { emailRedirectTo: authRedirectUrl(window.location.href), data: { display_name: fullName.trim() } },
      });
      if (error) { setFormError(authErrorMessage(error, "signup")); return; }
      // Supabase u existujícího účtu vrací úspěch bez identit (ochrana proti zjišťování účtů).
      if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setFormError("Účet s tímto e-mailem už existuje. Přihlas se, nebo si obnov heslo.");
        return;
      }
      if (data?.session) return; // potvrzení e-mailu vypnuté: rovnou přihlášen
      setEmail(e);
      setSent({ type: "signup", email: e });
      setResendIn(RESEND_COOLDOWN_SECONDS);
      go("sent");
    });
  };

  const sendReset = (ev) => {
    ev.preventDefault();
    const { e, err } = checkEmail();
    if (err) return fail({ email: err });
    setErrors({});
    return run(async () => {
      const { error } = await supabase.auth.resetPasswordForEmail(e, { redirectTo: authRedirectUrl(window.location.href, { reset: true }) });
      // Neprozrazujeme, zda účet existuje; skutečnou chybu (limit, síť) ale ukážeme.
      if (error && (error.status === 429 || /rate|fetch|network/i.test(error.message || ""))) {
        setFormError(authErrorMessage(error, "magic"));
        return;
      }
      setEmail(e);
      setSent({ type: "reset", email: e });
      setResendIn(RESEND_COOLDOWN_SECONDS);
      go("sent");
    });
  };

  const resend = () => run(async () => {
    if (!sent || resendIn > 0) return;
    let error;
    if (sent.type === "signup") {
      ({ error } = await supabase.auth.resend({ type: "signup", email: sent.email, options: { emailRedirectTo: authRedirectUrl(window.location.href) } }));
    } else if (sent.type === "reset") {
      ({ error } = await supabase.auth.resetPasswordForEmail(sent.email, { redirectTo: authRedirectUrl(window.location.href, { reset: true }) }));
    } else {
      ({ error } = await supabase.auth.signInWithOtp({ email: sent.email, options: { emailRedirectTo: authRedirectUrl(window.location.href), shouldCreateUser: false } }));
    }
    if (error) { setFormError(authErrorMessage(error, "magic")); return; }
    setResendIn(RESEND_COOLDOWN_SECONDS);
    toast("E-mail jsme poslali znovu.", "success");
  });

  const updatePassword = (ev) => {
    ev.preventDefault();
    if (!newPassword) return fail({ newPassword: "Vyplň nové heslo." });
    if (!isPasswordStrongEnough(newPassword)) return fail({ newPassword: "Heslo ještě nesplňuje pravidla níže." });
    setErrors({});
    return run(async () => {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) { setFormError(authErrorMessage(error, "reset")); return; }
      toast("Heslo je změněné. Jsi přihlášen.", "success");
      onRecoveryDone?.();
    });
  };

  const emailField = (autoFocus = false) => (
    <TextField
      id="ag-email" label="E-mail" icon={Mail} error={errors.email} inputRef={refs.email}
      type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false}
      placeholder="jmeno@domena.cz" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus={autoFocus && !isMobile}
    />
  );

  const heading = (title, text) => (
    <header className="ag-head">
      <h1 ref={headingRef} tabIndex={-1}>{title}</h1>
      {text && <p>{text}</p>}
    </header>
  );

  const signinTabs = (
    <SegmentedControl
      label="Způsob přihlášení"
      value={view === "magic" ? "magic" : "signin"}
      onChange={(v) => go(v)}
      options={[{ value: "signin", label: "Heslem" }, { value: "magic", label: "Odkazem e-mailem" }]}
    />
  );

  let body;
  if (view === "reset") {
    const expired = sessionKnown && !hasSession;
    body = (
      <>
        {heading("Nastav nové heslo", expired ? null : "Zvol heslo, kterým se budeš přihlašovat.")}
        {!sessionKnown ? (
          <p className="ag-muted" role="status">Ověřuji odkaz z e-mailu…</p>
        ) : expired ? (
          <>
            <Notice type="warning" title="Odkaz pro obnovu hesla vypršel">Odkaz už byl použit nebo je starý. Pošli si nový.</Notice>
            <Button variant="primary" size="lg" className="ag-full" onClick={() => go("forgot")}>Poslat nový odkaz</Button>
          </>
        ) : (
          <form className="ag-stack" onSubmit={updatePassword} noValidate>
            <PasswordField id="ag-new-password" label="Nové heslo" value={newPassword} onChange={setNewPassword} error={errors.newPassword} autoComplete="new-password" inputRef={refs.newPassword} checklist />
            <FormError>{formError}</FormError>
            <Button type="submit" variant="primary" size="lg" className="ag-full" loading={sending}>{sending ? "Ukládám…" : "Uložit nové heslo"}</Button>
          </form>
        )}
      </>
    );
  } else if (view === "sent") {
    const t = sent?.type;
    body = (
      <>
        <div className="ag-sent-mark" aria-hidden="true">{t === "reset" ? <KeyRound size={24} strokeWidth={1.75} /> : <MailCheck size={24} strokeWidth={1.75} />}</div>
        {heading(
          t === "signup" ? "Potvrď e-mail" : "Zkontroluj e-mail",
          t === "signup"
            ? "Poslali jsme potvrzovací odkaz. Po jeho otevření se rovnou přihlásíš."
            : t === "reset"
              ? "Pokud k adrese existuje účet, poslali jsme odkaz pro nastavení nového hesla."
              : "Poslali jsme odkaz pro přihlášení. Otevři ho a vrátíš se sem přihlášený.",
        )}
        <p className="ag-email-chip"><Mail size={16} strokeWidth={1.75} aria-hidden="true" /> {sent?.email}</p>
        <p className="ag-muted">Nic nepřišlo? Zkontroluj složku se spamem.</p>
        <FormError>{formError}</FormError>
        <div className="ag-stack-sm">
          <Button variant="secondary" size="lg" className="ag-full" onClick={resend} disabled={resendIn > 0} loading={sending}>
            {resendIn > 0 ? `Poslat znovu za ${resendIn} s` : "Poslat znovu"}
          </Button>
          <button type="button" className="ag-link ag-center" onClick={() => go(t === "signup" ? "signup" : t === "reset" ? "forgot" : "magic")}>Použít jiný e-mail</button>
        </div>
      </>
    );
  } else if (view === "forgot") {
    body = (
      <>
        <button type="button" className="ag-back" onClick={() => go("signin")}><ArrowLeft size={18} strokeWidth={1.75} aria-hidden="true" /> Zpět na přihlášení</button>
        {heading("Zapomenuté heslo", "Pošleme ti odkaz, přes který si nastavíš nové heslo.")}
        <form className="ag-stack" onSubmit={sendReset} noValidate>
          {emailField(true)}
          <FormError>{formError}</FormError>
          <Button type="submit" variant="primary" size="lg" className="ag-full" loading={sending}>{sending ? "Odesílám…" : "Poslat odkaz"}</Button>
        </form>
      </>
    );
  } else if (view === "signup") {
    body = (
      <>
        {heading("Vytvořit účet", "Stačí jméno, e-mail a heslo. Pak potvrdíš e-mail.")}
        <form className="ag-stack" onSubmit={signUp} noValidate>
          <TextField id="ag-name" label="Jméno" icon={User} error={errors.name} inputRef={refs.name} autoComplete="name" placeholder="Jan Novák" value={fullName} onChange={(e) => setFullName(e.target.value)} />
          {emailField()}
          <PasswordField id="ag-password" label="Heslo" value={password} onChange={setPassword} error={errors.password} autoComplete="new-password" inputRef={refs.password} checklist />
          <FormError>{formError}</FormError>
          <Button type="submit" variant="primary" size="lg" className="ag-full" loading={sending}>{sending ? "Vytvářím účet…" : "Vytvořit účet"}</Button>
        </form>
        <p className="ag-switch">Už máš účet? <button type="button" className="ag-link" onClick={() => go("signin")}>Přihlásit se</button></p>
      </>
    );
  } else {
    const magic = view === "magic";
    body = (
      <>
        {heading("Přihlášení", magic ? "Pošleme ti odkaz, kterým se přihlásíš bez hesla." : "Přihlas se e-mailem a heslem.")}
        {signinTabs}
        <form className="ag-stack" onSubmit={magic ? sendMagic : signIn} noValidate>
          {emailField(true)}
          {!magic && (
            <div className="ag-stack-sm">
              <PasswordField id="ag-password" label="Heslo" value={password} onChange={setPassword} error={errors.password} autoComplete="current-password" inputRef={refs.password} />
              <button type="button" className="ag-link ag-right" onClick={() => go("forgot")}>Zapomenuté heslo?</button>
            </div>
          )}
          <FormError>{formError}</FormError>
          {formError && /nemáme účet/.test(formError) && (
            <button type="button" className="ag-link" onClick={() => go("signup")}>Vytvořit účet s tímto e-mailem</button>
          )}
          <Button type="submit" variant="primary" size="lg" className="ag-full" loading={sending}>
            {sending ? (magic ? "Odesílám…" : "Přihlašuji…") : magic ? "Poslat odkaz" : "Přihlásit se"}
          </Button>
        </form>
        <p className="ag-switch">Nemáš účet? <button type="button" className="ag-link" onClick={() => go("signup")}>Vytvořit účet</button></p>
      </>
    );
  }

  const showInvite = invite && view !== "reset";
  const showLinkError = linkError && (view === "signin" || view === "magic");

  return (
    <DesignRoot settings={uiSettings} className="ag-root">
      {!isMobile && (
        <aside className="ag-brand" aria-label="O aplikaci">
          <Brand />
          <p className="ag-claim">Úkoly, projekty a poznámky na jednom místě. Klidně, přehledně a bez šumu.</p>
          <ul className="ag-features">
            {FEATURES.map(({ icon, title, text }) => (
              <li key={title}>
                <span className="ag-feature-mark">{icon}</span>
                <span><strong>{title}</strong><span>{text}</span></span>
              </li>
            ))}
          </ul>
        </aside>
      )}
      <main className="ag-main">
        {isMobile && <Brand compact />}
        <section className="ag-card" data-view={view}>
          {showInvite && (
            <Notice type="info" title="Máš pozvánku do sdíleného prostoru">
              Přihlas se, nebo si vytvoř účet. Prostor se pak otevře sám.
            </Notice>
          )}
          {showLinkError && <Notice type="warning" title="Odkaz nefunguje">{linkError}</Notice>}
          {body}
        </section>
      </main>
    </DesignRoot>
  );
}
