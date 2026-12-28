import { useState } from "react";
import {
  ArrowUpRight,
  Check,
  Plus,
  Search,
  MessageSquare,
  FileText,
  Folder,
  Users,
  History,
  ListChecks,
} from "lucide-react";
import { useVectorHits } from "./useVectorHits.js";
import { contextLimit } from "./context.js";
import { numbered } from "./assistant.js";

const kinds = {
  task: ["Úkol", ListChecks],
  note: ["Poznámka", FileText],
  passage: ["Výňatek", FileText],
  contact: ["Kontakt", Users],
  project: ["Projekt", Folder],
  event: ["Historie", History],
};
export default function VectorSearch({
  rows,
  extras,
  entries,
  links,
  open,
  apply,
  initial,
  previous,
  cacheScope,
}) {
  const [text, type] = useState(initial);
  const [scope, setScope] = useState("all");
  const [picked, pick] = useState(() =>
    previous.filter((k) => !k.startsWith("memory/")),
  );
  const query = text.trim().slice(0, 300);
  const [attempt, enable] = useState(0);
  const neural = attempt > 0;
  const [deepView, switchView] = useState(false);
  const {
    hits: basic,
    deeper,
    failed,
    progress,
    download,
  } = useVectorHits(
    rows,
    extras,
    entries,
    links,
    query,
    scope,
    true,
    attempt,
    cacheScope,
  );
  const map = new Map([...rows, ...extras].map((r) => [r.key, r]));
  const selected = picked.map((k) => map.get(k)).filter(Boolean);
  const hits =
    neural && deepView && progress === 100 && !failed ? deeper : basic;
  const visible = (hits || []).filter((hit) => map.has(hit.key));
  const over = numbered(selected).length > contextLimit;
  function toggle(key) {
    pick((old) =>
      old.includes(key) ? old.filter((k) => k !== key) : [...old, key],
    );
  }
  return (
    <div className="zv-search">
      <div className="zv-input">
        <Search size={19} />
        <input
          aria-label="Hledat podle významu"
          type="search"
          autoFocus
          maxLength={300}
          value={text}
          onChange={(e) => type(e.target.value)}
          placeholder="Např. kdo čeká na úhradu?"
        />
      </div>
      <div className="zv-tabs">
        {["all", "task", "note", "project", "contact"].map((kind, i) => (
          <button
            type="button"
            key={kind}
            aria-pressed={kind === scope}
            onClick={() => setScope(kind)}
          >
            {["Vše", "Úkoly", "Zápisy", "Projekty", "Lidé a firmy"][i]}
          </button>
        ))}
      </div>
      <small>
        Hledám jen ve vybraném kontextu na tomto zařízení. Soukromá paměť
        zůstává mimo index.
      </small>
      <div className="zv-model">
        <div>
          <b>Hlubší hledání</b>
          <small role="status">
            {!neural
              ? "MiniLM · první stažení z Hugging Face a Zentera asi 147 MB. Texty zůstanou v zařízení."
              : progress === -1 || failed
                ? "Model není dostupný. Základní hledání funguje dál."
                : progress === 100
                  ? "MiniLM je připravený. Hledám i podle významu."
                  : progress == null
                    ? download === 100
                      ? "Spouštím MiniLM…"
                      : download == null
                        ? "Připojuji se…"
                        : "Načítám model · " + download + " %"
                    : "Zpracovávám podklady · " + progress + " %"}
          </small>
        </div>
        <button
          type="button"
          aria-pressed={progress === -1 ? undefined : neural}
          disabled={failed && !neural}
          onClick={() => {
            const next = progress === -1 ? attempt + 1 : neural ? 0 : 1;
            enable(next);
            switchView(next > 0);
          }}
        >
          {!neural
            ? "Zapnout"
            : progress === -1
              ? "Zkusit znovu"
              : progress === 100 || failed
                ? "Vypnout"
                : "Zastavit"}
        </button>
      </div>
      {neural && progress === 100 && !failed && (
        <div className="zv-tabs" role="group" aria-label="Řazení výsledků">
          <button
            type="button"
            aria-pressed={!deepView}
            onClick={() => switchView(false)}
          >
            Původní shody
          </button>
          <button
            type="button"
            aria-pressed={deepView}
            onClick={() => switchView(true)}
          >
            S MiniLM
          </button>
        </div>
      )}
      {failed && (
        <small role="status">
          Vektorový index není dostupný. Používám textové hledání.
        </small>
      )}
      {selected.length > 0 && (
        <div className="zv-cart">
          <div>
            {selected.map((r) => (
              <button
                type="button"
                key={r.key}
                onClick={() => toggle(r.key)}
                title={"Odebrat " + r.title}
              >
                × {r.title}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="za-confirm"
            disabled={over}
            onClick={() => apply(selected.map((r) => r.key))}
          >
            <MessageSquare size={16} /> Použít v chatu · {selected.length}
          </button>
          {over && (
            <small role="alert">
              Výběr přesáhl 4 000 znaků. Odeber některé podklady.
            </small>
          )}
        </div>
      )}
      <small role="status">
        {query.length < 3
          ? "Zadej alespoň tři znaky."
          : !hits
            ? "Hledám…"
            : visible.length
              ? "Výsledky · " + visible.length
              : "Bez shody. Zkus jiné slovo nebo širší kontext."}
      </small>
      {query.length >= 3 &&
        visible.map(({ key, reason }) => {
          const row = map.get(key),
            [label, Mark] = kinds[row.type],
            checked = picked.includes(key);
          return (
            <div className="zv-hit" key={key}>
              <button
                type="button"
                className="zv-source"
                onClick={() => open(row)}
              >
                <Mark size={17} />
                <span>
                  <small>
                    {label} · {reason}
                  </small>
                  <b>
                    {row.title}
                    {row.status === "done" ? " · Hotovo" : ""}
                  </b>
                  <span>
                    {row.text
                      .replace(row.title, "")
                      .replace(/^.*? ·\s*(·\s*)?/, "")}
                  </span>
                </span>
                <ArrowUpRight size={15} />
              </button>
              <button
                type="button"
                aria-label={(checked ? "Odebrat " : "Přidat ") + row.title}
                aria-pressed={checked}
                onClick={() => toggle(key)}
              >
                {checked ? <Check size={18} /> : <Plus size={18} />}
              </button>
            </div>
          );
        })}
    </div>
  );
}
