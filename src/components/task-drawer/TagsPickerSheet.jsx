import React, { useMemo, useRef, useState } from "react";
import { Check, Pipette, Plus, Search } from "lucide-react";
import "./tags-picker-sheet.css";

const TAG_SWATCHES = [
  "#00783D",
  "#10B981",
  "#84CC16",
  "#EAB308",
  "#F97316",
  "#EC4899",
  "#8B5CF6",
  "#0EA5E9",
];

function formatSelectedCount(count) {
  if (count === 0) return "Nevybrán žádný";
  if (count === 1) return "Vybrán 1 štítek";
  if (count < 5) return `Vybrány ${count} štítky`;
  return `Vybráno ${count} štítků`;
}

/**
 * Shared Štítky picker modal body (Frosted Alabaster / Obsidian Glass,
 * hairline-separated rows, Vše / Vybrané segmented toggle, inline creation
 * card with swatch & custom color picker, Czech count + Hotovo footer).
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
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState(TAG_SWATCHES[0]);
  const createInputRef = useRef(null);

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
    [tags, trimmed, normalized],
  );

  const canCreate = Boolean(canEditContent && onCreateTag);

  const openCreateCard = (prefill = "") => {
    if (!canCreate) return;
    setNewName(prefill);
    setCreateOpen(true);
    setTimeout(() => {
      createInputRef.current?.focus?.({ preventScroll: true });
    }, 10);
  };

  const handleToggleCreate = () => {
    if (createOpen) {
      setCreateOpen(false);
    } else {
      openCreateCard(trimmed && !exactMatch ? trimmed : "");
    }
  };

  const handleSubmitCreate = () => {
    const label = newName.trim();
    if (!label || !canCreate) return;
    onCreateTag?.(label, newColor);
    setNewName("");
    setQuery("");
    setCreateOpen(false);
  };

  const previewName = newName.trim() || "Nový štítek";

  return (
    <div className="td-tags-sheet">
      <div className="td-tags-controls">
        <div className="td-tag-search-row">
          <div className="td-tag-search-wrap">
            <Search size={14} className="td-tag-search-icon" aria-hidden="true" />
            <input
              type="search"
              className="td-tag-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && trimmed && !exactMatch && canCreate) {
                  e.preventDefault();
                  openCreateCard(trimmed);
                }
              }}
              placeholder="Hledat štítek…"
              aria-label="Hledat štítek"
              data-no-autofocus
            />
          </div>
          {canCreate && (
            <button
              type="button"
              className={`td-tag-new-btn ${createOpen ? "is-active" : ""}`}
              aria-expanded={createOpen}
              aria-label={createOpen ? "Zavřít tvorbu štítku" : "Nový štítek"}
              title={createOpen ? "Zavřít tvorbu štítku" : "Nový štítek"}
              onClick={handleToggleCreate}
            >
              <Plus size={16} strokeWidth={2.2} aria-hidden="true" />
            </button>
          )}
        </div>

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
            <span>Vybrané</span>
            <span className="td-seg-count">{selectedIds.length}</span>
          </button>
        </div>
      </div>

      <div className="td-tags-scroll">
        {canCreate && createOpen && (
          <div className="td-tag-create-card" role="region" aria-label="Vytvořit nový štítek">
            <div className="td-tag-create-top">
              <span className="td-tag-create-label">Nový štítek</span>
              <span
                className="td-tag-create-preview"
                style={{ "--preview-color": newColor }}
              >
                <span
                  className="td-tag-create-preview-dot"
                  style={{ background: newColor }}
                  aria-hidden="true"
                />
                <span>{previewName}</span>
              </span>
            </div>

            <input
              ref={createInputRef}
              type="text"
              className="td-tag-create-input"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleSubmitCreate();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  e.stopPropagation();
                  setCreateOpen(false);
                }
              }}
              placeholder="Název štítku…"
              aria-label="Název nového štítku"
            />

            <div className="td-tag-swatches" role="radiogroup" aria-label="Barva štítku">
              {TAG_SWATCHES.map((hex) => {
                const isActive = newColor.toLowerCase() === hex.toLowerCase();
                return (
                  <button
                    key={hex}
                    type="button"
                    role="radio"
                    aria-checked={isActive}
                    aria-label={`Barva ${hex}`}
                    title={hex}
                    className={`td-tag-swatch ${isActive ? "is-active" : ""}`}
                    style={{ background: hex }}
                    onClick={() => setNewColor(hex)}
                  />
                );
              })}
              {(() => {
                const isCustomColor = !TAG_SWATCHES.some(
                  (hex) => hex.toLowerCase() === newColor.toLowerCase(),
                );
                return (
                  <label
                    className={`td-tag-swatch-custom ${isCustomColor ? "is-active" : ""}`}
                    style={isCustomColor ? { "--custom-color": newColor } : undefined}
                    title="Vlastní barva"
                  >
                    <Pipette size={12} strokeWidth={2.1} aria-hidden="true" />
                    <input
                      type="color"
                      value={newColor}
                      aria-label="Vlastní barva štítku"
                      onChange={(e) => setNewColor(e.target.value)}
                    />
                  </label>
                );
              })()}
            </div>

            <div className="td-tag-create-actions">
              <button
                type="button"
                className="td-tag-create-cancel"
                onClick={() => setCreateOpen(false)}
              >
                Zrušit
              </button>
              <button
                type="button"
                className="td-tag-create-submit"
                disabled={!newName.trim()}
                onClick={handleSubmitCreate}
              >
                Vytvořit a přidat
              </button>
            </div>
          </div>
        )}

        {trimmed && !exactMatch && canCreate && !createOpen && (
          <button
            type="button"
            className="td-tag-quick-create"
            onClick={() => openCreateCard(trimmed)}
          >
            <Plus size={14} aria-hidden="true" />
            <span>Vytvořit štítek „{trimmed}“ s výběrem barvy…</span>
          </button>
        )}

        <div className="td-tag-list" role="listbox" aria-multiselectable="true">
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
                  <span className="td-tag-check" aria-hidden="true">
                    {isSelected && <Check size={11} strokeWidth={3} />}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>

      <div className="td-sheet-inline-foot">
        <span className="td-tags-foot-info">{formatSelectedCount(selectedIds.length)}</span>
        <button type="button" className="td-primary-pill" onClick={onDone}>
          {doneLabel}
        </button>
      </div>
    </div>
  );
}
