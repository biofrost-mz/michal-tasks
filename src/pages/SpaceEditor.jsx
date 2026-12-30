import { IconUpload } from "../design/IconImage.jsx";
import { EntryTags } from "../components/quickadd/EntrySettings.jsx";
import { activeTags } from "../components/quickadd/suggestions.js";
import { useTagAssignment } from "../hooks/useTagAssignment.js";
import { DateField } from "../design/Calendar.jsx";
import { useState, useRef } from "react";
import {
  CalendarCheck,
  Check,
  Clock3,
  Flag,
  Sparkles,
  UserRound,
  Bell,
} from "lucide-react";
import {
  Dialog,
  Field,
  Select,
  SegmentedControl,
  Switch,
} from "../design/Controls.jsx";
import { ProjectGlyph } from "../components/pickers/pickers.jsx";
import { Notice } from "../design/Feedback.jsx";
import { Button, Input } from "../components/ui/index.js";
import { Art, Mark, marks, variants } from "./WorkspaceArt.jsx";
import { updateWorkspaceIdentity } from "../services/workspaceService.js";
import {
  capacityLimit,
  week,
  zones,
  validCalendar,
  shortDate,
  nextDay,
  localDay,
  reminders,
} from "../context/workCalendar.js";
import {
  taskPreset,
  deadlines,
  validSettings,
} from "../context/workspacePreferences.js";
import { uuid4 } from "../utils.js";

export const priorities = {
  "": "Bez priority",
  low: "Nízká",
  medium: "Střední",
  high: "Vysoká",
};
export const titles = {
  task: "Výchozí nastavení úkolů",
  calendar: "Pracovní kalendář",
  ai: "Personalizace AI",
  features: "Funkce prostoru",
  identity: "Upravit prostor",
  create: "Nový úkol",
  template: "Šablona úkolu",
  remove: "Smazat šablonu?",
};
const features = {
  templates: "Šablony úkolů",
  integration: "Integrace a osobní tokeny",
  ai: "AI při zadávání a komunikaci",
  reminder: "Výchozí připomínky",
};
const prompts = {
  draft: "Rozdělit zadání",
  steps: "Návrh podúkolů při zadávání",
  follow: "Připravit follow-up",
  mail: "Analyzovat e-mail v úkolu",
};
const opts = (obj) =>
  Object.entries(obj).map(([v, label]) => ({ value: v || "__none", label }));
