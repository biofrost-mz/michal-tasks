import { useEffect, useMemo, useState } from "react";
import { readLearning } from "./dailyLearning.js";
import { supabase } from "../supabase.js";
import { uuid4 } from "../utils.js";
import { saveUserPreference } from "../services/userPreferencesService.js";

export function useAssistantMemory(user, space, observe = false) {
  const key = "assistant:" + space;
  const [record, set] = useState(null),
    [notice, say] = useState(""),
    [busy, wait] = useState(false),
    [version, retry] = useState(0);
  useEffect(() => {
    if (!user || !space) return;
    let current = true;
    supabase
      .from("user_preferences")
      .select("value,revision")
      .match({ user_id: user, workspace_id: space, key })
      .maybeSingle()
      .then(({ data, error }) => {
        if (!current) return;
        if (error) {
          say("Paměť se nepodařilo načíst.");
          return;
        }
        set(data || { value: {} });
        say("");
      });
    return () => {
      current = false;
    };
  }, [user, space, key, version]);
  useEffect(() => {
    if (!observe || !user || !space) return;
    const refresh = (event) => {
      if (event.type === "visibilitychange" ? document.hidden :
          event.detail.user !== user || event.detail.space !== space) return;
      retry(v => v + 1);
    };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("zentero:learning", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("zentero:learning", refresh);
    };
  }, [observe, user, space]);
  async function update(patch) {
    if (!record || busy) return false;
    wait(true);
    try {
      const value = { ...record.value, ...patch };
      const revision = await saveUserPreference(
        user,
        { key, workspaceId: space, value },
        record.revision,
      );
      if (!revision) {
        say("Paměť se změnila na jiném zařízení. Načti ji znovu.");
        return false;
      }
      set({ value, revision });
      if ("learning" in patch || "signalChoices" in patch)
        window.dispatchEvent(new CustomEvent("zentero:learning", { detail: { user, space } }));
      say("");
      return true;
    } catch {
      say("Změnu paměti se nepodařilo uložit.");
      return false;
    } finally {
      wait(false);
    }
  }
  const learning = useMemo(() => readLearning(record?.value?.learning), [record]);
  return {
    facts: Array.isArray(record?.value?.facts)
      ? record.value.facts.filter(
          (f) => typeof f?.text === "string" && typeof f.id === "string",
        )
      : [],
    learning,
    signalChoices: record?.value?.signalChoices,
    votes: record?.value?.votes || {},
    notice,
    busy: busy || !record,
    update,
    reload: () => retry((v) => v + 1),
  };
}

export function MemoryPanel({ memory, map, focus, patterns, children }) {
  const [text, type] = useState(""),
    [id, edit] = useState(null),
    [anchor, bind] = useState(focus || "");
  const { facts, votes, update, busy } = memory;
  function reset() {
    edit(null);
    type("");
    bind(focus || "");
  }
  return (
    <section className="za-extra">
      <strong>Paměť Asistenta</strong>
      <small>
        Soukromá v tomto prostoru. AI dostane jen ručně přidané položky z
        Podkladů. Smazání zde nezmění dříve uložené chaty.
      </small>
      {memory.notice && (
        <small role="alert">
          {memory.notice}{" "}
          <button
            type="button"
            onClick={() => {
              reset();
              memory.reload();
            }}
          >
            Načíst znovu
          </button>
        </small>
      )}
      {children}
      <input
        className="za-filter"
        aria-label="Co si zapamatovat"
        placeholder="Např. Elischka je dodavatel vývoje"
        maxLength={300}
        value={text}
        onChange={(e) => type(e.target.value)}
      />
      <select
        aria-label="Vazba paměti"
        value={anchor}
        onChange={(e) => bind(e.target.value)}
      >
        <option value="">Celý prostor</option>
        {[...map.values()]
          .filter(
            (r) =>
              ["project", "contact"].includes(r.type) ||
              r.key === focus ||
              r.key === anchor,
          )
          .map((r) => (
            <option key={r.key} value={r.key}>
              {r.title}
            </option>
          ))}
      </select>
      <div className="za-actions">
        <button
          type="button"
          disabled={busy || !text.trim() || (!id && facts.length >= 100)}
          onClick={async () => {
            const fact = { id: id || uuid4(), text: text.trim(), anchor };
            if (
              await update({
                facts: [fact, ...facts.filter((f) => f.id !== id)],
              })
            )
              reset();
          }}
        >
          {id ? "Uložit opravu" : "Zapamatovat"}
        </button>
        {id && (
          <button type="button" onClick={reset}>
            Zrušit
          </button>
        )}
      </div>
      {patterns.some((p) => !facts.some((f) => f.text === p.text)) && (
        <details>
          <summary>Návrhy z otevřených i hotových úkolů</summary>
          <small>
            Jde o pozorované vazby. Vyber návrh, případně ho uprav a potvrď
            uložení.
          </small>
          {patterns
            .filter((p) => !facts.some((f) => f.text === p.text))
            .map((p) => (
              <button
                type="button"
                className="za-link"
                key={p.anchor + p.text}
                onClick={() => {
                  edit(null);
                  type(p.text.slice(0, 300));
                  bind(p.anchor);
                }}
              >
                {p.text}
              </button>
            ))}
        </details>
      )}
      {facts.map((f) => {
        const available = !f.anchor || map.has(f.anchor);
        return (
          <div key={f.id}>
            <small>
              {available
                ? map.get(f.anchor)?.title || "Celý prostor"
                : "Nedostupný podklad"}
            </small>
            {available && <div>{f.text}</div>}
            <div className="za-actions">
              {available && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    edit(f.id);
                    type(f.text);
                    bind(f.anchor);
                  }}
                >
                  Upravit
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  if (
                    await update({ facts: facts.filter((x) => x.id !== f.id) })
                  )
                    reset();
                }}
              >
                Zapomenout
              </button>
            </div>
          </div>
        );
      })}
      {Object.keys(votes).length > 0 && (
        <button
          type="button"
          disabled={busy}
          onClick={() => update({ votes: {} })}
        >
          Obnovit pořadí doporučení
        </button>
      )}
    </section>
  );
}
