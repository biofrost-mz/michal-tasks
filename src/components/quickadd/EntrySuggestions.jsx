import { useState } from "react";
import {
  ClipboardList,
  Folder,
  ListChecks,
  Sparkles,
  Tag,
  TriangleAlert,
  X,
} from "lucide-react";
import { uuid4 } from "../../utils.js";
import { EntryEditor } from "./EntrySettings.jsx";
import { normalize, suggest } from "./suggestions.js";

export default function EntrySuggestions({ m, openDuplicate }) {
  const { entry, form, space, editField, entryTitle } = m;
  const [seed, edit] = useState(null);
  const [hidden, hide] = useState("");
  const [ignored, ignore] = useState("");
  const result = entry && suggest(entry, space, { ...form, title: entryTitle });
  if (!result || hidden === entryTitle) return null;
  const { project, tags, steps, duplicate, keyword } = result;
  const choices = [];
  if (project && !form.projectId)
    choices.push({ Icon: Folder, label: project.name, project });
  for (const tag of tags)
    if (!form.tagIds.includes(tag.id))
      choices.push({ Icon: Tag, label: tag.name, tag });
  for (const step of steps)
    if (!form.subtasks.some((s) => normalize(s.text) === normalize(step)))
      choices.push({ Icon: ListChecks, label: step, step });
  function accept(items) {
    if (items.some((i) => i.project)) editField("projectId", project.id);
    const selected = items.filter((i) => i.tag).map((i) => i.tag.id);
    if (selected.length) editField("tagIds", [...form.tagIds, ...selected]);
    const added = items
      .filter((i) => i.step)
      .map((i) => ({ id: uuid4(), text: i.step, done: false }));
    if (added.length) editField("subtasks", [...form.subtasks, ...added]);
  }
  function saveAs(template) {
    const targets = {
      projectId: project?.id || "",
      tagIds: [...new Set([...form.tagIds, ...tags.map((t) => t.id)])],
    };
    const lines = [...new Set([...form.subtasks.map((s) => s.text), ...steps])];
    edit({
      base: space,
      template,
      entry: template
        ? {
            ...targets,
            title: entryTitle.trim().slice(0, 120),
            steps: lines,
            days: "",
            reminder: "",
            assignee: "",
            priority: form.priority || "",
          }
        : { ...targets, words: [keyword] },
    });
  }
  const rule = keyword && (project || tags.length);
  const warning = duplicate && duplicate.id !== ignored;
  if (!warning && !choices.length && !result.template && !rule && !seed)
    return null;
  return (
    <section className="entry-box" aria-label="Doporučení">
      <div className="entry-head">
        <Sparkles />
        <strong>Doporučení</strong>
        {choices.length > 1 && (
          <button type="button" onClick={() => accept(choices)}>
            Použít vše
          </button>
        )}
        <button
          type="button"
          aria-label="Skrýt doporučení"
          onClick={() => hide(entryTitle)}
        >
          <X />
        </button>
      </div>
      {warning && (
        <div className="entry-warning">
          <span>
            <TriangleAlert />
            Podobný otevřený úkol
          </span>
          <strong>{duplicate.title}</strong>
          <div>
            <button type="button" onClick={() => openDuplicate(duplicate.id)}>
              Otevřít úkol
            </button>
            <button type="button" onClick={() => ignore(duplicate.id)}>
              Přesto vytvořit
            </button>
          </div>
        </div>
      )}
      {!!choices.length && (
        <>
          <small>
            {result.rule
              ? "Podle pravidla"
              : result.corrected
                ? "Podle tvých oprav"
                : result.semantic
                  ? "Podobný význam · " + result.count + " úkolů"
                  : result.count >= 2
                    ? "Podle podobných úkolů · " + result.count
                    : "Podle názvu"}
          </small>
          <div className="entry-tags">
            {choices.map((item, i) => (
              <button type="button" key={i} onClick={() => accept([item])}>
                <item.Icon />
                {item.label}
              </button>
            ))}
          </div>
        </>
      )}
      {(rule || result.template) && (
        <div className="entry-foot">
          {result.template && (
            <button type="button" onClick={() => saveAs(true)}>
              <ClipboardList />
              Uložit šablonu
            </button>
          )}
          {rule && (
            <button type="button" onClick={() => saveAs(false)}>
              Pravidlo pro „{keyword}“
            </button>
          )}
        </div>
      )}
      {seed && (
        <EntryEditor
          seed={seed}
          projects={entry.projects}
          tags={entry.tags}
          save={m.saveSpace}
          close={() => edit(null)}
        />
      )}
    </section>
  );
}
