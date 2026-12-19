import { useEffect, useRef, useState } from "react";
import { Copy, Link2, RefreshCw, Search, Unlink } from "lucide-react";
import { Dialog, Field, IconButton } from "../design/Controls.jsx";
import { Notice } from "../design/Feedback.jsx";
import { Button } from "../components/ui/index.js";
import { available, fold, label, left, roles, stamp } from "../context/team.js";
import { Role, RoleOptions } from "./TeamMember.jsx";
import PageLoading from "../components/states/PageLoading.jsx";

export function useInvitations(app, allowed) {
  const [rows, set] = useState([]);
  const [status, mark] = useState("loading");
  const [version, refresh] = useState(0);
  const load = app.fetchWorkspaceInvites;
  useEffect(() => {
    if (!allowed) return;
    let active = true;
    load(true)
      .then((data) => {
        if (active) {
          set(data);
          mark("ready");
        }
      })
      .catch(() => {
        if (active) mark("failed");
      });
    return () => {
      active = false;
    };
  }, [load, allowed, version]);
  return {
    rows,
    status,
    reload: () => {
      mark("loading");
      refresh((n) => n + 1);
    },
    hide: (id) => set((old) => old.filter((i) => i.id !== id)),
  };
}
const inviteName = (inv, labels) =>
  labels[inv.id] ||
  inv.sampleName ||
  "Pozvánka · " + stamp(inv.created_at, true);
export function InviteList({ invites, labels, open, now }) {
  const [query, search] = useState("");
  const { rows, status, reload } = invites;
  const match = rows.filter((i) =>
    fold(inviteName(i, labels) + " " + roles[i.role][0]).includes(fold(query)),
  );
  return (
    <div className="tm-flow">
      <div className="tm-between">
        <label className="tm-search">
          <Search />
          <input
            type="search"
            value={query}
            aria-label="Hledat pozvánku"
            placeholder="Hledat pozvánku nebo roli"
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <IconButton
          label="Obnovit pozvánky"
          icon={RefreshCw}
          disabled={status === "loading"}
          onClick={reload}
        />
      </div>
      {status === "failed" ? (
        <Notice
          type="error"
          title="Pozvánky se nepodařilo načíst."
          action={<Button onClick={reload}>Zkusit znovu</Button>}
        />
      ) : status === "loading" ? (
        <PageLoading compact label="Načítám pozvánky…" />
      ) : !match.length ? (
        <p>
          {query
            ? "Žádná odpovídající pozvánka."
            : "Zatím tu nejsou žádné pozvánky."}
        </p>
      ) : (
        [false, true].map((expired) => {
          const list = match.filter(
            (i) => Date.parse(i.expires_at) <= now === expired,
          );
          return (
            !!list.length && (
              <div key={String(expired)}>
                <small>{expired ? "Po platnosti" : "Čekající"}</small>
                {list.map((i) => (
                  <button
                    type="button"
                    className="tm-row"
                    key={i.id}
                    onClick={() => open("invite", i)}
                  >
                    <i className={expired ? "tm-expired" : ""}>
                      {expired ? <Unlink /> : <Link2 />}
                    </i>
                    <span>
                      <strong>{inviteName(i, labels)}</strong>
                      <small
                        className={
                          !expired && Date.parse(i.expires_at) - now <= 86400000
                            ? "tm-late"
                            : ""
                        }
                      >
                        {left(i, now)}
                      </small>
                    </span>
                    <Role role={i.role} />
                  </button>
                ))}
              </div>
            )
          );
        })
      )}
    </div>
  );
}

