// Týdenní úklid v novém stylu (etapa 9): úkoly bez aktivity 14 dní, rychlé rozhodnutí
// a volitelná rada AI. Logika v src/cleanup/cleanup.js, volání AI přes aiService.
import React, { useRef, useState } from "react";
import { Archive, CalendarClock, Check, Sparkles, ThumbsUp, Trash2 } from "lucide-react";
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
import { STALE_DAYS, VERDICTS, adviceMap, agoLabel, cleanupPayload, daysAgo, staleTasks } from "../cleanup/cleanup.js";
import "../cleanup/cleanup.css";

const ICON = { size: 15, strokeWidth: 1.75, "aria-hidden": true };

function LegacyWeeklyCleanup({ onClose }) {
  const { tasks, updateTask, deleteTask, projects, pushUndo, canEditContent, uiSettings } = useApp();
  const toast = useToast();
  // Seznam se počítá k okamžiku otevření, aby úkoly během rozhodování neposkakovaly.
  const [openedAt] = useState(() => Date.now());
  const [dismissed, setDismissed] = useState(() => new Set());
  const [advice, setAdvice] = useState({});
  const [aiLoading, setAiLoading] = useState(false);
  const busy = useRef(false);

  const visible = staleTasks(tasks, openedAt).filter((t) => !dismissed.has(t.id));
  const dismiss = (id) => setDismissed((prev) => new Set(prev).add(id));
  const short = (t) => `„${(t.title || "Bez názvu").slice(0, 30)}“`;

  const done = (t) => {
    updateTask(t.id, { status: "done" });
    pushUndo(`Hotovo: ${short(t)}`, () => updateTask(t.id, { status: t.status }));
    dismiss(t.id);
  };
  const snooze = (t, days) => {
    const d = startOfToday();
    d.setDate(d.getDate() + days);
    updateTask(t.id, { dueDate: formatDateKey(d) });
    dismiss(t.id);
    toast(`Odloženo ${days === 1 ? "na zítra" : `o ${days} dní`}: ${short(t)}`, "success");
  };
  const trash = (t) => { deleteTask(t.id); dismiss(t.id); };
  const keep = (t) => { updateTask(t.id, { updatedAt: Date.now() }); dismiss(t.id); };

  const keepAll = () => {
    const list = visible;
    list.forEach(keep);
    const n = list.length;
    toast(n === 1 ? "Úkol ponechán" : n < 5 ? `Ponechány ${n} úkoly` : `Ponecháno ${n} úkolů`, "success");
  };

  const review = async () => {
    if (!visible.length || busy.current) return;
    busy.current = true;
    setAiLoading(true);
    try {
      const { data, error } = await invokeAiTaskAssist({ action: "cleanup_review", tasks: cleanupPayload(visible, openedAt) });
      if (error || data?.error) {
        toast(data?.error || error?.message || "Doporučení AI se nepodařilo načíst.", "error");
        return;
      }
      const map = adviceMap(parseAiJsonResult(data?.result || "[]"), visible.map((t) => t.id));
      if (!map) { toast("AI vrátila odpověď v nečekaném formátu.", "error"); return; }
      setAdvice(map);
      toast(Object.keys(map).length ? "Doporučení AI jsou u úkolů." : "AI nemá k těmto úkolům doporučení.", "success");
    } catch (err) {
      toast(err?.message || "Doporučení AI se nepodařilo načíst.", "error");
    } finally {
      busy.current = false;
      setAiLoading(false);
    }
  };

  const today = formatDateKey(startOfToday());
  const allDone = visible.length === 0;
  const description = allDone
    ? "Žádné úkoly bez aktivity. Vše je vyřešené."
    : `${visible.length} ${visible.length === 1 ? "úkol je" : visible.length < 5 ? "úkoly jsou" : "úkolů je"} bez aktivity déle než ${STALE_DAYS} dní. Rozhodni, co s nimi.`;

  return (
    <DesignRoot settings={uiSettings} className="wc-root">
      <Dialog
        open
        onClose={onClose}
        title="Týdenní úklid"
        description={description}
        footer={
          allDone || !canEditContent ? (
            <Button variant="primary" onClick={onClose}>Zavřít</Button>
          ) : (
            <>
              <Button variant="ghost" onClick={review} loading={aiLoading}>
                <Sparkles {...ICON} /> {aiLoading ? "Ptám se AI…" : "Doporučení AI"}
              </Button>
              <span className="wc-spacer" />
              <Button variant="secondary" onClick={keepAll}>Ponechat vše</Button>
              <Button variant="primary" onClick={onClose}>Hotovo</Button>
            </>
          )
        }
      >
        {!canEditContent && <AccessState />}
        {allDone ? (
          <div className="wc-clean">
            <span className="wc-clean-mark" aria-hidden="true"><Check size={24} strokeWidth={2} /></span>
            <strong>Čisto</strong>
          </div>
        ) : (
          <ul className="wc-list">
            {visible.map((t) => {
              const proj = projects.find((p) => p.id === t.projectId);
              const tip = advice[t.id];
              return (
                <li key={t.id} className="wc-item">
                  <div className="wc-head">
                    <strong className="wc-title">{t.title || "Bez názvu"}</strong>
                    <span className="wc-meta">
                      {proj && <span className="wc-proj">{proj.name}</span>}
                      <span>naposledy {agoLabel(daysAgo(t.updatedAt || t.createdAt, openedAt))}</span>
                      {t.dueDate && <span data-late={t.dueDate < today || undefined}>termín {t.dueDate}</span>}
                    </span>
                    {tip && (
                      <span className="wc-tip" data-verdict={tip.verdict}>
                        <Sparkles size={13} strokeWidth={1.75} aria-hidden="true" />
                        <b>{VERDICTS[tip.verdict]}</b>{tip.reason && <span> · {tip.reason}</span>}
                      </span>
                    )}
                  </div>
                  {canEditContent && (
                    <div className="wc-actions" role="group" aria-label={`Co s úkolem ${t.title || "Bez názvu"}`}>
                      <Button size="sm" variant="secondary" onClick={() => done(t)}><Check {...ICON} /> Hotovo</Button>
                      <Button size="sm" variant="secondary" onClick={() => snooze(t, 1)}><CalendarClock {...ICON} /> Zítra</Button>
                      <Button size="sm" variant="secondary" onClick={() => snooze(t, 7)}>+7 dní</Button>
                      <Button size="sm" variant="secondary" onClick={() => snooze(t, 30)}>+30 dní</Button>
                      <Button size="sm" variant="ghost" onClick={() => keep(t)}><ThumbsUp {...ICON} /> Ponechat</Button>
                      <Button size="sm" variant="ghost" className="wc-trash" onClick={() => trash(t)}><Trash2 {...ICON} /> Do koše</Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <p className="wc-foot"><Archive size={13} strokeWidth={1.75} aria-hidden="true" /> Úkoly v koši jdou obnovit.</p>
      </Dialog>
    </DesignRoot>
  );
}

// Etapa 6 · týdenní revize (pilot). Bez pilotu zůstává úklid výše v novém stylu.
const reviewPilot = import.meta.env.VITE_REVIEW_PILOT === "true" || (
  import.meta.env.DEV && import.meta.env.VITE_REVIEW_PILOT !== "false" &&
  new URLSearchParams(globalThis.location?.search).get("review") !== "0"
);
const Review = React.lazy(() => import("./review/Review.jsx"));

export default function WeeklyCleanup({ onClose }) {
  const app = useApp();
  if (!reviewPilot) return <LegacyWeeklyCleanup onClose={onClose} />;
  return <Review key={JSON.stringify([app.userId, app.activeWorkspaceId])} app={app} onClose={onClose} />;
}
