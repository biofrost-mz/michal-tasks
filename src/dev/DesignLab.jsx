import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Clock3,
  Layers,
  ListChecks,
  MessagesSquare,
  Monitor,
  Palette,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import MZLogo from "../components/MZLogo.jsx";
import { DesignBoundary } from "../design/DesignRoot.jsx";
import {
  Dialog,
  Field,
  Select,
  IconButton,
  SegmentedControl,
  Switch,
} from "../design/Controls.jsx";
import { FeedbackProvider, Notice } from "../design/Feedback.jsx";
import {
  AccessState,
  EmptyState,
  LoadingState,
  SectionError,
} from "../design/States.jsx";
import { accents, fonts } from "../design/theme.js";
import {
  Badge,
  Button,
  Input,
  Panel,
  SectionLabel,
} from "../components/ui/index.js";
import { useToast } from "../components/Toast.jsx";
import { useConfirm } from "../components/Confirm.jsx";
import "./lab.css";

const options = (labels) =>
  Object.entries(labels).map(([value, label]) => ({ value, label }));
const defaults = {
  themeMode: "system",
  accent: "green",
  font: "space",
  density: "comfortable",
};
const spaces = options({ studio: "Studio Forma", edition: "Edice Sever" });
const projects = {
  studio: options({
    web: "Web Studio Forma",
    brand: "Brand manuál",
    campaign: "Vizuální identita pro podzimní kampaň a tištěné materiály",
  }),
  edition: options({
    books: "Nová kolekce knih",
    launch: "Prezentace pro čtenáře",
  }),
};
const statuses = options({
  todo: "K řešení",
  doing: "Rozpracováno",
  waiting: "Čekám",
  done: "Hotovo",
});
const initial = {
  studio: { title: "Doladit mobilní verzi", project: "web", status: "doing" },
  edition: {
    title: "Poslat korekturu obálky",
    project: "books",
    status: "waiting",
  },
};
const tabs = [
  [Layers, "Komponenty"],
  [MessagesSquare, "Zpětná vazba"],
  [Monitor, "Stavy stránky"],
];

function Preferences({ settings, set, space, changeSpace }) {
  const update = (k, v) => set((prev) => ({ ...prev, [k]: v }));
  return (
    <Panel
      title={
        <>
          <Palette />
          Vzhled
        </>
      }
      headerRight={
        <IconButton
          label="Obnovit výchozí vzhled"
          icon={RotateCcw}
          onClick={() => set(defaults)}
        />
      }
    >
      <div className="lab-stack">
        <SegmentedControl
          label="Režim"
          options={options({
            light: "Světlý",
            dark: "Tmavý",
            system: "Systém",
          })}
          value={settings.themeMode}
          onChange={(v) => update("themeMode", v)}
        />
        <Field label="Akcent">
          <Select
            options={options(accents)}
            value={settings.accent}
            onChange={(v) => update("accent", v)}
          />
        </Field>
        <Field label="Písmo">
          <Select
            options={options(fonts)}
            value={settings.font}
            onChange={(v) => update("font", v)}
          />
        </Field>
        <SegmentedControl
          label="Hustota"
          options={options({ comfortable: "Pohodlné", compact: "Kompaktní" })}
          value={settings.density}
          onChange={(v) => update("density", v)}
        />
        <div>
          <Switch
            checked={!!settings.reducedMotion}
            onChange={(v) => update("reducedMotion", v)}
          >
            Omezit pohyb
          </Switch>
          <Switch
            checked={!!settings.reducedTransparency}
            onChange={(v) => update("reducedTransparency", v)}
          >
            Omezit průhlednost
          </Switch>
        </div>
        <Field label="Testovací prostor">
          <Select options={spaces} value={space} onChange={changeSpace} />
        </Field>
      </div>
    </Panel>
  );
}

