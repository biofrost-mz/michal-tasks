import React, { useMemo, useState } from "react";
import { Check, Plus } from "lucide-react";
import "./tags-picker-sheet.css";

/**
 * Shared Štítky picker modal body (search/create, Vše / Vybrané tabs,
 * colored dot rows, checkmark, Hotovo button).
 * Works with either `task` (uses task.tagIds) or explicit `selectedIds`.
 */
export default function TagsPickerSheet({
  task,
  selectedIds: selectedIdsProp,
  tags = [],
  canEditContent,
  onToggleTag,
  onCreateTag,
  onDone,
  doneLabel = "Hotovo",
}) {
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState("all");

  const selectedIds = useMemo(
    () => selectedIdsProp ?? task?.tagIds ?? [],
    [selectedIdsProp, task?.tagIds],
  );
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const trimmed = query.trim();
  const normalized = trimmed.toLowerCase();

  const visibleTags = useMemo(() => {
    return tags.filter((tg) => {
      if (tab === "selected" && !selectedSet.has(tg.id)) return false;
      if (normalized && !tg.name.toLowerCase().includes(normalized)) return false;
      return true;
    });
  }, [tags, tab, selectedSet, normalized]);

  const exactMatch = useMemo(
    () => !!trimmed && tags.some((tg) => tg.name.trim().toLowerCase() === normalized),
    [tags, trimmed, normalized]
  );

  const handleCreate = () => {
    if (!trimmed || !canEditContent) return;
    onCreateTag?.(trimmed);
    setQuery("");
  };

  return (
    <div className="td-tags-sheet">
      <input
        type="search"
        className="td-tag-search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && trimmed && !exactMatch && canEditContent && onCreateTag) {
            e.preventDefault();
            handleCreate();
          }
        }}
        placeholder="Hledat nebo vytvořit..."
        aria-label="Hledat nebo vytvořit štítek"
        data-no-autofocus
      />

      <div className="td-seg" role="tablist" aria-label="Filtr štítků">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "all"}
          className={tab === "all" ? "active" : ""}
          onClick={() => setTab("all")}
        >
          Vše
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "selected"}
          className={tab === "selected" ? "active" : ""}
          onClick={() => setTab("selected")}
        >
          Vybrané ({selectedIds.length})
        </button>
      </div>

      <div className="td-tag-list" role="listbox" aria-multiselectable="true">
        {trimmed && !exactMatch && canEditContent && onCreateTag && (
          <button
            type="button"
            className="td-tag-item td-tag-create"
            onClick={handleCreate}
          >
            <Plus size={16} aria-hidden="true" />
            <span>Vytvořit štítek „{trimmed}“</span>
          </button>
        )}

        {visibleTags.length === 0 ? (
          <p className="td-empty-note">
            {tab === "selected" ? "Zatím nejsou vybrané žádné štítky." : "Žádné odpovídající štítky."}
          </p>
        ) : (
          visibleTags.map((tg) => {
            const isSelected = selectedSet.has(tg.id);
            return (
              <button
                key={tg.id}
                type="button"
                role="option"
                aria-selected={isSelected}
                data-selected={isSelected ? "true" : undefined}
                disabled={!canEditContent}
                className="td-tag-item"
                onClick={() => onToggleTag?.(tg.id)}
              >
                <span
                  className="td-tag-dot"
                  style={{ background: tg.color || "var(--zt-action)" }}
                  aria-hidden="true"
                />
                <span className="td-tag-name">{tg.name}</span>
                {isSelected && <Check size={16} className="td-tag-check" aria-hidden="true" />}
              </button>
            );
          })
        )}
      </div>

      <div className="td-sheet-inline-foot">
        <button type="button" className="td-primary-pill" onClick={onDone}>
          {doneLabel}
        </button>
      </div>
    </div>
  );
}
