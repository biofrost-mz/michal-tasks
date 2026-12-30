import { signalProfile } from "./signalLearning.js";
import SignalIcon from "./SignalIcon.jsx";
import { Brain, ChevronDown, ChartNoAxesColumn, RotateCcw } from "lucide-react";
import { usePlan } from "../pages/plan/usePlan.js";
import { useAssistantDay } from "./useAssistantDay.js";
import { dailyProfile, soleMember } from "./dailyLearning.js";
import "./learningPanel.css";

function LearningStats({ app, events, rows, learning }) {
  const today = useAssistantDay();
  const { plan, ready, error } = usePlan(app);
  if (error || !ready) return <small>{error || "Načítám Plán…"}</small>;
  const { totals, leaders, outsidePlan, hasPattern } = dailyProfile({
    learning,
    events,
    rows,
    plan,
    space: app.activeWorkspaceId,
    soloUser: soleMember(app),
    tasks: app.tasks,
    today,
  });
  return (
    <>
      <div className="za-learning-stats">
        {[
          [totals.done, "Hotovo"],
          [totals.accepted, "Přijato"],
          [totals.delayed, "Odloženo"],
        ].map(([n, label]) => (
          <div key={label}>
            <b>{n}</b>
            <small>{label}</small>
          </div>
        ))}
      </div>
      <small>
        {leaders.length
          ? "Často volené projekty · " + leaders.join(", ")
          : hasPattern
            ? "V historii už se opakují podobné úkoly nebo odklady."
            : "Zatím řadím tipy běžně. Pro učení potřebuji alespoň tři příklady ze dvou různých dnů."}
      </small>
      <details>
        <summary>Jak počítám doporučení</summary>
        {soleMember(app) && (
          <small>
            Hotovo mimo Plán · {outsidePlan}. V osobním prostoru využívám
            vlastní úkoly mimo Plán jen pro rozpoznání opakovaných frází.
          </small>
        )}
        <small>
          Za posledních 60 dní porovnávám dokončené úkoly z tvého Plánu, přijaté
          denní návrhy a otevřené úkoly odložené v posledních 50 změnách Plánu.
          Jeden úkol může patřit do více skupin. Při shodě rozhodují i opakované
          fráze v názvech hotových úkolů. Dokončení bez platného časového pořadí
          vynechávám.
        </small>
      </details>
    </>
  );
}
export default function LearningPanel({ app, events, rows, memory }) {
  const { learning, busy, update } = memory;
  const profile = signalProfile(memory.signalChoices, rows);
  return (
    <section className="za-learning" aria-label="Osobní učení">
      <label>
        <Brain size={18} />
        <strong>Osobní učení</strong>
        <input
          type="checkbox"
          role="switch"
          checked={learning.enabled}
          disabled={busy}
          onChange={(e) =>
            update({ learning: { ...learning, enabled: e.target.checked } })
          }
        />
      </label>
      <small>
        V Asistentovi i na Přehledu řadí podobně důležité tipy podle historie za posledních 60 dní. Termíny
        a ruční pořadí mají přednost.
      </small>
      {learning.enabled && (
        <LearningStats {...{ app, events, rows, learning }} />
      )}
      <small>
        Pořadí počítá zařízení. Soukromá paměť uchovává ID úkolů, den, druh
        podnětu a rozhodnutí. U doporučení také čas zobrazení, projekt a reakce. Výsledky i smazání zpětné vazby najdeš v Nastavení → Aplikace. Vypnutím učení pozastavíš.
      </small>
      {(learning.enabled || memory.signalChoices?.length > 0) && (
        <details className="za-decisions">
          <summary>
            <ChartNoAxesColumn size={17} />
            Podněty za posledních 60 dní
            <ChevronDown size={16} />
          </summary>
          {profile.map(({ kind, label, yes, no, score }) => (
            <div key={kind} className="za-signal-head">
              <SignalIcon kind={kind} />
              <div>
                <strong>{label}</strong>
                <small>
                  {yes + no
                    ? `${yes} přijato · ${no} odmítnuto`
                    : "Zatím bez hodnocení"}
                </small>
              </div>
              {(!learning.enabled || score !== 0) && (
                <span className="za-count">
                  {!learning.enabled
                    ? "Pozastaveno"
                    : score > 0
                      ? "↑ Výš"
                      : "↓ Níže"}
                </span>
              )}
            </div>
          ))}
          <details>
            <summary>Co mění pořadí podnětů?</summary>
            <small>
              Počítám odpověď na původní dotaz z podnětu nebo výslovné
              odmítnutí. Skupina úkolů má jeden hlas. Odklad se nepočítá. Pořadí
              měním po třech rozhodnutích alespoň ze dvou dnů, když jedna volba
              převažuje nejméně o dva hlasy.
            </small>
          </details>
          {memory.signalChoices?.length > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => update({ signalChoices: [] })}
            >
              <RotateCcw size={15} /> Zapomenout hodnocení podnětů
            </button>
          )}
        </details>
      )}
      {learning.accepted.length > 0 && (
        <button
          type="button"
          disabled={busy}
          onClick={() => update({ learning: { ...learning, accepted: [] } })}
        >
          Zapomenout přijaté návrhy
        </button>
      )}
    </section>
  );
}
