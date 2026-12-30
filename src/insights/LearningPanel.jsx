import { signalProfile } from "./signalLearning.js";
import { Brain } from "lucide-react";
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
        Řadí podobně důležité tipy podle historie za posledních 60 dní. Termíny
        a ruční pořadí mají přednost.
      </small>
      {learning.enabled && (
        <LearningStats {...{ app, events, rows, learning }} />
      )}
      <small>
        Pořadí počítá zařízení. Soukromá paměť uchovává ID úkolů, den, druh
        podnětu a rozhodnutí. Vypnutím učení pozastavíš.
      </small>
      {(learning.enabled || memory.signalChoices?.length > 0) && (
        <details className="za-decisions">
          <summary>Podněty za posledních 60 dní</summary>
          {profile.map(({ kind, label, yes, no, score }) => (
            <div key={kind}>
              <strong>{label}</strong>
              <small>
                {yes} přijato · {no} odmítnuto ·{" "}
                {!learning.enabled
                  ? "Pozastaveno"
                  : score > 0
                    ? "Výš"
                    : score < 0
                      ? "Níže"
                      : "Běžné pořadí"}
              </small>
            </div>
          ))}
          <small>
            Počítám odpověď na původní dotaz z podnětu nebo výslovné odmítnutí.
            Skupina úkolů má jeden hlas. Odklad se nepočítá. Pořadí měním po
            třech rozhodnutích alespoň ze dvou dnů, když jedna volba převažuje
            nejméně o dva hlasy.
          </small>
          {memory.signalChoices?.length > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => update({ signalChoices: [] })}
            >
              Zapomenout hodnocení podnětů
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
