import { useEffect, useState } from "react";
import { Brain, ChevronDown, TrendingUp } from "lucide-react";
import { Button, Panel } from "../components/ui/index.js";
import { useConfirm } from "../components/Confirm.jsx";
import { fetchPlanHistory } from "../services/workPlanService.js";
import { useAssistantMemory } from "./AssistantMemory.jsx";
import { useRecommendations } from "./useRecommendations.js";
import { summary, trends, kinds } from "./recommendations.js";
import "./recommendationSettings.css";

const percent = (s) =>
  s.total ? Math.round((s.reacted * 100) / s.total) + " %" : "–";

export default function RecommendationSettings({ app }) {
  const { userId, activeWorkspaceId: space } = app;
  const confirm = useConfirm();
  const memory = useAssistantMemory(userId, space, true);
  const { learning, busy, notice } = memory;
  const [events, set] = useState(null);
  const [failed, fail] = useState(false);
  useEffect(() => {
    let live = true;
    fetchPlanHistory({ userId, activeWorkspaceId: space })
      .then((data) => {
        if (live) set(data);
      })
      .catch(() => {
        if (live) fail(true);
      });
    return () => {
      live = false;
    };
  }, [userId, space]);
  const { rows, profile, error, loaded, clear } = useRecommendations(
    app,
    true,
    events,
    null,
  );
  const total = summary(rows);
  const [recent, previous] = trends(rows);
  const enough = recent.total >= 10 && previous.total >= 10;
  const delta =
    Math.round((100 * recent.reacted) / recent.total) -
    Math.round((100 * previous.reacted) / previous.total);
  const names = new Map(
    app.projects
      .filter((p) => !p.workspaceId || p.workspaceId === space)
      .map((p) => [p.id, p.name]),
  );
  const learned = [
    ...[...(profile?.projects || [])].map(([id, s]) => [
      names.get(id),
      s,
      "Projekt",
    ]),
    ...[...(profile?.types || [])].map(([id, s]) => [kinds[id], s, "Typ"]),
  ].filter(([name]) => name);
  return (
    <Panel className="feedback-settings">
      <label className="as-row">
        <span className="as-mark">
          <Brain />
        </span>
        <span className="as-text">
          <strong>Osobní učení</strong>
          <small>Přehled a Asistent · tento prostor</small>
        </span>
        <input
          type="checkbox"
          role="switch"
          aria-label="Osobní učení"
          disabled={busy || !!notice}
          checked={learning.enabled}
          onChange={(e) =>
            memory.update({
              learning: { ...learning, enabled: e.target.checked },
            })
          }
        />
      </label>
      <small>
        {learning.enabled
          ? "Zobrazení a reakce se ukládají do soukromé paměti."
          : "Učení je vypnuté. Nová zobrazení se neukládají."}{" "}
        Přehled vychází až ze 600 zobrazení za posledních 60 dní.
      </small>
      {notice && (
        <p role="alert">
          {notice}{" "}
          <button type="button" onClick={memory.reload}>
            Zkusit znovu
          </button>
        </p>
      )}
      {error || failed ? (
        <p role="alert">Statistiky teď nejsou dostupné.</p>
      ) : !loaded || !events ? (
        <small>Načítám přehled…</small>
      ) : !rows.length ? (
        <small>Zatím tu nejsou žádná doporučení k vyhodnocení.</small>
      ) : (
        <>
          <div className="rf-grid">
            {[
              [total.total, "Zobrazeno"],
              [total.opened, "Otevřeno"],
              [total.done, "Hotovo"],
              [total.later, "Odloženo"],
              [total.hidden, "Skryto"],
              [total.ignored, "Bez reakce"],
            ].map(([value, label]) => (
              <div key={label}>
                <strong>{value}</strong>
                <small>{label}</small>
              </div>
            ))}
          </div>
          <div className="rf-trend">
            <strong>
              <TrendingUp size={18} /> Reakce do 24 hodin
            </strong>
            {[
              [recent, "Posledních 14 dní"],
              [previous, "Předchozích 14 dní"],
            ].map(([s, label]) => (
              <div key={label}>
                <span>{label}</span>
                <b>
                  {s.reacted} z {s.total}
                </b>
                <strong>{percent(s)}</strong>
              </div>
            ))}
            <small>
              {enough
                ? delta === 0
                  ? "Podíl reakcí je stejný."
                  : (delta > 0 ? "+" : "") +
                    delta +
                    " p. b. oproti předchozímu období."
                : "Pro porovnání potřebuju alespoň 10 vyhodnocených tipů v každém období."}
            </small>
          </div>
          <details>
            <summary>
              Co se Asistent naučil
              <ChevronDown size={16} />
            </summary>
            {learned.length ? (
              learned.map(([name, s, label], i) => (
                <div className="rf-item" key={i}>
                  <strong>{name}</strong>
                  <small>
                    {label} · {s.reacted} z {s.total} s reakcí ·{" "}
                    {s.value > 0
                      ? "Častěji výš"
                      : s.value < 0
                        ? "Méně často"
                        : "Beze změny"}
                  </small>
                </div>
              ))
            ) : (
              <small>
                Pro každý projekt nebo typ potřebuju čtyři vyhodnocené tipy
                alespoň ze tří dnů a dvou úkolů.
              </small>
            )}
            <small>
              Po dvou zobrazeních bez reakce dostane úkol na tři dny menší váhu
              mezi podobnými tipy.{" "}
              {profile?.cooled.size > 0 &&
                "Počet takových úkolů je " + profile.cooled.size + "."}
            </small>
          </details>
          <details>
            <summary>
              Jak se měří výsledky
              <ChevronDown size={16} />
            </summary>
            <small>
              Jedno zobrazení na úkol za 24 hodin. Počítá se sekunda
              viditelnosti nebo přímá akce. Reakce znamená otevření doporučení
              nebo dokončení úkolu do 24 hodin. Ve sdíleném prostoru může úkol
              dokončit i kolega. Odklad zahrnuje volbu Zítra a přesun na
              pozdější den v historii Plánu. Skrytí a odklad nejsou ignorování.
            </small>
            <small>
              Čísla se mohou překrývat. Srovnání zahrnuje jen uzavřená
              24hodinová okna. Aktuálně čeká na vyhodnocení{" "}
              {rows.filter((r) => !r.closed).length}.
            </small>
          </details>
        </>
      )}
      {loaded && rows.length > 0 && (
        <Button
          variant="secondary"
          onClick={async () => {
            if (
              await confirm(
                "Smazat historii zobrazení a reakcí v tomto prostoru? Ostatní paměť zůstane zachovaná.",
                { confirmLabel: "Smazat" },
              )
            )
              await clear();
          }}
        >
          Vymazat zpětnou vazbu
        </Button>
      )}
    </Panel>
  );
}
