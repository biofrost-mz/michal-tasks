import { DateField } from "../../design/Calendar.jsx";
import { useContacts } from "../../pages/tags/useContacts.js";
import { getPragueDateKey } from "../../services/taskStatsService.js";
import { waitingHints, waitFields } from "../../work/work.js";
import React, { useMemo, useState } from "react";
import { Plus, Search, X } from "lucide-react";
import { readWaitingContext, waitingPatch } from "../../utils/taskDetailFields.js";

const AVATAR_PALETTES = [
  { bg: "#ede9fe", fg: "#5b21b6" },
  { bg: "#d1fae5", fg: "#065f46" },
  { bg: "#ffedd5", fg: "#9a3412" },
  { bg: "#dbeafe", fg: "#1e40af" },
  { bg: "#fce7f3", fg: "#9d174d" },
  { bg: "#fef3c7", fg: "#92400e" },
];

function avatarTone(name) {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  return AVATAR_PALETTES[Math.abs(hash) % AVATAR_PALETTES.length];
}

function getInitials(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return String(name || "?").trim().slice(0, 2).toUpperCase();
}

/**
 * In-drawer Čekání sheet matching zentero-ukoly preview:
 * rounded contact picker with pastel initial avatars + reason textarea + split footer.
 */
export default function WaitingSheetBody({ task, people = [], onSave, onClose, suggest=true }) {
  const [original] = useState(task);
  const entries = useContacts(task.workspaceId, suggest)
  const today=getPragueDateKey(Date.now())
  const hints=waitingHints(task, entries?.entries||[], today)
  const [check,setCheck]=useState(()=>suggest?hints.check:task.waitingContext?.summary===task.waitingFor?task.waitingContext?.checkOn||"":"")
  const initial = useMemo(() => readWaitingContext(task), [task]);
  const [names, setNames] = useState(initial.people);
  const [reason, setReason] = useState(initial.reason);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const trimmed = query.trim();
  const normalized = trimmed.toLowerCase();

  const suggestions = useMemo(() => {
    const unique = [...new Set(people.filter(Boolean))];
    return unique.filter(
      (name) =>
        (!normalized || name.toLowerCase().includes(normalized)) &&
        !names.some((n) => n.toLowerCase() === name.toLowerCase())
    );
  }, [people, normalized, names]);

  const exactExists =
    !trimmed ||
    names.some((n) => n.toLowerCase() === normalized) ||
    suggestions.some((n) => n.toLowerCase() === normalized);

  const addPerson = (name) => {
    const value = String(name || "").trim();
    if (!value) return;
    if (!names.some((n) => n.toLowerCase() === value.toLowerCase())) {
      setNames((prev) => [...prev, value]);
    }
    setQuery("");
  };

  const removePerson = (name) => {
    setNames((prev) => prev.filter((n) => n !== name));
  };

  const save = async (end = false) => {
    if (busy) return;
    if(!end && check && hints.promised && check<=hints.promised){setError("Vyber den po slíbeném termínu.");return}
    if(!end && check && !names.length&&!trimmed&&!reason.trim()){setError("Doplň, na koho nebo na co čekáš.");return}
    setBusy(true);
    setError("");
    try {
      const nextPeople = end
        ? []
        : [...names, ...(trimmed && !names.some((n) => n.toLowerCase() === normalized) ? [trimmed] : [])];
      const patch = end
        ? { ...waitingPatch([], ""), ...(task.status === "waiting" ? { status: "doing" } : {}) }
        : waitFields(task,nextPeople,reason,check);
      const ok = await onSave(patch,original);
      if (ok) onClose?.();
      else setError("Změnu čekání se nepodařilo uložit.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="td-wait-sheet">
      <div className="td-wait-field">
        <label className="td-sheet-label" htmlFor="td-wait-search">Na koho čekám</label>
        {suggest&&<div className="wf-hints">{hints.names.filter(n=>!names.includes(n)).slice(0,5).map(n=><button type="button" onClick={()=>addPerson(n)} key={n}>+ {n}</button>)}</div>}
        <div className="td-wait-picker">
          <div className="td-wait-search-row">
            <Search size={16} aria-hidden="true" />
            <input
              id="td-wait-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && trimmed) {
                  e.preventDefault();
                  addPerson(trimmed);
                }
              }}
              placeholder="Osoba nebo firma…"
              data-no-autofocus
            />
          </div>

          {names.length > 0 && (
            <div className="td-wait-selected">
              {names.map((name) => {
                const tone = avatarTone(name);
                return (
                  <button
                    key={name}
                    type="button"
                    className="td-wait-chip"
                    onClick={() => removePerson(name)}
                    aria-label={`Odebrat ${name}`}
                  >
                    <span className="td-wait-avatar" style={{ background: tone.bg, color: tone.fg }}>
                      {getInitials(name)}
                    </span>
                    <span>{name}</span>
                    <X size={13} aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          )}

          <div className="td-wait-list" role="listbox">
            {trimmed && !exactExists && (
              <button type="button" className="td-wait-option is-create" onClick={() => addPerson(trimmed)}>
                <Plus size={16} aria-hidden="true" />
                <span>Přidat „{trimmed}“</span>
              </button>
            )}
            {suggestions.map((name) => {
              const tone = avatarTone(name);
              return (
                <button
                  key={name}
                  type="button"
                  role="option"
                  aria-selected={false}
                  className="td-wait-option"
                  onClick={() => addPerson(name)}
                >
                  <span className="td-wait-avatar" style={{ background: tone.bg, color: tone.fg }}>
                    {getInitials(name)}
                  </span>
                  <span>{name}</span>
                </button>
              );
            })}
            {!trimmed && suggestions.length === 0 && names.length === 0 && (
              <p className="td-empty-note" style={{ margin: "10px 0" }}>
                Zapište jméno osoby nahoře a potvrďte Enterem.
              </p>
            )}
          </div>
        </div>
      </div>

      <label className="td-wait-field">
        <span className="td-sheet-label">Na co čekám</span>
        <textarea
          className="td-wait-textarea"
          rows={3}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Například na schválení návrhu"
        />
      </label>

      {suggest && !reason && hints.reason && <div className="wf-hints"><button type="button" onClick={()=>setReason(hints.reason)}>Použít důvod · {hints.reason}</button></div>}
      <div className="td-wait-field"><span className="td-sheet-label">Ověřit odpověď</span>
      <DateField className="wf-date" label="Ověřit odpověď" value={check} onChange={setCheck} clearLabel="Bez kontroly"/>
      <small>Termín úkolu se nezmění.{hints.promised?" Slíbeno do "+hints.promised.split("-").reverse().join(". "):""}</small></div>
      {error && <p role="alert" className="td-error">{error}</p>}

      <div className="td-sheet-split-foot">
        <button
          type="button"
          className="td-link-btn is-muted"
          disabled={busy}
          onClick={() => task.status==="waiting"||task.waitingFor ? save(true) : onClose()}
        >
          {task.status==="waiting"||task.waitingFor?"Ukončit čekání":"Zrušit"}
        </button>
        <button
          type="button"
          className="td-primary-pill"
          disabled={busy}
          onClick={() => save(false)}
        >
          Uložit
        </button>
      </div>
    </div>
  );
}
