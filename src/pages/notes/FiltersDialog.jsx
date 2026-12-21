import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { Button } from "../../components/ui/index.js";
import { Dialog, Field, Select } from "../../design/Controls.jsx";
import TagsPickerSheet from "../../components/task-drawer/TagsPickerSheet.jsx";
import { NOTE_STATUSES } from "../../constants.js";
import { foldNote } from "./model.js";

/** Modál Filtry a řazení (1:1 s preview + sjednocený TagsPickerSheet). */
export default function FiltersDialog({
  open,
  values,
  projects,
  tagOptions,
  onApply,
  onClose,
}) {
  const [draft, setDraft] = useState(values);
  const [tagsOpen, setTagsOpen] = useState(false);

  if (!open) return null;

  const reset = () =>
    setDraft({ filter: "active", project: "all", status: "all", tag: "all", period: "all", sort: "updated" });

  return (
    <Dialog open title="Filtry a řazení" onClose={onClose}>
      <div className="nl-dialog-actions">
        <Field label="Zobrazit">
          <Select
            aria-label="Zobrazit"
            value={draft.filter}
            onChange={(v) => setDraft({ ...draft, filter: v })}
            options={[
              { value: "active", label: "Aktivní i rozepsané" },
              { value: "pinned", label: "Připnuté" },
              { value: "review", label: "K revizi" },
              { value: "archive", label: "Archiv" },
            ]}
          />
        </Field>
        <Field label="Projekt">
          <Select
            aria-label="Projekt"
            value={draft.project}
            onChange={(v) => setDraft({ ...draft, project: v })}
            options={[
              { value: "all", label: "Všechny projekty" },
              { value: "none", label: "Bez projektu" },
              ...projects.map((p) => ({ value: p.id, label: p.name })),
            ]}
          />
        </Field>
        <Field label="Stav">
          <Select
            aria-label="Stav"
            value={draft.status}
            onChange={(v) => setDraft({ ...draft, status: v })}
            options={[
              { value: "all", label: "Všechny stavy" },
              ...Object.entries(NOTE_STATUSES).map(([value, s]) => ({ value, label: s.label })),
            ]}
          />
        </Field>
        <Field label="Štítek">
          <button
            type="button"
            className="nl-picker-row"
            aria-label="Vybrat štítek"
            onClick={() => setTagsOpen(true)}
          >
            <span className={draft.tag === "all" ? "is-empty" : ""}>
              {draft.tag === "all" ? "Všechny štítky" : draft.tag}
            </span>
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </Field>
        <Field label="Období úpravy">
          <Select
            aria-label="Období úpravy"
            value={draft.period}
            onChange={(v) => setDraft({ ...draft, period: v })}
            options={[
              { value: "all", label: "Kdykoli" },
              { value: "today", label: "Dnes" },
              { value: "week", label: "Posledních 7 dní" },
            ]}
          />
        </Field>
        <Field label="Řazení">
          <Select
            aria-label="Řazení"
            value={draft.sort}
            onChange={(v) => setDraft({ ...draft, sort: v })}
            options={[
              { value: "updated", label: "Naposledy upravené" },
              { value: "created", label: "Naposledy vytvořené" },
              { value: "title", label: "Podle názvu" },
            ]}
          />
        </Field>

        <div className="nl-dialog-split">
          <Button variant="secondary" onClick={reset}>Vymazat filtry</Button>
          <Button onClick={() => { onApply(draft); onClose(); }}>
            Zobrazit
          </Button>
        </div>
      </div>

      {tagsOpen && (
        <Dialog open title="Štítky" className="zt-tags-dialog" onClose={() => setTagsOpen(false)}>
          <TagsPickerSheet
            tags={tagOptions}
            selectedIds={draft.tag === "all" ? [] : tagOptions.filter((t) => foldNote(t.name) === foldNote(draft.tag)).map((t) => t.id)}
            canEditContent={true}
            doneLabel="Hotovo"
            onToggleTag={(id) => {
              const tagName = tagOptions.find(t => t.id === id)?.name;
              if (!tagName) return;
              setDraft({ ...draft, tag: foldNote(draft.tag) === foldNote(tagName) ? "all" : tagName });
              setTagsOpen(false);
            }}
            onDone={() => setTagsOpen(false)}
          />
        </Dialog>
      )}
    </Dialog>
  );
}