export function InviteDialog({
  app,
  entry,
  kind,
  invites,
  now,
  close,
  labels,
  saveLabels,
  copy,
}) {
  const [role, choose] = useState(entry?.role || "member");
  const [name, rename] = useState(labels[entry?.id] || "");
  const [screen, set] = useState(kind);
  const [link, show] = useState("");
  const [busy, wait] = useState(false);
  const lock = useRef(false);
  const [error, warn] = useState("");
  const expired = entry && Date.parse(entry.expires_at) <= now;
  const options = available({ role: app.workspaceRole });
  const creator =
    entry && app.workspaceMembers.find((p) => p.userId === entry.invited_by);
  async function submit() {
    if (lock.current || !options.includes(role)) return;
    lock.current = true;
    wait(true);
    warn("");
    try {
      if (screen === "revoke") {
        await app.revokeInvite(entry.id);
        invites.hide(entry.id);
        close();
      } else {
        const url = await app.generateInviteLink(role);
        if (!url) throw Error();
        show(url);
        set("created");
        invites.reload();
      }
    } catch {
      warn(
        screen === "revoke"
          ? "Zrušení odkazu se nepodařilo ověřit. Obnov seznam a zkontroluj jeho platnost."
          : "Odkaz se nepodařilo vytvořit. Zkontroluj připojení a oprávnění.",
      );
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  return (
    <Dialog
      open
      title={
        {
          new: "Pozvat do týmu",
          invite: "Detail pozvánky",
          created: "Odkaz na pozvánku",
          revoke: "Zrušit pozvánku?",
        }[screen]
      }
      onClose={() => {
        if (!busy) close();
      }}
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={close}>
            {screen === "created" ? "Hotovo" : "Zavřít"}
          </Button>
          {screen === "new" && (
            <Button loading={busy} onClick={submit}>
              Vytvořit odkaz
            </Button>
          )}
          {screen === "created" && (
            <Button onClick={() => copy(link)}>
              <Copy />
              Kopírovat
            </Button>
          )}
          {screen === "invite" && (
            <Button
              onClick={() => {
                if (saveLabels({ ...labels, [entry.id]: name.trim() })) close();
                else warn("Název nelze uložit.");
              }}
            >
              Uložit název
            </Button>
          )}
          {screen === "revoke" && (
            <Button variant="danger" loading={busy} onClick={submit}>
              Zrušit odkaz
            </Button>
          )}
        </>
      }
    >
      <div className="tm-flow">
        {screen === "new" && (
          <>
            <p>
              Vyber roli pro nový přístup. Odkaz bude platit sedm dní a lze ho
              použít jednou.
            </p>
            <RoleOptions values={options} selected={role} onChange={choose} />
          </>
        )}
        {screen === "created" && (
          <>
            <Role role={role} />
            <p>
              {app.demo
                ? "Testovací odkaz neumožňuje přístup."
                : "Zkopíruj odkaz před zavřením. Později už ho nebude možné zobrazit."}
            </p>
            <Field label="Odkaz">
              <input readOnly value={link} onFocus={(e) => e.target.select()} />
            </Field>
          </>
        )}
        {screen === "invite" && (
          <>
            <Role role={entry.role} />
            <div>
              {creator && <p>Vytvořil(a) {label(creator)}</p>}
              <small>
                {expired ? "Platnost skončila" : "Platí do"}{" "}
                {stamp(entry.expires_at, true)}
              </small>
            </div>
            <Field
              label="Název pozvánky"
              hint="Tento název uvidíš jen v tomto prohlížeči."
            >
              <input
                value={name}
                onChange={(e) => rename(e.target.value)}
                placeholder="Například Fotky pro web"
                maxLength={70}
              />
            </Field>
            {options.includes(entry.role) && (
              <Button
                variant="secondary"
                onClick={() => set(expired ? "new" : "revoke")}
              >
                {expired ? "Vytvořit novou pozvánku" : "Zrušit pozvánku"}
              </Button>
            )}
          </>
        )}
        {screen === "revoke" && (
          <p>
            Odkaz „{inviteName(entry, labels)}“ už nepůjde použít pro vstup do
            týmu.
          </p>
        )}
        {error && <Notice type="error" title={error} />}
      </div>
    </Dialog>
  );
}
