import { useState } from "react";
import { ArrowDownAZ, Archive, CalendarDays, CalendarPlus, CalendarRange, Folder, Layers, Pencil, Pin, RotateCcw, Sun, Tag } from "lucide-react";
import { Button } from "../../components/ui/index.js";
import { Dialog, Field, Select } from "../../design/Controls.jsx";
import { PickerRow } from "../../design/Choices.jsx";
import { ProjectGlyph } from "../../components/pickers/pickers.jsx";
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
    <Dialog open title="Filtry a řazení" onClose={onClose} footer={<>
      <Button variant="secondary" onClick={reset}>Vymazat filtry</Button>
      <Button onClick={() => { onApply(draft); onClose(); }}>Zobrazit</Button>
    </>}>
        <Field label="Zobrazit">
          <Select
            aria-label="Zobrazit"
            value={draft.filter}
            onChange={(v) => setDraft({ ...draft, filter: v })}
            options={[
              { value: "active", label: "Aktivní i rozepsané", icon: <Layers /> },
              { value: "pinned", label: "Připnuté", icon: <Pin /> },
              { value: "review", label: "K revizi", icon: <RotateCcw /> },
              { value: "archive", label: "Archiv", icon: <Archive /> },
            ]}
          />
        </Field>
        <Field label="Projekt">
          <Select
            aria-label="Projekt"
            value={draft.project}
            onChange={(v) => setDraft({ ...draft, project: v })}
            options={[
              { value: "all", label: "Všechny projekty", icon: <Layers /> },
              { value: "none", label: "Bez projektu", icon: <Folder /> },
              ...projects.map((p) => ({ value: p.id, label: p.name, icon: <ProjectGlyph project={p} /> })),
            ]}
          />
        </Field>
        <Field label="Stav">
          <Select
            aria-label="Stav"
            value={draft.status}
            onChange={(v) => setDraft({ ...draft, status: v })}
            options={[
              { value: "all", label: "Všechny stavy", icon: <Layers /> },
              ...Object.entries(NOTE_STATUSES).map(([value, s]) => ({ value, label: s.label, dot: s.color || "var(--zt-muted)" })),
            ]}
          />
        </Field>
        <Field label="Štítek">
          <PickerRow icon={Tag} empty={draft.tag === "all"} aria-label="Vybrat štítek" onClick={() => setTagsOpen(true)}>
            {draft.tag === "all" ? "Všechny štítky" : draft.tag}
          </PickerRow>
        </Field>
        <Field label="Období úpravy">
          <Select
            aria-label="Období úpravy"
            value={draft.period}
            onChange={(v) => setDraft({ ...draft, period: v })}
            options={[
              { value: "all", label: "Kdykoli", icon: <CalendarDays /> },
              { value: "today", label: "Dnes", icon: <Sun /> },
              { value: "week", label: "Posledních 7 dní", icon: <CalendarRange /> },
            ]}
          />
        </Field>
        <Field label="Řazení">
          <Select
            aria-label="Řazení"
            value={draft.sort}
            onChange={(v) => setDraft({ ...draft, sort: v })}
            options={[
              { value: "updated", label: "Naposledy upravené", icon: <Pencil /> },
              { value: "created", label: "Naposledy vytvořené", icon: <CalendarPlus /> },
              { value: "title", label: "Podle názvu", icon: <ArrowDownAZ /> },
            ]}
          />
        </Field>

      {tagsOpen && (
        <Dialog open title="Štítek" onClose={() => setTagsOpen(false)}>
          <TagsPickerSheet
            tags={tagOptions}
            selectedIds={draft.tag === "all" ? [] : tagOptions.filter((t) => foldNote(t.name) === foldNote(draft.tag)).map((t) => t.id)}
            single
            canEditContent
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
