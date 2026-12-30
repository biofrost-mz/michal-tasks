import { useImpressions, useRecommendations } from "./useRecommendations.js";
import { useEffect, useState } from "react";
import SignalIcon from "./SignalIcon.jsx";
import {
  BellRing,
  ChevronDown,
  ChevronRight,
  Mail,
  Sparkles,
  CalendarClock,
  X,
} from "lucide-react";
import { readSignals, deferSignal } from "../services/assistantSignals.js";
import {
  rankSignals,
  signalProfile,
  receipt,
  learnChoice,
} from "./signalLearning.js";
import { proactiveIdeas } from "./proactive.js";

export function ProactivePanel({
  app,
  entries,
  rows,
  open,
  choose,
  follow,
  memory,
  events,
}) {
  const { userId, activeWorkspaceId: space } = app;
  const [signals, set] = useState([]);
  const [error, warn] = useState("");
  const [busy, lock] = useState(false);
  const [revision, reload] = useState(0);
  const [all, expand] = useState(false);
  useEffect(() => {
    let current = true;
    async function read() {
      try {
        const data = await readSignals(space, userId);
        if (current) set(data);
      } catch {
        if (current) warn("Podněty se nepodařilo načíst.");
      }
    }
    read();
    return () => {
      current = false;
    };
  }, [userId, space, revision]);
  const learning = memory.learning.enabled;
  const { record, profile } = useRecommendations(
    app,
    learning && !memory.notice,
    events,
    "assistant",
  );
  const tracking = useImpressions(record);
  const mark = (group, action) =>
    group.tasks.forEach((t) => record?.(t.id, group.signals[0].kind, action));
  const groups = proactiveIdeas(signals, rows, entries, space, userId, follow);
  const ranked = learning
    ? rankSignals(groups, signalProfile(memory.signalChoices, rows))
    : groups;
  const ideas = profile
    ? [...ranked].sort((a, b) => {
        const muted = (group) =>
          Number(
            group.signals[0].kind !== "waiting" &&
              group.tasks.every(
                (t) => profile.cooled.has(t.id) && !t.starred && !t.due,
              ),
          );
        return muted(a) - muted(b);
      })
    : ranked;
  async function defer(group, hide) {
    lock(true);
    warn("");
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(0, 0, 0, 0);
    try {
      for (const s of group.signals) {
        await deferSignal(
          space,
          userId,
          s,
          hide ? "infinity" : tomorrow.toISOString(),
        );
        record?.(s.task_id, s.kind, hide ? "hide" : "later");
        set((old) => old.filter((x) => x !== s));
      }
      if (hide && learning) {
        const saved = await memory.update({
          signalChoices: learnChoice(
            memory.signalChoices,
            receipt(group),
            false,
          ),
        });
        if (!saved) warn("Podnět je skrytý. Odmítnutí se do paměti neuložilo.");
      }
    } catch {
      warn("Změnu se nepodařilo celou uložit.");
    } finally {
      lock(false);
    }
  }
  if (!ideas.length && !error) return null;
  return (
    <details ref={tracking} className="zc-review za-proactive" open>
      <summary>
        <BellRing size={17} />
        Podněty pro tebe <span className="za-count">{ideas.length}</span>
        <ChevronDown size={16} />
      </summary>
      {ideas.slice(0, all ? undefined : 1).map((group) => (
        <section key={group.id}>
          <header className="za-signal-head">
            <SignalIcon kind={group.signals[0].kind} />
            <div>
              <strong>{group.related?.title || group.reason}</strong>
              {group.related && <small>{group.reason}</small>}
              {group.score > 0 && <small>Výš podle tvých přijetí</small>}
              {group.score < 0 && <small>Níže podle tvých odmítnutí</small>}
            </div>
          </header>
          {group.tasks.map((t) => (
            <button
              type="button"
              key={t.key}
              data-tip={JSON.stringify([t.id, group.signals[0].kind])}
              onClick={() => {
                record?.(t.id, group.signals[0].kind, "open");
                open(t);
              }}
            >
              <span>{t.title}</span>
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          ))}
          <footer>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                mark(group, "open");
                choose({
                  signal: receipt(group),
                  keys: [...group.tasks, group.related]
                    .filter(Boolean)
                    .map((r) => r.key),
                  query: group.query,
                });
              }}
            >
              {group.signals[0].kind === "waiting" ? (
                <Mail size={16} />
              ) : (
                <Sparkles size={16} />
              )}
              {group.signals[0].kind === "waiting"
                ? "Připravit e-mail"
                : "Navrhnout krok"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => defer(group, false)}
            >
              <CalendarClock size={16} /> Zítra
            </button>
            <button
              type="button"
              disabled={busy || (learning && memory.busy)}
              onClick={() => defer(group, true)}
            >
              <X size={16} /> {learning ? "Odmítnout" : "Skrýt do změny"}
            </button>
          </footer>
        </section>
      ))}
      {ideas.length > 1 && (
        <button className="zc-more" type="button" onClick={() => expand(!all)}>
          {all ? "Méně" : "Další podněty · " + (ideas.length - 1)}
        </button>
      )}
      {learning && ideas.length > 0 && (
        <small className="za-feedback-hint">
          Odmítnutí skryje podnět do změny úkolu. Odklad pořadí neovlivní.
        </small>
      )}
      {error && (
        <div role="status">
          {error}{" "}
          <button
            type="button"
            onClick={() => {
              warn("");
              reload((n) => n + 1);
            }}
          >
            Načíst znovu
          </button>
        </div>
      )}
    </details>
  );
}
