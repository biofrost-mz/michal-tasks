import { useEffect, useMemo, useState } from "react";
import { Bot, Check, Copy, Ellipsis, KeyRound, Plus } from "lucide-react";
import { DateField } from "../design/Calendar.jsx";
import { Dialog, Field } from "../design/Controls.jsx";
import { Notice } from "../design/Feedback.jsx";
import { useToast } from "../components/Toast.jsx";
import { Button, Input, Panel } from "../components/ui/index.js";
import { supabase } from "../supabase.js";
import { uuid4 } from "../utils.js";

const SCOPE_OPTIONS = [
  { value: "workspace:read", label: "Čtení workspace, projektů a úkolů" },
  { value: "workspace:write", label: "Vytváření a úprava projektů a úkolů" },
  { value: "notes:read", label: "Čtení poznámek" },
];

const SCOPE_LABELS = Object.fromEntries(SCOPE_OPTIONS.map((o) => [o.value, o.label]));

const formatDateTime = (v) =>
  new Date(v).toLocaleString("cs-CZ", {
    day: "numeric",
    month: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

const WRITER_ROLES = new Set(["owner", "admin", "member"]);

export function getDefaultSelectedWorkspaceIds(workspaces, activeWorkspaceId) {
  const writerIds = (Array.isArray(workspaces) ? workspaces : [])
    .filter((ws) => WRITER_ROLES.has(ws?.role))
    .map((ws) => ws.id)
    .filter(Boolean);
  if (writerIds.length > 0) return writerIds;
  return activeWorkspaceId ? [activeWorkspaceId] : workspaces?.[0]?.id ? [workspaces[0].id] : [];
}

function deriveMuseEndpoint(webhookEndpoint) {
  if (!webhookEndpoint) return "";
  return webhookEndpoint.replace(/\/inbox-webhook\/?$/, "/muse-api");
}

export function MuseApiTokens({ app, webhookEndpoint }) {
  const { activeWorkspaceId, userId, demo } = app;
  const workspaces = useMemo(() => (Array.isArray(app.workspaces) ? app.workspaces : []), [app.workspaces]);
  const wsNameMap = useMemo(() => new Map(workspaces.map((w) => [w.id, w.name || "Workspace"])), [workspaces]);
  const museEndpoint = deriveMuseEndpoint(webhookEndpoint);

  const [tokens, setTokens] = useState([]);
  const [state, setState] = useState("loading");
  const [retry, setRetry] = useState(0);
  const [modal, setModal] = useState(null);
  const [name, setName] = useState("");
  const [selectedWs, setSelectedWs] = useState(() =>
    getDefaultSelectedWorkspaceIds(workspaces, activeWorkspaceId),
  );
  const [selectedScopes, setSelectedScopes] = useState(["workspace:read", "workspace:write"]);
  const [expiresAt, setExpiresAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const notify = useToast();

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        if (demo) {
          if (active) {
            setTokens([]);
            setState("ready");
          }
          return;
        }
        const { data, error: tokErr } = await supabase
          .from("user_api_tokens")
          .select("id, name, scopes, expires_at, created_at, last_used_at")
          .eq("user_id", userId)
          .eq("token_type", "api")
          .is("revoked_at", null)
          .order("created_at", { ascending: false });
        if (tokErr) throw tokErr;

        const tokenIds = (data || []).map((t) => t.id);
        let wsMap = new Map();
        if (tokenIds.length > 0) {
          const { data: links, error: linkErr } = await supabase
            .from("user_api_token_workspaces")
            .select("token_id, workspace_id")
            .in("token_id", tokenIds);
          if (linkErr) throw linkErr;
          wsMap = new Map();
          for (const link of links || []) {
            const list = wsMap.get(link.token_id) || [];
            list.push(link.workspace_id);
            wsMap.set(link.token_id, list);
          }
        }

        if (active) {
          setTokens(
            (data || []).map((t) => ({
              ...t,
              workspace_ids: wsMap.get(t.id) || [],
            })),
          );
          setState("ready");
        }
      } catch {
        if (active) setState("failed");
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [demo, userId, retry]);

  function openCreate() {
    setName("");
    setSelectedWs(getDefaultSelectedWorkspaceIds(workspaces, activeWorkspaceId));
    setSelectedScopes(["workspace:read", "workspace:write"]);
    setExpiresAt("");
    setError("");
    setModal({ create: true, title: "Nový API token (Muse)" });
  }

  function close() {
    if (busy) return;
    setModal(null);
    setError("");
  }

  function toggleWorkspace(wsId) {
    setSelectedWs((prev) => (prev.includes(wsId) ? prev.filter((id) => id !== wsId) : [...prev, wsId]));
  }

  function toggleScope(scope) {
    setSelectedScopes((prev) => (prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]));
  }

  async function copy(value) {
    try {
      await navigator.clipboard.writeText(value);
      notify("Zkopírováno", "success");
    } catch {
      setError("Kopírování se nezdařilo. Označ text a zkopíruj ho ručně.");
    }
  }

  async function submit() {
    if (busy) return;
    setError("");

    if (modal.create) {
      if (selectedWs.length === 0) {
        setError("Vyber alespoň jeden workspace.");
        return;
      }
      if (selectedScopes.length === 0) {
        setError("Vyber alespoň jedno oprávnění.");
        return;
      }
    }

    setBusy(true);
    try {
      if (modal.remove) {
        if (!demo) {
          const { error: revErr } = await supabase.rpc("revoke_user_api_token", {
            p_token_id: modal.remove.id,
          });
          if (revErr) throw revErr;
        }
        setTokens((prev) => prev.filter((t) => t.id !== modal.remove.id));
        setModal(null);
        notify("API token zrušen", "success");
      } else {
        const label = name.trim() || "Muse API";
        const expIso = expiresAt ? new Date(`${expiresAt}T23:59:59Z`).toISOString() : null;
        const { data, error: createErr } = demo
          ? {
              data: {
                id: uuid4(),
                name: label,
                token: "demo_" + uuid4(),
                scopes: selectedScopes,
                workspace_ids: selectedWs,
                expires_at: expIso,
                created_at: new Date().toISOString(),
              },
            }
          : await supabase.rpc("create_api_token", {
              p_name: label,
              p_workspace_ids: selectedWs,
              p_scopes: selectedScopes,
              p_expires_at: expIso,
            });
        if (createErr || !data?.token) throw createErr || new Error("Token nevytvořen");
        setTokens((prev) => [
          {
            id: data.id,
            name: data.name,
            scopes: data.scopes || selectedScopes,
            workspace_ids: data.workspace_ids || selectedWs,
            expires_at: data.expires_at ?? expIso,
            created_at: data.created_at,
            last_used_at: null,
          },
          ...prev,
        ]);
        setModal({ secret: data.token, title: "Nový API token" });
      }
    } catch {
      setError("Operace se nezdařila. Zkontroluj vybrané workspace, oprávnění a datum expirace.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Panel>
        <div className="sp-between">
          <h3>API tokeny pro asistenty (Muse)</h3>
          <Button size="sm" variant="ghost" disabled={state !== "ready"} onClick={openCreate}>
            <Plus />
            Nový API token
          </Button>
        </div>
        {museEndpoint && (
          <button
            type="button"
            className="sp-row"
            onClick={() => setModal({ info: true, title: "Muse API" })}
          >
            <span className="sp-icon" style={{ "--tone": "var(--zt-ai)" }}>
              <Bot />
            </span>
            <span>
              <strong>Adresa Muse API</strong>
              <small>Více workspace, hlavička x-api-key, bez mazání</small>
            </span>
            <Copy />
          </button>
        )}
        {state === "loading" ? (
          <small>Načítám API tokeny…</small>
        ) : state === "failed" ? (
          <Button variant="secondary" onClick={() => setRetry((n) => n + 1)}>
            Načíst znovu
          </Button>
        ) : tokens.length ? (
          tokens.map((t) => {
            const wsNames = (t.workspace_ids || []).map((id) => wsNameMap.get(id) || id.slice(0, 8)).join(", ");
            const scopeText = (t.scopes || []).map((s) => SCOPE_LABELS[s] || s).join(" · ");
            return (
              <button
                type="button"
                className="sp-row"
                key={t.id}
                onClick={() => setModal({ remove: t, title: "Zrušit API token?" })}
              >
                <span className="sp-icon">
                  <KeyRound />
                </span>
                <span>
                  <strong>{t.name}</strong>
                  <small>
                    {scopeText || "Bez oprávnění"}
                    {wsNames ? ` · ${wsNames}` : ""}
                  </small>
                  <small>
                    {t.last_used_at
                      ? `Použito ${formatDateTime(t.last_used_at)}`
                      : `Vytvořeno ${formatDateTime(t.created_at)}`}
                    {t.expires_at ? ` · Expiruje ${formatDateTime(t.expires_at)}` : ""}
                  </small>
                </span>
                <Ellipsis />
              </button>
            );
          })
        ) : (
          <small>Zatím nemáš žádný multi-workspace API token.</small>
        )}
      </Panel>

      {modal && (
        <Dialog
          open
          title={modal.title}
          onClose={close}
          footer={
            <>
              <Button variant="secondary" disabled={busy} onClick={close}>
                {modal.secret || modal.info ? "Zavřít" : "Zrušit"}
              </Button>
              {(modal.create || modal.remove) && (
                <Button
                  loading={busy}
                  variant={modal.remove ? "danger" : "primary"}
                  onClick={submit}
                >
                  {modal.remove ? "Zrušit token" : "Vytvořit token"}
                </Button>
              )}
            </>
          }
        >
          <div className="sp-stack">
            {demo && <small>Testovací ukázka · tokeny a adresa nejsou funkční.</small>}
            {modal.remove && (
              <>
                Token „{modal.remove.name}“ přestane okamžitě fungovat ve všech asistentech a automatizacích, které ho používají.
              </>
            )}
            {modal.create && (
              <>
                <Field
                  label="Název tokenu"
                  hint="Po vytvoření se token zobrazí jen jednou. V databázi ukládáme pouze jeho SHA-256 hash."
                >
                  <Input
                    value={name}
                    placeholder="Třeba Muse asistent"
                    maxLength={80}
                    onChange={(e) => setName(e.target.value)}
                  />
                </Field>
                <fieldset className="sp-check-group">
                  <legend>Povolené workspace</legend>
                  <div className="sp-check-list">
                    {workspaces.map((ws) => {
                      const checked = selectedWs.includes(ws.id);
                      return (
                        <label
                          key={ws.id}
                          className="sp-check-row"
                          data-checked={checked ? "true" : "false"}
                        >
                          <input
                            type="checkbox"
                            className="sp-check-input"
                            checked={checked}
                            onChange={() => toggleWorkspace(ws.id)}
                          />
                          <span className="sp-check-box" aria-hidden="true">
                            {checked && <Check />}
                          </span>
                          <span className="sp-check-text">
                            <span>{ws.name}</span>
                            {ws.role === "viewer" && <small>Pouze čtení (viewer)</small>}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
                <fieldset className="sp-check-group">
                  <legend>Oprávnění</legend>
                  <div className="sp-check-list">
                    {SCOPE_OPTIONS.map((opt) => {
                      const checked = selectedScopes.includes(opt.value);
                      return (
                        <label
                          key={opt.value}
                          className="sp-check-row"
                          data-checked={checked ? "true" : "false"}
                        >
                          <input
                            type="checkbox"
                            className="sp-check-input"
                            checked={checked}
                            onChange={() => toggleScope(opt.value)}
                          />
                          <span className="sp-check-box" aria-hidden="true">
                            {checked && <Check />}
                          </span>
                          <span className="sp-check-text">
                            <span>{opt.label}</span>
                            <small>{opt.value}</small>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
                <Field label="Expirace (volitelná, konec dne v UTC)" hint="Nech prázdné pro token bez automatického vypršení.">
                  <DateField
                    value={expiresAt}
                    label="Expirace"
                    placeholder="Bez expirace"
                    clearLabel="Odebrat expiraci"
                    onChange={setExpiresAt}
                  />
                </Field>
              </>
            )}
            {modal.secret && (
              <>
                <strong>Po zavření už token neuvidíš.</strong>
                <code>{modal.secret}</code>
                <Button onClick={() => copy(modal.secret)}>
                  <Copy />
                  Kopírovat token
                </Button>
              </>
            )}
            {modal.info && (
              <>
                <span>
                  Odesílej požadavky metodou <b>POST</b> s JSON tělem obsahujícím <b>action</b> a hlavičkou <b>x-api-key</b>.
                </span>
                <code>{museEndpoint}</code>
                <Button variant="secondary" onClick={() => copy(museEndpoint)}>
                  <Copy />
                  Kopírovat URL
                </Button>
                <small>
                  Mazání přes API není povoleno. Odebrání z workspace přístup okamžitě ukončí i pro dříve vydaný token.
                </small>
              </>
            )}
            {error && <Notice type="error" title={error} />}
          </div>
        </Dialog>
      )}
    </>
  );
}
