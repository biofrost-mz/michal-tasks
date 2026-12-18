// AI třídění v novém stylu (etapa 9): úkoly bez projektu nebo priority, návrh AI
// a ruční výběr, co se použije. Logika v src/cleanup/triage.js, AI přes aiService.
import React, { useMemo, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import { useApp } from "../context/AppContext.jsx";
import { useToast } from "./Toast.jsx";
import { DesignRoot } from "../design/DesignRoot.jsx";
import { Dialog } from "../design/Controls.jsx";
import { AccessState } from "../design/States.jsx";
import Button from "./ui/Button.jsx";
import { formatDateKey } from "../locale.js";
import { startOfToday } from "../utils.js";
import { invokeAiTaskAssist } from "../services/aiService.js";
import { parseAiJsonResult } from "../utils/aiErrors.js";
import { mapTriage, missingLabel, triageCandidates, triagePayload } from "../cleanup/triage.js";
import "../cleanup/cleanup.css";

const count = (n) => `${n} ${n === 1 ? "úkol" : n < 5 ? "úkoly" : "úkolů"}`;

export default function AIInboxTriage({ onClose }) {
  const { tasks, projects, tags, updateTask, canEditContent, uiSettings } = useApp();
  const toast = useToast();
  const [loading, setLoading] = useState(false);
  const [suggestions, setSuggestions] = useState(null);
  const [selected, setSelected] = useState(() => new Set());
  const busy = useRef(false);

  const candidates = useMemo(() => triageCandidates(tasks), [tasks]);

  const analyze = async () => {
    if (!candidates.length || busy.current) return;
    busy.current = true;
    setLoading(true);
    try {
      const body = triagePayload(candidates, { projects, tags, todayDate: formatDateKey(startOfToday()) });
      const { data, error } = await invokeAiTaskAssist(body);
      if (error || data?.error) {
        toast(data?.error || error?.message || "Návrhy AI se nepodařilo načíst.", "error");
        return;
      }
      const mapped = mapTriage(parseAiJsonResult(data?.result), candidates, { projects, tags });
      if (!mapped) { toast("AI vrátila odpověď v nečekaném formátu.", "error"); return; }
      setSuggestions(mapped);
      setSelected(new Set(mapped.filter((m) => m.hasChanges).map((m) => m.id)));
    } catch (err) {
      toast(err?.message || "Návrhy AI se nepodařilo načíst.", "error");
    } finally {
      busy.current = false;
      setLoading(false);
    }
  };

  const toggle = (id) => setSelected((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const chosen = (suggestions || []).filter((s) => s.hasChanges && selected.has(s.id));
  const apply = () => {
    if (!chosen.length) return;
    chosen.forEach((item) => updateTask(item.id, item.patch));
    toast(`Doplněno: ${count(chosen.length)}`, "success");
    onClose?.();
  };

  const description = candidates.length === 0
    ? "Všechny otevřené úkoly mají projekt i prioritu."
    : suggestions
      ? "Zkontroluj návrhy a vyber, které se mají použít. Doplní se jen chybějící údaje."
      : `${count(candidates.length)} bez projektu nebo priority. AI navrhne projekt, prioritu, termín a štítky z těch, které už máš.`;

  let footer;
  if (!canEditContent || candidates.length === 0) footer = <Button variant="primary" onClick={onClose}>Zavřít</Button>;
  else if (!suggestions) footer = (
    <>
      <Button variant="secondary" onClick={onClose}>Zavřít</Button>
      <Button variant="primary" onClick={analyze} loading={loading}>
        <Sparkles size={15} strokeWidth={1.75} aria-hidden="true" /> {loading ? "Ptám se AI…" : "Navrhnout pomocí AI"}
      </Button>
    </>
  );
  else footer = (
    <>
      <Button variant="secondary" onClick={onClose}>Zavřít</Button>
      <Button variant="primary" onClick={apply} disabled={!chosen.length}>
        {chosen.length ? `Použít vybrané (${chosen.length})` : "Nic není vybráno"}
      </Button>
    </>
  );

  return (
    <DesignRoot settings={uiSettings} className="wc-root tr-root">
      <Dialog open onClose={onClose} title="Roztřídit úkoly pomocí AI" description={description} footer={footer}>
        {!canEditContent && <AccessState />}
        {candidates.length > 0 && !suggestions && (
          <ul className="wc-list">
            {candidates.map((t) => (
              <li key={t.id} className="tr-row">
                <span className="wc-title">{t.title || "Bez názvu"}</span>
                <span className="tr-missing">{missingLabel(t)}</span>
              </li>
            ))}
          </ul>
        )}
        {suggestions && suggestions.length === 0 && <p className="tr-empty">AI nevrátila žádné konkrétní návrhy.</p>}
        {suggestions && suggestions.length > 0 && (
          <ul className="wc-list">
            {suggestions.map((item) => (
              <li key={item.id} className="tr-pick" data-off={!item.hasChanges || undefined}>
                <label>
                  <input type="checkbox" checked={item.hasChanges && selected.has(item.id)} disabled={!item.hasChanges} onChange={() => toggle(item.id)} />
                  <span className="tr-pick-body">
                    <strong className="wc-title">{item.title}</strong>
                    {item.changes.length ? (
                      <span className="tr-chips">{item.changes.map((c, i) => <span key={i} className="tr-chip" data-kind={c.kind}>{c.label}</span>)}</span>
                    ) : <span className="tr-missing">Nic k doplnění</span>}
                    {item.reason && <span className="tr-reason">{item.reason}</span>}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </Dialog>
    </DesignRoot>
  );
}