function TaskForm({ space, task, save }) {
  const [draft, set] = useState(task),
    [invalid, warn] = useState(false),
    [simulate, toggle] = useState(false),
    [phase, mark] = useState("idle");
  const input = useRef(null),
    timer = useRef(null);
  const notify = useToast(),
    confirm = useConfirm();
  useEffect(() => () => clearTimeout(timer.current), []);
  const busy = phase === "saving";
  function submit(e) {
    e.preventDefault();
    if (busy) return;
    if (!draft.title.trim()) {
      warn(true);
      input.current.focus();
      return;
    }
    mark("saving");
    timer.current = setTimeout(() => {
      if (simulate) {
        mark("error");
        toggle(false);
        return;
      }
      const updated = { ...draft, title: draft.title.trim() };
      save(updated);
      set(updated);
      mark("idle");
      notify({
        title: "Úkol uložen",
        type: "success",
        description: updated.title,
        key: "task-save",
      });
    }, 600);
  }
  async function cancel() {
    if (
      await confirm("Původní úkol zůstane beze změny.", {
        title: "Zahodit úpravy?",
        confirmLabel: "Zahodit",
        cancelLabel: "Pokračovat v úpravách",
      })
    ) {
      set(task);
      mark("idle");
      warn(false);
      toggle(false);
    }
  }
  return (
    <Panel
      title={
        <>
          <ListChecks />
          Úprava úkolu
        </>
      }
      headerRight={
        <Badge
          tone={
            draft.status === "waiting"
              ? "warning"
              : draft.status === "done"
                ? "success"
                : draft.status === "todo"
                  ? "neutral"
                  : "info"
          }
        >
          {statuses.find((s) => s.value === draft.status).label}
        </Badge>
      }
    >
      <form className="lab-stack" onSubmit={submit}>
        <Field
          label="Název úkolu"
          error={invalid ? "Doplň název úkolu." : null}
        >
          <Input
            ref={input}
            disabled={busy}
            value={draft.title}
            onChange={(e) => {
              set({ ...draft, title: e.target.value });
              warn(false);
            }}
          />
        </Field>
        <div className="lab-pair">
          <Field label="Projekt">
            <Select
              disabled={busy}
              value={draft.project}
              options={projects[space]}
              onChange={(project) => set({ ...draft, project })}
            />
          </Field>
          <Field label="Stav">
            <Select
              disabled={busy}
              value={draft.status}
              options={statuses}
              onChange={(status) => set({ ...draft, status })}
            />
          </Field>
        </div>
        {phase === "error" ? (
          <Notice type="error" title="Úkol se neuložil">
            Server neodpověděl. Úpravy zůstaly ve formuláři.
          </Notice>
        ) : (
          <Switch checked={simulate} disabled={busy} onChange={toggle}>
            Simulovat chybu při uložení
          </Switch>
        )}
        <div className="lab-row lab-divider">
          <Button variant="ghost" disabled={busy} onClick={cancel}>
            Zrušit
          </Button>
          <Button type="submit" loading={busy}>
            {busy
              ? "Ukládám…"
              : phase === "error"
                ? "Zkusit znovu"
                : "Uložit úkol"}
          </Button>
        </div>
      </form>
    </Panel>
  );
}

function Legacy() {
  return (
    <div className="lab-stack">
      <SectionLabel>Ukázkové pole</SectionLabel>
      <Input aria-label="Porovnání pole" readOnly value="Přehled úkolů" />
      <div className="lab-row">
        <Button variant="secondary" disabled>
          Nedostupné
        </Button>
        <Button loading>Ukládám</Button>
      </div>
    </div>
  );
}

function Messages({ manual, setManual }) {
  const notify = useToast(),
    confirm = useConfirm();
  const [deleted, set] = useState(false),
    [show, open] = useState(false),
    [time, choose] = useState("morning");
  async function discard() {
    if (
      await confirm("Ukázkový soubor Návrh webu.pdf nepůjde obnovit z koše.", {
        title: "Trvale smazat přílohu?",
        confirmLabel: "Trvale smazat",
      })
    ) {
      set(true);
      notify("Ukázková příloha smazána", "info");
    }
  }
  return (
    <>
      <Panel title="Krátké zprávy">
        <div className="lab-stack">
          <div className="lab-wrap">
            {[
              ["success", "Uloženo"],
              ["info", "Aktualizace je připravena"],
              ["warning", "Termín se blíží"],
              ["error", "Spojení se přerušilo"],
            ].map(([type, title]) => (
              <Button
                variant="secondary"
                key={type}
                onClick={() => notify(title, type)}
              >
                {title}
              </Button>
            ))}
          </div>
          <Switch checked={manual} onChange={setManual}>
            Skrývat zprávy jen ručně
          </Switch>
          <Notice type="info" title="Zkus stejnou zprávu dvakrát">
            Opakující se hláška se zobrazí jen jednou. Chyba počká na zavření.
          </Notice>
        </div>
      </Panel>
      <Panel title="Dialogy a návrat změny">
        <div className="lab-stack">
          <div className="lab-row">
            <strong>Termín úkolu</strong>
            <Button variant="secondary" onClick={() => open(true)}>
              <Clock3 />
              {time === "morning" ? "Dnes v 9:00" : "Dnes v 16:00"}
            </Button>
          </div>
          <div className="lab-row lab-divider">
            <strong>{deleted ? "Soubor odstraněn" : "Návrh webu.pdf"}</strong>
            {deleted ? (
              <Button variant="secondary" onClick={() => set(false)}>
                Obnovit ukázku
              </Button>
            ) : (
              <Button variant="danger" onClick={discard}>
                Trvale smazat
              </Button>
            )}
          </div>
        </div>
      </Panel>
      {show && <Schedule time={time} close={() => open(false)} save={choose} />}
    </>
  );
}
function Schedule({ time, close, save }) {
  const [draft, set] = useState(time);
  const notify = useToast();
  return (
    <Dialog
      open
      title="Termín úkolu"
      onClose={close}
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Zrušit
          </Button>
          <Button
            disabled={draft === time}
            onClick={() => {
              save(draft);
              close();
              notify({
                key: "deadline",
                title: "Termín změněn",
                type: "success",
                action: {
                  label: "Vrátit",
                  run: () => {
                    save(time);
                    notify("Původní termín obnoven", "info");
                  },
                },
              });
            }}
          >
            Uložit
          </Button>
        </>
      }
    >
      <Field label="Čas">
        <Select
          options={options({
            morning: "Dnes v 9:00",
            afternoon: "Dnes v 16:00",
          })}
          value={draft}
          onChange={set}
        />
      </Field>
    </Dialog>
  );
}

