import { useEffect, useMemo, useState } from "react";
import {
  ChevronRight,
  Copy,
  Download,
  Ellipsis,
  Eye,
  History,
  Layers,
  Plus,
  KeyRound,
  Webhook,
} from "lucide-react";
import { Dialog, Field, SegmentedControl } from "../design/Controls.jsx";
import { Notice } from "../design/Feedback.jsx";
import { useToast } from "../components/Toast.jsx";
import { Button, Input, Panel } from "../components/ui/index.js";
import { spaceExport, downloadExport } from "../services/spaceExport.js";
import { supabase } from "../supabase.js";
import { Pick } from "./SpaceEditor.jsx";
import { keyFor } from "../context/workspacePreferences.js";
import { uuid4 } from "../utils.js";
import { MuseApiTokens } from "./MuseApiTokens.jsx";

export function Row({
  label,
  hint,
  icon,
  color = "action",
  onClick,
  children,
  disabled,
}) {
  const Icon = icon;
  return (
    <button
      type="button"
      className="sp-row"
      disabled={disabled}
      onClick={onClick}
    >
      <span className="sp-icon" style={{ "--tone": "var(--zt-" + color + ")" }}>
        <Icon />
      </span>
      <span>
        <strong>{label}</strong>
        {hint && <small>{hint}</small>}
      </span>
      {children}
      <ChevronRight />
    </button>
  );
}
const date = (v) =>
  new Date(v).toLocaleString("cs-CZ", {
    day: "numeric",
    month: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
const formats = [
  { value: "json", label: "JSON" },
  { value: "markdown", label: "Markdown" },
];
const colors = ["#5b9cff", "#23bd80", "#9e78ed", "#ffaa35", "#fc7f78"];
function historyFor(key) {
  try {
    const items = JSON.parse(localStorage.getItem(key));
    return Array.isArray(items)
      ? items
          .filter(
            (h) => typeof h?.filename === "string" && Number.isFinite(h.at),
          )
          .slice(0, 6)
      : [];
  } catch {
    return [];
  }
}
export function ExportPanel({ app, space }) {
  const key = keyFor(app.userId, space.id) + ":history";
  const [history, remember] = useState(() => historyFor(key));
  const [scope, choose] = useState("");
  const [format, setFormat] = useState("json");
  const [modal, open] = useState(null);
  const notify = useToast();
  const projects = app.projects.filter((p) => p.status !== "deleted");
  const missing = !!scope && !projects.some((p) => p.id === scope);
  const file = useMemo(
    () => spaceExport(app, space, format, scope),
    [app, space, format, scope],
  );
  const items = Object.entries(file.counts);
  const total = items.reduce((sum, [, n]) => sum + n, 0);
  function download() {
    const target = modal?.file ?? file;
    downloadExport(target);
    const updated = [
      { filename: target.filename, at: Date.now() },
      ...historyFor(key),
    ].slice(0, 6);
    remember(updated);
    try {
      localStorage.setItem(key, JSON.stringify(updated));
    } catch {
      notify("Historii nelze uložit.", "warning");
    }
    open(null);
  }
  const close = () => open(null);
  return (
    <Panel className="sp-export">
      <div className="sp-between">
        <h3>Export dat</h3>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => open({ history: true })}
        >
          <History />
          Historie
        </Button>
      </div>
      <Pick
        label="Rozsah exportu"
        items={{
          "": "Celý pracovní prostor",
          ...(missing ? { [scope]: "Projekt již není dostupný" } : {}),
          ...Object.fromEntries(projects.map((p) => [p.id, p.name])),
        }}
        value={scope}
        change={choose}
      />
      <SegmentedControl
        options={formats}
        label="Formát"
        value={format}
        onChange={setFormat}
      />
      <div className="sp-between">
        <strong>Celkem · {total}</strong>
        <small>
          {items.length === 5 ? "Všech 5 kategorií" : "3 kategorie"}
        </small>
      </div>
      <div className="sp-chart">
        {items.map(
          ([label, n], i) =>
            n > 0 && (
              <i key={label} style={{ flex: n, background: colors[i] }} />
            ),
        )}
      </div>
      <div className="sp-counts">
        {items.map(([label, n], i) => (
          <span key={label}>
            <i style={{ background: colors[i] }} />
            {label}
            <b>{n}</b>
          </span>
        ))}
      </div>
      <div className="sp-pair">
        <Button
          disabled={missing}
          variant="secondary"
          onClick={() => open({ file })}
        >
          <Eye />
          Náhled
        </Button>
        <Button disabled={missing} onClick={download}>
          <Download />
          Stáhnout
        </Button>
      </div>
      {modal && (
        <Dialog
          open
          title={modal.history ? "Historie exportu" : "Náhled exportu"}
          onClose={close}
          footer={
            <>
              <Button variant="secondary" onClick={close}>
                Zavřít
              </Button>
              {modal.file && (
                <Button disabled={missing} onClick={download}>
                  Stáhnout
                </Button>
              )}
            </>
          }
        >
          {modal.file ? (
            <>
              <small>{modal.file.filename}</small>
              <pre>{modal.file.content.slice(0, 30000)}</pre>
              {modal.file.content.length > 30000 && (
                <small>
                  Náhled zobrazuje prvních 30 000 znaků. Stažený soubor je
                  úplný.
                </small>
              )}
            </>
          ) : (
            <div className="sp-stack">
              <small>
                Poslední požadavky na stažení v tomto prohlížeči. Historie
                neobsahuje soubory.
              </small>
              {history.length
                ? history.map((h) => (
                    <div key={h.at} className="sp-between">
                      <strong>{h.filename}</strong>
                      <small>{date(h.at)}</small>
                    </div>
                  ))
                : "Zatím žádný export."}
            </div>
          )}
        </Dialog>
      )}
    </Panel>
  );
}

export function Integrations({ app, endpoint }) {
  const { activeWorkspaceId: id, userId, demo } = app;
  const [tokens, set] = useState([]);
  const [state, status] = useState("loading");
  const [modal, open] = useState(null);
  const [name, rename] = useState("");
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  const [retry, refresh] = useState(0);
  const notify = useToast();
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const { data, error } = demo
          ? { data: [] }
          : await supabase
              .from("user_api_tokens")
              .select("id, name, created_at, last_used_at")
              .eq("workspace_id", id)
              .eq("user_id", userId)
              .is("revoked_at", null)
              .order("created_at", { ascending: false });
        if (error) throw error;
        if (active) {
          set(data || []);
          status("ready");
        }
      } catch {
        if (active) status("failed");
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [demo, id, userId, retry]);
  function close() {
    open(null);
    rename("");
    warn("");
  }
  async function copy(value) {
    try {
      await navigator.clipboard.writeText(value);
      notify("Zkopírováno", "success");
    } catch {
      warn("Kopírování se nezdařilo. Označ text a zkopíruj ho ručně.");
    }
  }
  async function submit() {
    if (busy) return;
    wait(true);
    warn("");
    try {
      if (modal.remove) {
        if (!demo) {
          const { error } = await supabase
            .from("user_api_tokens")
            .update({ revoked_at: new Date().toISOString() })
            .eq("workspace_id", id)
            .eq("user_id", userId)
            .eq("id", modal.remove.id)
            .select("id")
            .single();
          if (error) throw error;
        }
        set((prev) => prev.filter((t) => t.id !== modal.remove.id));
        close();
        notify("Token zrušen", "success");
      } else {
        const label = name.trim() || "Shortcuts / Webhook";
        const { data, error } = demo
          ? {
              data: {
                id: uuid4(),
                name: label,
                created_at: new Date().toISOString(),
                token: "demo_" + uuid4(),
              },
            }
          : await supabase.rpc("create_inbox_webhook_token", {
              p_workspace_id: id,
              p_name: label,
            });
        if (error || !data?.token) throw Error();
        const { id: tokenId, name: title, created_at } = data;
        set((prev) => [{ id: tokenId, name: title, created_at }, ...prev]);
        open({ secret: data.token, title: "Nový token" });
      }
    } catch {
      warn("Operace se nezdařila. Zkus to znovu.");
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <Panel>
        <h3>Integrace</h3>
        <Row
          label="Zkratky Apple"
          hint="Přidávání úkolů z iPhonu nebo Macu"
          icon={Layers}
          color="ai"
          onClick={() =>
            open({ title: "Zkratky Apple", info: true, apple: true })
          }
        />
        <Row
          label="Inbox Webhook"
          hint="Adresa pro vlastní automatizace"
          icon={Webhook}
          color="info"
          onClick={() => open({ title: "Inbox Webhook", info: true })}
        />
      </Panel>
      <Panel>
        <div className="sp-between">
          <h3>Osobní tokeny</h3>
          <Button
            size="sm"
            variant="ghost"
            disabled={state !== "ready"}
            onClick={() => open({ create: true, title: "Nový token" })}
          >
            <Plus />
            Nový token
          </Button>
        </div>
        {state === "loading" ? (
          <small>Načítám tokeny…</small>
        ) : state === "failed" ? (
          <Button variant="secondary" onClick={() => refresh(retry + 1)}>
            Načíst znovu
          </Button>
        ) : tokens.length ? (
          tokens.map((t) => (
            <button
              type="button"
              className="sp-row"
              key={t.id}
              onClick={() => open({ remove: t, title: "Zrušit token?" })}
            >
              <span className="sp-icon">
                <KeyRound />
              </span>
              <span>
                <strong>{t.name}</strong>
                <small>
                  {t.last_used_at
                    ? "Použito " + date(t.last_used_at)
                    : "Vytvořeno " + date(t.created_at)}
                </small>
              </span>
              <Ellipsis />
            </button>
          ))
        ) : (
          <small>Zatím nemáš žádný aktivní token.</small>
        )}
      </Panel>
      <MuseApiTokens app={app} webhookEndpoint={endpoint} />
      {modal && (
        <Dialog
          open
          title={modal.title}
          onClose={() => {
            if (!busy) close();
          }}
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
            {demo && (
              <small>Testovací ukázka · tokeny a adresa nejsou funkční.</small>
            )}
            {modal.remove && (
              <>
                Token „{modal.remove.name}“ přestane fungovat ve všech zkratkách
                a automatizacích, které ho používají.
              </>
            )}
            {modal.create && (
              <Field
                label="Název tokenu"
                hint="Token umožní přidávat položky pod tvým účtem. Po vytvoření se zobrazí jen jednou."
              >
                <Input
                  value={name}
                  placeholder="Třeba iPhone"
                  maxLength={80}
                  onChange={(e) => rename(e.target.value)}
                />
              </Field>
            )}
            {modal.secret && (
              <>
                <strong>Po zavření už token neuvidíš.</strong>
                <code>{modal.secret}</code>
                <Button onClick={() => copy(modal.secret)}>
                  Kopírovat token
                </Button>
              </>
            )}
            {modal.info && (
              <>
                {modal.apple
                  ? "Ve Zkratkách přidej akci Získat obsah URL. Nastav metodu POST a tělo požadavku na JSON."
                  : "Použij metodu POST s tělem ve formátu JSON."}
                <code>{endpoint}</code>
                <Button variant="secondary" onClick={() => copy(endpoint)}>
                  <Copy />
                  Kopírovat URL
                </Button>
                <span>
                  Do hlavičky <b>x-api-key</b> vlož svůj osobní token. Do pole{" "}
                  <b>title</b> napiš název a do <b>target</b> zadej <b>quick</b>{" "}
                  pro rychlý seznam nebo <b>task</b> pro úkol.
                </span>
                <small>
                  Webhook nepoužívá místní předvolby tohoto prohlížeče.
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
