import React, { useEffect, useRef, useState } from "react";
import BootScreen from "../boot/BootScreen.jsx";
import AuthScreen from "../auth/AuthScreen.jsx";
import { cleanedAfterLogin, parseAuthUrl } from "../auth/authLogic.js";
import { supabase } from "../supabase.js";

// Vstup do aplikace (etapa 7): rozhodne mezi ověřováním přihlášení (startovací obrazovka),
// přihlašovací obrazovkou, nastavením nového hesla a aplikací. Adresu čteme hned při
// načtení modulu, dřív než ji Supabase nebo směrování přepíše.
const INITIAL = typeof window === "undefined"
  ? { reset: false, invite: null, linkError: null, next: null }
  : parseAuthUrl(window.location.href);

export default function AuthGate({ children }) {
  // undefined = přihlášení se teprve ověřuje (nezobrazovat formulář předčasně)
  const [session, setSession] = useState(undefined);
  const [recovery, setRecovery] = useState(INITIAL.reset);
  const cleanedRef = useRef(false);

  useEffect(() => {
    let active = true;
    supabase.auth.getSession()
      .then(({ data }) => { if (active) setSession(data.session ?? null); })
      .catch(() => { if (active) setSession(null); });
    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next ?? null);
      if (event === "PASSWORD_RECOVERY") setRecovery(true);
    });
    return () => {
      active = false;
      sub?.subscription?.unsubscribe?.();
    };
  }, []);

  // Po přihlášení: uklidit adresu (reset, chyby odkazu) a otevřít stránku, odkud uživatel přišel.
  useEffect(() => {
    if (!session || recovery || cleanedRef.current) return;
    cleanedRef.current = true;
    const { url, next } = cleanedAfterLogin(window.location.href);
    if (next) {
      window.history.replaceState(window.history.state, "", url.split("#")[0]);
      window.location.hash = next;
    } else if (url !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
      window.history.replaceState(window.history.state, "", url);
    }
  }, [session, recovery]);

  if (session && !recovery) return <div style={{ height: "100%" }}>{children}</div>;
  if (session === undefined && !recovery) return <BootScreen phase="auth" />;

  return (
    <AuthScreen
      recovery={recovery}
      sessionKnown={session !== undefined}
      hasSession={Boolean(session)}
      invite={Boolean(INITIAL.invite)}
      linkError={INITIAL.linkError}
      onRecoveryDone={() => setRecovery(false)}
    />
  );
}