function States({ task }) {
  const [view, set] = useState("error");
  return (
    <Panel title="Obsah stránky">
      <div className="lab-stack">
        <Field label="Situace">
          <Select
            options={options({
              loading: "Načítání",
              empty: "Prázdný výsledek",
              error: "Chyba načtení",
              viewer: "Pouze pro čtení",
              offline: "Bez připojení",
              ready: "Načteno",
            })}
            value={view}
            onChange={set}
          />
        </Field>
        {view === "loading" && <LoadingState />}
        {view === "empty" && (
          <EmptyState
            title="Filtrům neodpovídá žádný úkol"
            action={<Button onClick={() => set("ready")}>Zrušit filtry</Button>}
          />
        )}
        {view === "error" && (
          <SectionError
            message="Zkontroluj připojení a zkus úkol načíst znovu."
            retry={() => set("ready")}
          />
        )}
        {["viewer", "offline", "ready"].includes(view) && (
          <>
            {view !== "ready" && <AccessState offline={view === "offline"} />}
            <div className="lab-row">
              <strong>{task.title}</strong>
              <Button
                variant="secondary"
                disabled={view !== "ready"}
                onClick={() => set("viewer")}
              >
                <ShieldCheck />
                Zkusit roli čtenáře
              </Button>
            </div>
          </>
        )}
      </div>
    </Panel>
  );
}
function Workspace({ space, tab, disable }) {
  const [manual, setManual] = useState(false),
    [task, save] = useState(initial[space]);
  return (
    <FeedbackProvider manual={manual}>
      <div className="lab-stack" hidden={tab !== 0}>
        <TaskForm {...{ space, task, save }} />
        <Panel
          title="Původní a nový vzhled"
          headerRight={
            <Button size="sm" variant="secondary" onClick={disable}>
              Porovnat s původním
            </Button>
          }
        >
          <Legacy />
        </Panel>
      </div>
      <div className="lab-stack" hidden={tab !== 1}>
        <Messages {...{ manual, setManual }} />
      </div>
      <div hidden={tab !== 2}>
        <States task={task} />
      </div>
    </FeedbackProvider>
  );
}
export default function DesignLab() {
  const [enabled, enable] = useState(true),
    [settings, set] = useState(defaults),
    [space, changeSpace] = useState("studio"),
    [tab, page] = useState(0);
  return (
    <DesignBoundary
      enabled={enabled}
      className="lab"
      settings={settings}
      fallback={
        <main className="lab-original">
          <Panel title="Původní vzhled">
            <Legacy />
            <p>Stejné prvky mimo nový design systém.</p>
            <Button onClick={() => enable(true)}>Zpět na nový vzhled</Button>
          </Panel>
        </main>
      }
    >
      <main className="lab-page">
        <div className="lab-row lab-header">
          <strong>
            <MZLogo alt="" />
            Zentero
          </strong>
          <a href={location.pathname}>
            Zpět do aplikace <ArrowUpRight />
          </a>
        </div>
        <div className="lab-hero">
          <div>
            <span>
              <Layers />
              Etapa 0 · Vývojová ukázka
            </span>
            <h1>Design systém</h1>
          </div>
          <div className="lab-wrap">
            <ShieldCheck />
            <span>Bez zápisu do účtu</span>
          </div>
        </div>
        <div className="lab-tabs">
          {tabs.map((tabInfo, i) => {
            const [Icon, name] = tabInfo;
            return (
              <button
                type="button"
                key={name}
                aria-pressed={tab === i}
                onClick={() => page(i)}
              >
                <Icon />
                {name}
              </button>
            );
          })}
        </div>
        <div className="lab-grid">
          <Workspace
            key={space}
            {...{ space, tab }}
            disable={() => enable(false)}
          />
          <Preferences {...{ settings, set, space, changeSpace }} />
        </div>
        <p className="lab-caption">
          Ukázková data · Přepnutí prostoru, porovnání s původním vzhledem nebo
          obnovení stránky resetuje ukázkový úkol.
        </p>
      </main>
    </DesignBoundary>
  );
}
