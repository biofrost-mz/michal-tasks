import { useState } from "react";
import { Plus, Pencil } from "lucide-react";
import { Dialog, Field, Select, Switch } from "../../design/Controls.jsx";
import { Button, Input, Panel } from "../ui/index.js";
import { uuid4 } from "../../utils.js";
import { activeTags, normalize } from "./suggestions.js";
import "./entry.css";

export function EntryTags({ tags, ids = [], change }) {
  if (!tags.length) return null;
  return (
    <div className="entry-tags" role="group" aria-label="Štítky">
      {tags.map((t) => (
        <button
          key={t.id}
          type="button"
          aria-pressed={ids.includes(t.id)}
          onClick={() =>
            change(
              ids.includes(t.id)
                ? ids.filter((id) => id !== t.id)
                : [...ids, t.id],
            )
          }
        >
          {ids.includes(t.id) ? "✓ " : "+ "}
          {t.name}
        </button>
      ))}
    </div>
  );
}

export function EntryEditor({ seed, projects, tags, save, close }) {
  const { base, entry, template } = seed;
  const [text, setText] = useState(
    template ? entry.title : entry.words.join(", "),
  );
  const [project, setProject] = useState(
    projects.find((p) => p.id === entry.projectId)?.id || "",
  );
  const [ids, setIds] = useState(
    entry.tagIds.filter((id) => tags.some((t) => t.id === id)),
  );
  const [steps, setSteps] = useState(entry.steps?.join("\n") || "");
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  const words = [
    ...new Set(
      text
        .split(",")
        .map((w) => w.trim())
        .filter(normalize),
    ),
  ];
  const lines = steps
    .split("\n")
    .map((v) => v.trim())
    .filter(Boolean);
  const valid = template
    ? text.trim() && lines.every((s) => s.length <= 240)
    : words.length && (project || ids.length);
  const rules = base.entryRules || [];
  async function submit(remove) {
    if (busy) return;
    wait(true);
    const item = {
      ...entry,
      id: entry.id || uuid4(),
      projectId: project,
      tagIds: ids,
    };
    const next = { ...base };
    if (template)
      next.templates = [
        ...base.templates,
        { ...item, title: text.trim(), steps: lines },
      ];
    else {
      next.entryRules = rules.filter((r) => r.id !== entry.id);
      if (!remove) next.entryRules.push({ ...item, words });
    }
    const result = await save(base, next);
    if (result === "ok") close();
    else
      warn(
        result === "conflict"
          ? "Nastavení se změnilo. Otevři okno znovu."
          : "Nastavení se nepodařilo uložit.",
      );
    wait(false);
  }
  return (
    <Dialog
      open
      title={template ? "Uložit jako šablonu" : "Pravidlo pro nový úkol"}
      onClose={close}
      footer={
        <>
          {entry.id && (
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => submit(true)}
            >
              Smazat pravidlo
            </Button>
          )}
          <Button variant="secondary" onClick={close}>
            Zrušit
          </Button>
          <Button disabled={!valid || busy} onClick={() => submit(false)}>
            Uložit
          </Button>
        </>
      }
    >
      <Field
        label={template ? "Název šablony" : "Klíčová slova nebo fráze"}
        hint={
          template
            ? ""
            : "Odděl je čárkou. Stačí shoda jednoho výrazu i bez diakritiky."
        }
      >
        <Input
          value={text}
          maxLength={template ? 120 : 500}
          onChange={(e) => setText(e.target.value)}
        />
      </Field>
      <Field label="Projekt">
        <Select
          value={project || "none"}
          onChange={(v) => setProject(v === "none" ? "" : v)}
          options={[
            { value: "none", label: "Bez projektu" },
            ...projects.map((p) => ({ value: p.id, label: p.name })),
          ]}
        />
      </Field>
      <EntryTags tags={tags} ids={ids} change={setIds} />
      {template && (
        <Field label="Podúkoly" hint="Jeden krok na řádek, nejvýše 240 znaků.">
          <textarea
            className="nt-input"
            rows={4}
            value={steps}
            onChange={(e) => setSteps(e.target.value)}
          />
        </Field>
      )}
      {error && <span role="alert">{error}</span>}
    </Dialog>
  );
}

export function EntrySettings({ app, space, projects, save }) {
  const [seed, edit] = useState(null);
  const [error, warn] = useState("");
  const tags = activeTags(app.tags || [], app.userId, app.activeWorkspaceId);
  const open = (entry = { words: [], tagIds: [] }) =>
    edit({ base: space, entry });
  return (
    <Panel>
      <div className="sp-between">
        <h3>Našeptávání úkolů</h3>
        <Button size="sm" variant="ghost" onClick={() => open()}>
          <Plus />
          Nové pravidlo
        </Button>
      </div>
      <Switch
        checked={space.suggestions !== false}
        onChange={async (suggestions) => {
          warn(
            (await save(space, { ...space, suggestions })) === "ok"
              ? ""
              : "Volbu se nepodařilo uložit.",
          );
        }}
      >
        Nabízet doporučení během psaní
      </Switch>
      <small>
        Pravidla a šablony se ukládají v tomto prohlížeči. Návrhy vycházejí z
        tvých úkolů v tomto prostoru.
      </small>
      {(space.entryRules || []).map((r) => (
        <Button
          key={r.id}
          variant="secondary"
          className="entry-rule"
          onClick={() => open(r)}
        >
          <Pencil size={14} />
          {r.words.join(", ")} →{" "}
          {[
            projects.find((p) => p.id === r.projectId),
            ...tags.filter((t) => r.tagIds.includes(t.id)),
          ]
            .filter(Boolean)
            .map((t) => t.name)
            .join(", ") || "Upravit cíl"}
        </Button>
      ))}
      {error && <span role="alert">{error}</span>}
      {seed && (
        <EntryEditor
          {...{ seed, projects, tags, save }}
          close={() => edit(null)}
        />
      )}
    </Panel>
  );
}
