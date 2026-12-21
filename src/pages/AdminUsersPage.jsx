import React, { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { useToast } from "../components/Toast.jsx";
import { ArrowLeft, Ban, CheckCircle2, ChevronDown, ChevronUp, Layers, MoreHorizontal, RefreshCw, Search, ShieldCheck, Trash2, UserPlus, Users } from "lucide-react";

const ICONS = { "more-horizontal": MoreHorizontal, "user-plus": UserPlus, "check-circle": CheckCircle2, ban: Ban, "trash-2": Trash2, layers: Layers, "arrow-left": ArrowLeft, users: Users, shield: ShieldCheck, "refresh-cw": RefreshCw, search: Search, "chevron-up": ChevronUp, "chevron-down": ChevronDown };
function Icon({ name, size = 14, color = "currentColor" }) {
  const C = ICONS[name];
  return C ? <C size={size} color={color} aria-hidden="true" /> : null;
}
import {
  ASSIGNABLE_ROLES,
  ROLE_LABEL,
  addableWorkspaces,
  adminUserAction,
  listAdminUsers,
  matchesUser,
} from "../services/adminUsersService.js";

// Globální účty celé aplikace (etapa 8). Členy aktivního prostoru spravuje Tým;
// tady správce vidí všechny účty, jejich prostory a role.

function formatDate(value) {
  if (!value) return "—";
  try {
    return new Date(value).toLocaleString("cs-CZ", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
  } catch {
    return "—";
  }
}

function timeAgo(value) {
  if (!value) return "—";
  const mins = Math.floor((Date.now() - new Date(value).getTime()) / 60000);
  if (mins < 2) return "teď";
  if (mins < 60) return `${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} h`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} d`;
  return formatDate(value);
}

function Avatar({ name, email }) {
  const label = (name || email || "?")[0].toUpperCase();
  const hue = [...(name || email || "")].reduce((acc, c) => acc + c.charCodeAt(0), 0) % 360;
  return <div className="au-avatar" aria-hidden style={{ background: `hsl(${hue},50%,45%)` }}>{label}</div>;
}

function Chip({ tone, children }) {
  return <span className={`au-chip au-chip-${tone}`}>{children}</span>;
}

function ActionMenu({ user, locked, onAction }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const btn = useRef(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === "Escape") { setOpen(false); btn.current?.focus(); } };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);
  const pick = (type) => { setOpen(false); onAction(type, user); };
  const name = user.display_name || user.email;
  return (
    <div ref={ref} className="au-menu-wrap">
      <button ref={btn} type="button" className="au-icon-btn" aria-label={`Akce pro ${name}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Icon name="more-horizontal" size={16} />
      </button>
      {open && (
        <div className="au-menu" role="menu">
          <button type="button" role="menuitem" onClick={() => pick("add_to_workspace")}><Icon name="user-plus" size={14} />Přidat do prostoru</button>
          {locked ? (
            <p className="au-menu-note">{locked}</p>
          ) : (
            <>
              {user.is_banned
                ? <button type="button" role="menuitem" onClick={() => pick("enable")}><Icon name="check-circle" size={14} />Povolit účet</button>
                : <button type="button" role="menuitem" className="warn" onClick={() => pick("disable")}><Icon name="ban" size={14} />Zakázat účet</button>}
              <hr />
              <button type="button" role="menuitem" className="danger" onClick={() => pick("delete")}><Icon name="trash-2" size={14} />Smazat účet…</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function Modal({ title, children, onClose, labelledBy = "au-modal-title" }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    el?.showModal?.();
    return () => el?.open && el.close();
  }, []);
  return (
    <dialog ref={ref} className="au-modal" aria-labelledby={labelledBy}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="au-modal-panel">
        <h3 id={labelledBy}>{title}</h3>
        {children}
      </div>
    </dialog>
  );
}

function AddToWorkspaceModal({ user, workspaces, onConfirm, onClose, pending }) {
  const options = addableWorkspaces(user, workspaces);
  const [wsId, setWsId] = useState(options[0]?.id || "");
  const [role, setRole] = useState("member");
  return (
    <Modal title="Přidat do prostoru" onClose={onClose}>
      <p className="au-muted">{user.display_name || user.email}. Vlastnictví prostoru se předává v nastavení prostoru.</p>
      <label className="au-field">
        <span>Prostor</span>
        <select value={wsId} onChange={(e) => setWsId(e.target.value)} disabled={!options.length}>
          {options.length
            ? options.map((w) => <option key={w.id} value={w.id}>{w.name} · {w.member_count} členů</option>)
            : <option value="">Účet je už ve všech prostorech</option>}
        </select>
      </label>
      <label className="au-field">
        <span>Role</span>
        <select value={role} onChange={(e) => setRole(e.target.value)}>
          {ASSIGNABLE_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
        </select>
      </label>
      <div className="au-modal-actions">
        <button type="button" className="btn" onClick={onClose}>Zrušit</button>
        <button type="button" className="btn primary" disabled={!wsId || pending} onClick={() => onConfirm(wsId, role)}>Přidat</button>
      </div>
    </Modal>
  );
}

function ConfirmModal({ title, text, reasons, confirmLabel, onConfirm, onClose, pending }) {
  return (
    <Modal title={title} onClose={onClose}>
      <p className="au-muted">{text}</p>
      {reasons?.length > 0 && (
        <div className="au-reasons" role="alert">
          <strong>Akci nelze provést:</strong>
          <ul>{reasons.map((r) => <li key={r}>{r}</li>)}</ul>
        </div>
      )}
      <div className="au-modal-actions">
        <button type="button" className="btn" onClick={onClose}>{reasons?.length ? "Zavřít" : "Zrušit"}</button>
        {!reasons?.length && <button type="button" className="btn au-danger" disabled={pending} onClick={onConfirm}>{confirmLabel}</button>}
      </div>
    </Modal>
  );
}

function Memberships({ user, onRole, onRemove, pending }) {
  if (!user.memberships?.length) return <p className="au-muted au-memberships-empty">Účet není v žádném prostoru.</p>;
  return (
    <ul className="au-memberships" aria-label={`Prostory účtu ${user.display_name || user.email}`}>
      {user.memberships.map((m) => (
        <li key={m.workspace_id}>
          <Icon name="layers" size={14} />
          <span className="au-ws-name">{m.workspace_name}</span>
          {m.role === "owner" ? (
            <Chip tone="owner">Vlastník</Chip>
          ) : (
            <>
              <select aria-label={`Role v prostoru ${m.workspace_name}`} value={m.role} disabled={pending} onChange={(e) => onRole(user, m, e.target.value)}>
                {ASSIGNABLE_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
              </select>
              <button type="button" className="au-link-danger" disabled={pending} onClick={() => onRemove(user, m)} aria-label={`Odebrat ${user.display_name || user.email} z prostoru ${m.workspace_name}`}>Odebrat</button>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

export default function AdminUsersPage() {
  const { setPage, userId } = useApp();
  const toast = useToast();
  const [users, setUsers] = useState([]);
  const [workspaces, setWorkspaces] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState(() => new Set());
  const [modal, setModal] = useState(null);
  const [pending, setPending] = useState(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const data = await listAdminUsers();
      setUsers(data.users);
      setWorkspaces(data.workspaces);
    } catch (err) {
      setLoadError(err.message || String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadUsers(); }, [loadUsers]);

  const run = useCallback(async (action, user, extra = {}, { success = "Hotovo", keepModalOnRefuse = false } = {}) => {
    setPending(user.id + action);
    try {
      await adminUserAction(action, user.id, extra);
      toast(success, "success");
      setModal(null);
      await loadUsers();
    } catch (err) {
      if (keepModalOnRefuse && err.reasons?.length) setModal((m) => (m ? { ...m, reasons: err.reasons } : m));
      else toast(err.message || String(err), "error");
    } finally {
      setPending(null);
    }
  }, [loadUsers, toast]);

  const lockReason = (user) => (user.id === userId ? "Vlastní účet tady měnit nelze." : user.is_system_admin ? "Systémového správce nelze zakázat ani smazat." : null);

  function handleAction(type, user) {
    if (type === "add_to_workspace") { setModal({ type, user }); return; }
    if (type === "delete") { setModal({ type, user, reasons: [] }); return; }
    run(type, user, {}, { success: type === "disable" ? "Účet zakázán" : "Účet povolen" });
  }

  const toggle = (id) => setExpanded((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const filtered = users.filter((u) => matchesUser(u, search));
  const counts = {
    total: users.length,
    active: users.filter((u) => !u.is_banned).length,
    banned: users.filter((u) => u.is_banned).length,
    admins: users.filter((u) => u.is_system_admin).length,
  };

  return (
    <div className="admin-users-page">
      <style>{`
        .admin-users-page{padding:var(--page-pad-top, 24px) var(--page-pad-x, 32px) 48px;width:100%;max-width:var(--page-max-reading, 1200px);margin:0;}
        .admin-users-page *{box-sizing:border-box;}
        .au-head{display:flex;align-items:center;gap:14px;margin-bottom:8px;}
        .au-head h1{margin:0;font-size:22px;font-weight:850;color:var(--text);}
        .au-muted{margin:3px 0 0;font-size:13px;color:var(--text-3);line-height:1.5;overflow-wrap:anywhere;}
        .au-summary{display:flex;gap:10px;margin:18px 0 22px;flex-wrap:wrap;}
        .au-stat{display:flex;align-items:center;gap:8px;background:var(--surface);border:1px solid var(--border-soft);border-radius:10px;padding:8px 14px;font-size:13px;color:var(--text-2);font-weight:600;}
        .au-stat b{font-size:15px;font-weight:850;color:var(--text);}
        .au-refresh{margin-left:auto;}
        .au-search{position:relative;margin-bottom:14px;}
        .au-search svg{position:absolute;left:11px;top:50%;transform:translateY(-50%);}
        .au-search input{width:100%;padding:10px 12px 10px 32px;border-radius:10px;font-size:13px;background:var(--surface);border:1px solid var(--border-soft);color:var(--text);}
        .au-table{background:var(--surface);border:1px solid var(--border-soft);border-radius:14px;overflow:hidden;}
        .au-grid{display:grid;grid-template-columns:minmax(200px,2fr) minmax(96px,1fr) minmax(80px,.8fr) 60px 104px 90px 44px;gap:8px;align-items:center;}
        .au-header{padding:10px 16px;border-bottom:1px solid var(--border-soft);font-size:11px;font-weight:750;color:var(--text-3);text-transform:uppercase;letter-spacing:.04em;}
        .au-row{border-bottom:1px solid var(--border-soft);}
        .au-row:last-child{border-bottom:0;}
        .au-row-main{padding:12px 16px;}
        .au-identity{display:flex;align-items:center;gap:10px;min-width:0;}
        .au-avatar{width:34px;height:34px;border-radius:50%;display:grid;place-items:center;color:#fff;font-weight:800;font-size:14px;flex:none;}
        .au-name{font-weight:700;font-size:13.5px;color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:flex;gap:6px;align-items:center;}
        .au-email{font-size:12px;color:var(--text-3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
        .au-cell{min-width:0;font-size:12.5px;color:var(--text-2);}
        .au-count{text-align:center;font-weight:700;font-size:14px;color:var(--text);}
        .au-ws-toggle{display:inline-flex;align-items:center;gap:6px;padding:6px 10px;border-radius:8px;border:1px solid var(--border-soft);background:var(--bg-2);color:var(--text);font-size:12.5px;font-weight:700;cursor:pointer;}
        .au-ws-toggle[aria-expanded="true"]{border-color:var(--accent);color:var(--accent);}
        .au-chip{padding:2px 8px;border-radius:20px;font-size:11px;font-weight:700;white-space:nowrap;}
        .au-chip-ok{background:var(--green-soft);color:var(--green);}
        .au-chip-ban{background:var(--red-soft);color:var(--red);}
        .au-chip-admin{background:var(--accent-soft);color:var(--accent);}
        .au-chip-owner{background:var(--bg-2);color:var(--text-2);border:1px solid var(--border-soft);}
        .au-detail{padding:0 16px 14px 60px;}
        .au-memberships{list-style:none;margin:0;padding:0;display:grid;gap:6px;}
        .au-memberships li{display:flex;align-items:center;gap:10px;min-height:40px;padding:6px 10px;border:1px solid var(--border-soft);border-radius:10px;background:var(--bg-2);color:var(--text-3);}
        .au-ws-name{flex:1;min-width:0;color:var(--text);font-size:13px;font-weight:650;overflow-wrap:anywhere;}
        .au-memberships select,.au-field select{padding:7px 10px;border-radius:8px;font-size:12.5px;background:var(--surface);border:1px solid var(--border-soft);color:var(--text);}
        .au-link-danger{background:none;border:0;color:var(--red);font-weight:700;font-size:12.5px;cursor:pointer;padding:6px;}
        .au-memberships-empty{margin:0;}
        .au-icon-btn{background:none;border:0;cursor:pointer;padding:6px 8px;border-radius:8px;color:var(--text-3);}
        .au-icon-btn:hover{background:var(--bg-2);}
        .au-menu-wrap{position:relative;}
        .au-menu{position:absolute;right:0;top:calc(100% + 4px);z-index:100;background:var(--surface);border:1px solid var(--border-soft);border-radius:10px;min-width:210px;box-shadow:0 8px 32px rgba(0,0,0,.18);padding:4px 0;}
        .au-menu button{display:flex;align-items:center;gap:10px;width:100%;padding:9px 14px;background:none;border:0;cursor:pointer;color:var(--text);font-size:13px;font-weight:600;text-align:left;}
        .au-menu button:hover{background:var(--bg-2);}
        .au-menu .warn{color:var(--amber,#f59e0b);}
        .au-menu .danger{color:var(--red);}
        .au-menu hr{border:0;border-top:1px solid var(--border-soft);margin:4px 0;}
        .au-menu-note{margin:0;padding:8px 14px 10px;font-size:12px;color:var(--text-3);line-height:1.4;}
        .au-modal{margin:auto;max-height:calc(100dvh - 32px);overflow:auto;border:1px solid var(--border-soft);border-radius:16px;padding:0;background:var(--surface);color:var(--text);width:min(420px,calc(100vw - 24px));box-shadow:0 16px 48px rgba(0,0,0,.3);}
        .au-modal::backdrop{background:rgba(0,0,0,.55);}
        .au-modal-panel{padding:24px;}
        .au-modal h3{margin:0 0 6px;font-size:16px;font-weight:800;}
        .au-field{display:grid;gap:5px;margin-top:14px;font-size:12px;font-weight:700;color:var(--text-2);}
        .au-field select{width:100%;padding:9px 12px;font-size:13px;}
        .au-modal-actions{display:flex;gap:10px;justify-content:flex-end;margin-top:20px;}
        .au-danger{background:var(--red-soft)!important;color:var(--red)!important;border:1px solid var(--red-soft)!important;}
        .au-reasons{margin-top:14px;padding:12px 14px;border-radius:10px;background:var(--red-soft);color:var(--text);font-size:13px;}
        .au-reasons ul{margin:6px 0 0;padding-left:18px;display:grid;gap:4px;}
        .au-state{padding:40px 16px;text-align:center;color:var(--text-3);font-size:14px;}
        .au-error{color:var(--red);}
        @media(max-width:760px){
          .admin-users-page{padding:18px 12px 96px;}
          .au-summary{display:grid;grid-template-columns:1fr 1fr;gap:8px;}
          .au-refresh{margin-left:0;grid-column:1/-1;}
          .au-refresh .btn{width:100%;justify-content:center;}
          .au-table{background:transparent;border:0;display:grid;gap:10px;overflow:visible;}
          .au-header{display:none;}
          .au-row{border:1px solid var(--border-soft)!important;border-radius:12px;background:var(--surface);}
          .au-row{position:relative;}
          .au-row-main{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px 16px;padding:12px;}
          .au-row-main > div:last-child{position:absolute;top:10px;right:6px;}
          .au-identity{padding-right:40px;}
          .au-identity{grid-column:1/-1;}
          .au-cell[data-label]{display:flex;align-items:center;justify-content:space-between;gap:10px;}
          .au-cell[data-label]::before{content:attr(data-label);color:var(--text-3);font-size:11px;font-weight:750;text-transform:uppercase;letter-spacing:.04em;}
          .au-count{text-align:right;}
          .au-detail{padding:0 12px 12px;}
          .au-memberships li{flex-wrap:wrap;}
          .au-ws-name{flex-basis:calc(100% - 30px);}
          .au-modal{margin:auto 0 0;width:100vw;max-width:100vw;border-radius:16px 16px 0 0;}
          .au-modal-actions{display:grid;grid-template-columns:1fr 1fr;}
          .au-modal-actions .btn{width:100%;min-width:0;}
        }
      `}</style>

      <div className="au-head">
        <button type="button" className="au-icon-btn" onClick={() => setPage("admin")} aria-label="Zpět do Administrace">
          <Icon name="arrow-left" size={18} />
        </button>
        <div>
          <h1>Správa uživatelů</h1>
          <p className="au-muted">Všechny účty aplikace a jejich prostory. Členy aktuálního prostoru spravuješ v Týmu.</p>
        </div>
      </div>

      <div className="au-summary">
        {[["Účty", counts.total, "users"], ["Aktivních", counts.active, "check-circle"], ["Zakázaných", counts.banned, "ban"], ["Správců", counts.admins, "shield"]].map(([label, value, icon]) => (
          <div className="au-stat" key={label}><Icon name={icon} size={14} color="var(--accent)" />{label}<b>{value}</b></div>
        ))}
        <div className="au-refresh">
          <button type="button" onClick={loadUsers} className="btn" disabled={loading} style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <Icon name="refresh-cw" size={13} />Obnovit
          </button>
        </div>
      </div>

      <div className="au-search">
        <Icon name="search" size={14} color="var(--text-3)" />
        <input aria-label="Hledat účet" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Hledat podle jména, e-mailu nebo prostoru…" />
      </div>

      <div className="au-table">
        <div className="au-grid au-header" aria-hidden>
          <span>Uživatel</span><span>Registrace</span><span>Aktivita</span><span style={{ textAlign: "center" }}>Úkoly</span><span>Prostory</span><span>Stav</span><span />
        </div>
        {loading && <div className="au-state" role="status">Načítám účty…</div>}
        {!loading && loadError && (
          <div className="au-state au-error" role="alert">Účty se nepodařilo načíst: {loadError}</div>
        )}
        {!loading && !loadError && filtered.length === 0 && (
          <div className="au-state">{search ? "Hledání neodpovídá žádný účet." : "Žádné účty."}</div>
        )}
        {!loading && !loadError && filtered.map((user) => {
          const open = expanded.has(user.id);
          const busy = Boolean(pending?.startsWith(user.id));
          return (
            <div key={user.id} className="au-row" style={{ opacity: busy ? 0.55 : 1 }} aria-busy={busy}>
              <div className="au-grid au-row-main">
                <div className="au-identity">
                  <Avatar name={user.display_name} email={user.email} />
                  <div style={{ minWidth: 0 }}>
                    <div className="au-name">
                      {user.display_name || <span style={{ color: "var(--text-3)", fontStyle: "italic" }}>bez jména</span>}
                      {user.is_system_admin && <Chip tone="admin">Správce</Chip>}
                      {user.id === userId && <Chip tone="owner">Ty</Chip>}
                    </div>
                    <div className="au-email">{user.email}</div>
                  </div>
                </div>
                <div className="au-cell" data-label="Registrace">{formatDate(user.created_at)}</div>
                <div className="au-cell" data-label="Aktivita" title={formatDate(user.last_seen_at ?? user.last_sign_in_at)}>{timeAgo(user.last_seen_at ?? user.last_sign_in_at)}</div>
                <div className="au-cell au-count" data-label="Úkoly">{user.task_count}</div>
                <div className="au-cell" data-label="Prostory">
                  <button type="button" className="au-ws-toggle" aria-expanded={open} aria-controls={`au-ws-${user.id}`} onClick={() => toggle(user.id)}>
                    {user.workspace_count}<Icon name={open ? "chevron-up" : "chevron-down"} size={13} />
                  </button>
                </div>
                <div className="au-cell" data-label="Stav">{user.is_banned ? <Chip tone="ban">Zakázán</Chip> : <Chip tone="ok">Aktivní</Chip>}</div>
                <div><ActionMenu user={user} locked={lockReason(user)} onAction={handleAction} /></div>
              </div>
              {open && (
                <div className="au-detail" id={`au-ws-${user.id}`}>
                  <Memberships
                    user={user}
                    pending={busy}
                    onRole={(u, m, role) => run("add_to_workspace", u, { workspace_id: m.workspace_id, role }, { success: "Role změněna" })}
                    onRemove={(u, m) => setModal({ type: "remove", user: u, membership: m, reasons: [] })}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
      <p className="au-muted" style={{ marginTop: 12, fontSize: 11.5 }}>{filtered.length} / {users.length} účtů</p>

      {modal?.type === "add_to_workspace" && (
        <AddToWorkspaceModal
          user={modal.user}
          workspaces={workspaces}
          pending={Boolean(pending)}
          onClose={() => setModal(null)}
          onConfirm={(wsId, role) => run("add_to_workspace", modal.user, { workspace_id: wsId, role }, { success: "Účet přidán do prostoru" })}
        />
      )}
      {modal?.type === "delete" && (
        <ConfirmModal
          title="Smazat účet?"
          text={`Smaže přihlašovací účet ${modal.user.display_name || modal.user.email} natrvalo. Smazat jde jen účet bez vlastních dat a bez prostorů, které sám vlastní. Jinak účet zakaž.`}
          reasons={modal.reasons}
          confirmLabel="Smazat natrvalo"
          pending={Boolean(pending)}
          onClose={() => setModal(null)}
          onConfirm={() => run("delete", modal.user, {}, { success: "Účet smazán", keepModalOnRefuse: true })}
        />
      )}
      {modal?.type === "remove" && (
        <ConfirmModal
          title="Odebrat z prostoru?"
          text={`${modal.user.display_name || modal.user.email} přijde o přístup do prostoru ${modal.membership.workspace_name}. Jeho úkoly a poznámky v prostoru zůstanou.`}
          reasons={modal.reasons}
          confirmLabel="Odebrat"
          pending={Boolean(pending)}
          onClose={() => setModal(null)}
          onConfirm={() => run("remove_from_workspace", modal.user, { workspace_id: modal.membership.workspace_id }, { success: "Účet odebrán z prostoru", keepModalOnRefuse: true })}
        />
      )}
    </div>
  );
}