export function Pick({ label, items, value, change, disabled }) {
  const options = opts(items);
  return (
    <Field label={label}>
      <Select
        options={options}
        disabled={disabled}
        value={value && Object.hasOwn(items, value) ? value : "__none"}
        onChange={(v) => change(v === "__none" ? "" : v)}
      />
    </Field>
  );
}
const memberName = (m) => m.displayName || m.email || "Člen týmu";
function TaskFields({ context, s, t, patch }) {
  const { members, projects, userId } = context;
  const preset = taskPreset(s, context, t);
  const person = members.find((m) => m.userId === preset.assigneeUserId);
  const project = projects.find((p) => p.id === preset.projectId);
  const assignees = {
    "": "Nepřiřazený",
    me: "Já",
    ...Object.fromEntries(
      members
        .filter((m) => m.userId !== userId)
        .map((m) => [m.userId, memberName(m)]),
    ),
  };
  return (
    <>
      <div className="sp-inset">
        <strong>{t.title || "Připravit nabídku"}</strong>
        <div className="sp-sample">
          <span>
            <ProjectGlyph project={project} size={16} />
            {project?.name || "Bez projektu"}
          </span>
          <span>
            <Flag />
            {priorities[t.priority]}
          </span>
          <span>
            <UserRound />
            {person ? memberName(person) : "Nepřiřazený"}
          </span>
          <span>
            <CalendarCheck />
            {shortDate(preset.dueDate)}
          </span>
          {preset.remindAt && (
            <span>
              <Bell />
              {new Date(preset.remindAt).toLocaleString("cs-CZ", {
                day: "numeric",
                month: "numeric",
                hour: "2-digit",
                minute: "2-digit",
                timeZone: s.calendar.zone,
              })}{" "}
              · {zones[s.calendar.zone]}
            </span>
          )}
        </div>
      </div>
      <div className="sp-pair">
        <Pick
          label="Projekt"
          items={{
            "": "Bez projektu",
            ...Object.fromEntries(projects.map((p) => [p.id, p.name])),
          }}
          value={t.projectId}
          change={(projectId) => patch({ projectId })}
        />
        <Pick
          label="Řešitel"
          items={assignees}
          value={t.assignee}
          change={(assignee) => patch({ assignee })}
        />
      </div>
      <Pick
        label="Priorita"
        items={priorities}
        value={t.priority}
        change={(priority) => patch({ priority })}
      />
      <Pick
        label="Termín"
        items={deadlines}
        value={t.days}
        change={(days) => patch({ days })}
      />
      {s.features.reminder && (
        <Pick
          label="Připomínka před koncem práce"
          items={reminders}
          value={t.reminder}
          disabled={!t.days}
          change={(reminder) => patch({ reminder })}
        />
      )}
      {s.features.reminder && t.days && t.reminder && !preset.remindAt && (
        <small>
          Čas připomínky už uplynul. Tento úkol bude bez připomínky.
        </small>
      )}
    </>
  );
}
const times = Object.fromEntries(
  Array.from({ length: 48 }, (_, i) => {
    const t =
      String(Math.floor(i / 2)).padStart(2, "0") + (i % 2 ? ":30" : ":00");
    return [t, t];
  }),
);
function Calendar({ c, patch }) {
  const [now] = useState(Date.now);
  const limit = capacityLimit(c);
  function time(field, value) {
    const next = { ...c, [field]: value };
    patch({
      ...next,
      capacity: Math.max(0.5, Math.min(next.capacity, capacityLimit(next))),
    });
  }
  return (
    <>
      <div className="sp-inset">
        <div className="sp-between">
          <strong>Pracovní dny</strong>
          <small>
            {(c.days.length * c.capacity).toLocaleString("cs-CZ")} h týdně
          </small>
        </div>
        <div className="sp-days">
          {week.map((label, i) => (
            <button
              type="button"
              key={label}
              aria-pressed={c.days.includes(i)}
              onClick={() =>
                patch({
                  days: c.days.includes(i)
                    ? c.days.filter((n) => n !== i)
                    : [...c.days, i].sort(),
                })
              }
            >
              {label}
            </button>
          ))}
        </div>
        {validCalendar(c) && (
          <div className="sp-between">
            <span>
              <CalendarCheck />
              Další pracovní den
            </span>
            <strong>{shortDate(nextDay(localDay(now, c.zone), c, 1))}</strong>
          </div>
        )}
      </div>
      <div className="sp-pair">
        <Pick
          label="Začátek práce"
          items={times}
          value={c.start}
          change={(v) => time("start", v)}
        />
        <Pick
          label="Konec práce"
          items={times}
          value={c.end}
          change={(v) => time("end", v)}
        />
      </div>
      <label className="sp-range">
        <span className="sp-between">
          <strong>Denní kapacita</strong>
          <span>
            <Clock3 />
            {c.capacity.toLocaleString("cs-CZ")} h
          </span>
        </span>
        <input
          type="range"
          style={{
            "--sp-load":
              (limit > 0.5 ? ((c.capacity - 0.5) / (limit - 0.5)) * 100 : 100) +
              "%",
          }}
          min=".5"
          step=".5"
          max={Math.max(0.5, limit)}
          value={c.capacity}
          onChange={(e) => patch({ capacity: Number(e.target.value) })}
        />
      </label>
      <Pick
        label="Časové pásmo"
        value={c.zone}
        items={zones}
        change={(zone) => patch({ zone })}
      />
      <div className="sp-switches">
        {[
          ["holidays", "Vynechat české svátky"],
          ["move", "Posunout dnešní termín ve volnu"],
          ["away", "Dovolená a nepřítomnost"],
        ].map(([key, title]) => (
          <Switch
            key={key}
            checked={c[key]}
            onChange={(v) => patch({ [key]: v })}
          >
            {title}
          </Switch>
        ))}
      </div>
      {c.away && (
        <div className="sp-pair">
          {[
            ["from", "Od"],
            ["to", "Do"],
          ].map(([key, title]) => (
            <Field key={key} label={title}>
              <DateField value={c[key]} clearLabel="Zrušit datum" onChange={(v) => patch({ [key]: v })} />
            </Field>
          ))}
        </div>
      )}
      {!validCalendar(c) && (
        <span role="alert">
          {!c.days.length
            ? "Vyber pracovní den."
            : !limit
              ? "Konec práce musí být po začátku."
              : "Vyplň platný interval nepřítomnosti."}
        </span>
      )}
      <small>
        Kalendář určuje výchozí termíny a připomínky nových úkolů. Kapacita
        slouží pro týdenní součet. Ručně zvolený termín se neposouvá.
      </small>
    </>
  );
}
function AI({ a, projects, patch }) {
  return (
    <>
      <div className="sp-inset sp-ai">
        <strong>
          <Sparkles />
          Ukázka follow-upu
        </strong>
        {a.tone === "formal"
          ? "Dobrý den, můžete prosím potvrdit návrh do pátku? Děkuji."
          : "Ahoj, potvrdíš mi prosím návrh do pátku? Díky!"}
      </div>
      <strong>Oslovení ve follow-upu</strong>
      <SegmentedControl
        label="Oslovení"
        value={a.tone}
        options={opts({ friendly: "Tykání", formal: "Vykání" })}
        onChange={(tone) => patch({ tone })}
      />
      <strong>Délka návrhu při rozdělení zadání</strong>
      <SegmentedControl
        label="Délka návrhu"
        value={a.length}
        options={opts({ short: "Stručný", long: "Podrobný" })}
        onChange={(length) => patch({ length })}
      />
      <div className="sp-switches">
        {Object.entries(prompts).map(([key, label]) => (
          <Switch
            key={key}
            checked={a[key]}
            onChange={(v) => patch({ [key]: v })}
          >
            {label}
          </Switch>
        ))}
      </div>
      <Switch checked={a.proactive === true} onChange={proactive => patch({ proactive })}>
        Proaktivní Asistent
      </Switch>
      <small>Každou hodinu i při zavřené aplikaci vyhledá dlouhé čekání, odblokované úkoly a projekty bez dalšího kroku. Podněty najdeš v Asistentovi. Respektuje vyloučené projekty a vypnutá doporučení. Nic sám neodesílá.</small>
      <Switch checked={a.entryHistory === true} onChange={entryHistory => patch({ entryHistory })}>
        Použít historii projektu při zadávání úkolů s AI
      </Switch>
      <small>Pouze na vyžádání odešle AI názvy, štítky a kroky až tří tvých podobných dokončených úkolů z vybraného projektu. Vyloučené projekty vynechá.</small>
      {!!projects.length && (
        <details>
          <summary>
            Vyloučené projekty ·{" "}
            {projects.filter((p) => a.excluded.includes(p.id)).length}
          </summary>
          <div className="sp-switches">
            {projects.map((p) => (
              <Switch
                key={p.id}
                checked={a.excluded.includes(p.id)}
                onChange={(on) =>
                  patch({
                    excluded: on
                      ? [...a.excluded, p.id]
                      : a.excluded.filter((x) => x !== p.id),
                  })
                }
              >
                <span className="sp-project"><ProjectGlyph project={p} size={18} />{p.name}</span>
              </Switch>
            ))}
          </div>
        </details>
      )}
      <small>
        Výběr platí pro čtyři uvedené akce. Při rozdělení zadání se vynechají i
        názvy vyloučených projektů a jejich úkolů. Projektový chat a ostatní AI
        funkce mají vlastní pravidla.
      </small>
    </>
  );
}
function Identity({ name, setName, p, patch, owner }) {
  return (
    <>
      <div className="sp-mark-preview">
        <Art
          index={p.theme}
          pattern={p.pattern}
          color={/^#[0-9a-f]{6}$/i.test(p.hex) ? p.hex : ""}
        />
        <span>
          <Mark image={p.image} id={p.mark} />
        </span>
      </div>
      <Field label="Název prostoru">
        <Input
          value={name}
          disabled={!owner}
          maxLength={100}
          onChange={(e) => setName(e.target.value)}
        />
      </Field>
      <Field label="Popis">
        <Input
          value={p.description}
          maxLength={120}
          placeholder="Čemu se tady věnuješ?"
          onChange={(e) => patch({ description: e.target.value })}
        />
      </Field>
      <div className="sp-symbols">
        {marks.map((m, i) => (
          <button
            type="button"
            key={m}
            aria-label={m}
            aria-pressed={!p.image && p.mark === i}
            onClick={() => patch({ mark: i, image: "" })}
          >
            <Mark id={i} />
          </button>
        ))}
      </div>
      <IconUpload value={p.image} onChange={(image) => patch({ image })} />
      <div className="sp-symbols">
        {variants.map(([label, , , color], i) => (
          <button
            type="button"
            key={label}
            aria-label={label}
            aria-pressed={!p.hex && p.theme === i}
            style={{ background: color, color: "white" }}
            onClick={() => patch({ theme: i, hex: "" })}
          >
            {!p.hex && p.theme === i && <Check />}
          </button>
        ))}
      </div>
      <div className="sp-pair">
        <Field
          label="Vlastní HEX"
          error={
            p.hex && !/^#[0-9a-f]{6}$/i.test(p.hex) ? "Zadej #RRGGBB" : null
          }
        >
          <Input
            maxLength={7}
            placeholder="#00783d"
            value={p.hex}
            onChange={(e) => patch({ hex: e.target.value })}
          />
        </Field>
        <Pick
          label="Vzor"
          items={{ 0: "Vlny", 1: "Oběžnice", 2: "Bez vzoru" }}
          value={String(p.pattern)}
          change={(v) => patch({ pattern: Number(v) })}
        />
      </div>
      <small>
        {owner
          ? "Název, symbol, barva a popis se ukládají do prostoru pro všechna zařízení."
          : "Symbol, barva a popis platí jen tady v prohlížeči."}
      </small>
    </>
  );
}

export default function SpaceEditor({
  dialog,
  space,
  context,
  app,
  save,
  close,
  notify,
}) {
  const { kind, entry, base } = dialog;
  const tags = activeTags(app.tags || [], app.userId, space.id);
  const assign = useTagAssignment(app.userId, space.id, app.tags || [], context.members);
  const [name, setName] = useState(space.name);
  const [p, set] = useState(
    () =>
      entry ||
      base[kind] || {
        ...base.task,
        title: "",
        steps: [],
        ...dialog.seed,
        id: uuid4(),
      },
  );
  const [lines, setLines] = useState(() =>
    Array.isArray(p.steps) ? p.steps.join("\n") : "",
  );
  const [busy, wait] = useState(false);
  const lock = useRef(false);
  const [error, warn] = useState("");
  const patch = (changes) => set((prev) => ({ ...prev, ...changes }));
  const create = kind === "create",
    remove = kind === "remove",
    template = kind === "template";
  const item = {
    ...p,
    title: p.title?.trim(),
    steps: lines
      .split("\n")
      .map((v) => v.trim())
      .filter(Boolean),
  };
  const next = remove
    ? { ...base, templates: base.templates.filter((t) => t.id !== entry.id) }
    : template
      ? {
          ...base,
          templates: entry
            ? base.templates.map((t) => (t.id === p.id ? item : t))
            : [...base.templates, item],
        }
      : create
        ? base
        : { ...base, [kind]: p };
  const valid =
    validSettings(next) &&
    (!create || !!item.title) &&
    (!(create || template) || item.steps.every((step) => step.length <= 240)) &&
    (kind !== "identity" || !!name.trim());
  async function submit() {
    if (!valid || lock.current) return;
    lock.current = true;
    wait(true);
    warn("");
    let renamed = false;
    try {
      if (create) {
        const draft = {
            title: item.title,
            ...taskPreset(base, context, p),
            subtasks: item.steps.map((text) => ({
              id: uuid4(),
              text,
              done: false,
            })),
            tagIds: (item.tagIds || []).filter(id => tags.some(t => t.id === id)),
          };
        const planned = draft.tagIds.length ? await assign(draft) : draft;
        if (!planned) return;
        const task = app.addTask(planned, { silent: true });
        if (!task || !(await task.persistPromise)?.ok) throw Error();
      } else {
        if (
          kind === "identity" &&
          space.name !== name.trim() &&
          app.workspaceRole === "owner"
        ) {
          await app.renameWorkspace(name.trim());
          renamed = true;
        }
        if (kind === "identity" && app.workspaceRole === "owner") {
          await updateWorkspaceIdentity(space.id, p, app.workspaceRole);
        }
        const result = await save(base, next);
        if (result !== "ok") {
          warn(
            (renamed ? "Název je uložený. " : "") +
              (result === "conflict"
                ? "Předvolby změnila jiná karta. Zavři dialog a načti je znovu."
                : "Místní změny se nepodařilo uložit. Zkontroluj úložiště prohlížeče."),
          );
          return;
        }
      }
      close();
      notify(
        create ? "Úkol vytvořen." : remove ? "Šablona smazána." : "Uloženo.",
        "success",
      );
    } catch {
      warn("Změnu se nepodařilo uložit. Zkus to znovu.");
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  return (
    <Dialog
      open
      title={titles[kind]}
      onClose={() => {
        if (!busy) close();
      }}
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={close}>
            Zrušit
          </Button>
          <Button
            disabled={!valid}
            variant={remove ? "danger" : "primary"}
            loading={busy}
            onClick={submit}
          >
            {create ? "Vytvořit úkol" : remove ? "Smazat" : "Uložit"}
          </Button>
        </>
      }
    >
      <fieldset className="sp-stack" disabled={busy}>
        {kind === "identity" && (
          <Identity
            {...{ name, setName, p, patch }}
            owner={app.workspaceRole === "owner"}
          />
        )}
        {kind === "calendar" && <Calendar c={p} patch={patch} />}
        {kind === "ai" && (
          <AI a={p} projects={context.projects} patch={patch} />
        )}
        {kind === "features" && (
          <>
            <div className="sp-switches">
              {Object.entries(features).map(([key, label]) => (
                <Switch
                  key={key}
                  checked={p[key]}
                  onChange={(v) => patch({ [key]: v })}
                >
                  {label}
                </Switch>
              ))}
            </div>
            <small>
              Platí v tomto prohlížeči. Skrytí integrací nezruší vydané tokeny.
              Šablony a stávající úkoly zůstanou uložené.
            </small>
          </>
        )}
        {remove && (
          <p>
            Smazat šablonu „{entry.title}“? Dříve vytvořené úkoly zůstanou
            zachované.
          </p>
        )}
        {(create || template) && (
          <Field label={create ? "Název úkolu" : "Název šablony"}>
            <Input
              value={p.title}
              onChange={(e) => patch({ title: e.target.value })}
              maxLength={120}
            />
          </Field>
        )}
        {(create || template) && <EntryTags tags={tags} ids={p.tagIds} change={tagIds => patch({tagIds})}/>}
        {(create || template || kind === "task") && (
          <TaskFields context={context} s={base} t={p} patch={patch} />
        )}
        {(create || template) && (
          <Field
            label="Podúkoly"
            hint="Jeden krok na řádek, nejvýše 240 znaků na krok."
            error={
              item.steps.some((v) => v.length > 240)
                ? "Zkrať dlouhý krok."
                : null
            }
          >
            <textarea
              value={lines}
              rows={4}
              onChange={(e) => setLines(e.target.value)}
            />
          </Field>
        )}
        {kind === "task" && (
          <small>
            Platí pro rychlé přidání, nový úkol a nové šablony v tomto
            prohlížeči. Ruční zadání má přednost.
          </small>
        )}
        {error && <Notice type="error" title={error} />}
      </fieldset>
    </Dialog>
  );
}
