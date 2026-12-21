import { useState } from "react";
import {
  ArrowUp,
  AlignLeft,
  Check,
  ChevronDown,
  Sparkles,
  Briefcase,
  CalendarDays,
  ChevronRight,
  Flag,
  History,
  Layers,
  Pencil,
  Plus,
  ShoppingBag,
  Star,
  Sunrise,
  Tag,
  Trash2,
  Users,
} from "lucide-react";
import { Dialog, Field, Select } from "../../design/Controls.jsx";
import TagsPickerSheet from "../../components/task-drawer/TagsPickerSheet.jsx";
import { fold, labelDate, localDay, shortcut, uniqueTags } from "./model.js";
import { uuid4 } from "../../utils.js";
import "./quick.css";

const TABS = [
  { key: "new", label: "Zápis", icon: Pencil, tone: "green" },
  { key: "favorites", label: "Oblíbené", icon: Star, tone: "amber" },
  { key: "packs", label: "Sady", icon: Layers, tone: "violet" },
  { key: "history", label: "Historie", icon: History, tone: "blue" },
];

const PACK_THEMES = [
  { cls: "is-green", icon: Users },
  { cls: "is-violet", icon: Sunrise },
  { cls: "is-amber", icon: ShoppingBag },
  { cls: "is-blue", icon: Briefcase },
];

export default function QuickPanel({
  value,
  onChange,
  onClose,
  input,
  setInput,
  onSubmit,
  archived,
  active,
  prefs,
  savePrefs,
  canEdit,
  saving,
  error,
  tags = [],
  dueDate = "",
  setDueDate,
  priority,
  setPriority,
  description,
  setDescription,
  parsed = [],
  smart,
  setSmart,
  tagsRaw = "",
  setTagsRaw,
  onCreateTag,
}) {
  const [tab, setTab] = useState(value || "new");
  const [packDraft, setPackDraft] = useState(null);
  const [selectedPack, setSelectedPack] = useState(null);
  const [selected, setSelected] = useState([]);
  const [tagsOpen, setTagsOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(Boolean(priority || dueDate || description || tagsRaw));
  const [busy, setBusy] = useState(false);

  const activeNames = new Set(active.map((item) => fold(item.text)));
  const history = [...new Map(archived.map((item) => [fold(item.text), shortcut(item)])).values()];
  const currentTags = uniqueTags((tagsRaw || "").split(","));

  const add = async (items) => {
    if (busy || !canEdit) return;
    setBusy(true);
    try {
      if (await onSubmit(items)) onClose();
    } finally {
      setBusy(false);
    }
  };

  const favorite = (item) => {
    const existing = prefs.favorites.some((f) => fold(f.text) === fold(item.text));
    savePrefs({
      ...prefs,
      favorites: existing
        ? prefs.favorites.filter((f) => fold(f.text) !== fold(item.text))
        : [...prefs.favorites, shortcut(item)],
    });
  };

  const savePack = () => {
    const items = packDraft.text
      .split(/\r?\n/)
      .map((text) => text.trim())
      .filter(Boolean)
      .map((text) => ({ text }));
    if (!packDraft.name.trim() || !items.length) return;
    const pack = { id: packDraft.id || uuid4(), name: packDraft.name.trim(), items };
    if (savePrefs({ ...prefs, packs: [...prefs.packs.filter((p) => p.id !== pack.id), pack] })) {
      setPackDraft(null);
    }
  };

  const renderFavRow = (item, showStarToggle = false) => {
    const isFav = prefs.favorites.some((f) => fold(f.text) === fold(item.text));
    const exists = activeNames.has(fold(item.text));
    return (
      <div className="qq-qp-row" key={fold(item.text)}>
        {showStarToggle ? (
          <button
            type="button"
            className={`qq-qp-star ${isFav ? "is-on" : ""}`}
            aria-label={isFav ? "Odebrat z oblíbených" : "Přidat do oblíbených"}
            aria-pressed={isFav}
            onClick={() => favorite(item)}
          >
            <Star size={18} fill={isFav ? "currentColor" : "none"} />
          </button>
        ) : null}
        <div className="qq-qp-row-text">
          <strong>{item.text}</strong>
          {(item.priority || item.tags?.length > 0 || item.description) && (
            <small>
              {item.priority && (
                <Flag
                  size={12}
                  style={{ color: item.priority === "high" ? "#ef4444" : item.priority === "medium" ? "#f59e0b" : "#22c55e" }}
                  aria-hidden="true"
                />
              )}
              {item.tags?.length > 0 && <span>{item.tags.join(", ")}</span>}
              {!item.tags?.length && item.description && <span>{item.description}</span>}
            </small>
          )}
        </div>
        {exists ? (
          <span className="qq-qp-exists">Už v seznamu</span>
        ) : (
          <button
            type="button"
            className="qq-qp-plus"
            aria-label={`Přidat ${item.text}`}
            disabled={busy || !canEdit}
            onClick={() => add([item])}
          >
            <Plus size={18} />
          </button>
        )}
      </div>
    );
  };

  return (
    <Dialog open title="Rychlé přidání" className="qq-capture-dialog" onClose={onClose} footer={tab === "new" ? <div className="qq-dialog-split-foot"><button type="button" className="qq-ghost-btn" onClick={onClose}>Zavřít</button><button type="button" className="qq-primary-pill" disabled={!canEdit || !input.trim() || busy || saving} onClick={async () => {if (await onChange()) onClose();}}>{saving ? "Ukládám…" : parsed.length > 1 ? `Přidat · ${parsed.length}` : "Přidat"}<ArrowUp size={15}/></button></div> : undefined}>
      <div className="qq-qp">
        {/* 4 colored icon tile tabs matching zentero-rychle preview */}
        <div className="qq-qp-tabs" role="tablist" aria-label="Rychlé přidání">
          {TABS.map(({ key, label, icon: TabIcon, tone }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              className={`qq-qp-tab ${tab === key ? "is-active" : ""}`}
              onClick={() => setTab(key)}
            >
              <span className={`qq-qp-tile is-${tone}`} aria-hidden="true">
                <TabIcon size={17} strokeWidth={2} />
              </span>
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Tab: Zápis */}
        {tab === "new" && (
          <div className="qq-qp-section">
            <div className="qq-qp-capture">
              <textarea
                rows={3}
                disabled={saving}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={async (e) => {
                  if (e.key === "Enter" && !e.shiftKey && input.trim()) {
                    e.preventDefault();
                    if (await onChange()) onClose();
                  }
                }}
                placeholder="Co potřebuješ udělat?"
                aria-label="Co potřebuješ udělat?"
              />
              <div className="qq-qp-capture-bar">
                <div className="qq-qp-quick-chips">
                  <button
                    type="button"
                    className={`qq-qp-chip ${dueDate === localDay() ? "is-active" : ""}`}
                    onClick={() => setDueDate?.(dueDate === localDay() ? "" : localDay())}
                  >
                    <CalendarDays size={14} aria-hidden="true" />
                    Dnes
                  </button>
                  <button
                    type="button"
                    className={`qq-qp-chip ${dueDate === localDay(1) ? "is-active" : ""}`}
                    onClick={() => setDueDate?.(dueDate === localDay(1) ? "" : localDay(1))}
                  >
                    Zítra
                  </button>
                  <button
                    type="button"
                    className={`qq-qp-chip ${currentTags.length > 0 ? "is-active" : ""}`}
                    onClick={() => setTagsOpen(true)}
                  >
                    <Tag size={14} aria-hidden="true" />
                    {currentTags.length > 0 ? `Štítky · ${currentTags.length}` : "Štítek"}
                  </button>
                </div>
                <button type="button" className="qq-qp-chip qq-more-fields" aria-expanded={detailsOpen} onClick={() => setDetailsOpen(v => !v)}><AlignLeft size={14}/> Podrobnosti <ChevronDown size={14}/></button>
              </div>
            </div>
            {detailsOpen && <div className="qq-qp-details">
              <div className="qq-form-pair">
                <Field label="Vlastní termín"><input type="date" className="detail-input" value={dueDate} onChange={e => setDueDate(e.target.value)}/></Field>
                <Field label="Priorita"><Select aria-label="Priorita" value={priority || "none"} onChange={value => setPriority(value === "none" ? null : value)} options={[{value:"none",label:"Bez priority"},{value:"low",label:"Nízká",dot:"#22c55e"},{value:"medium",label:"Střední",dot:"#f59e0b"},{value:"high",label:"Vysoká",dot:"#ef4444"}]}/></Field>
              </div>
              <Field label="Popis"><textarea className="detail-input" rows={2} placeholder="Přidej podrobnosti nebo kontext…" value={description} onChange={e=>setDescription(e.target.value)}/></Field>
              <div className="qq-field-block"><span className="qq-field-label">Štítky</span><button type="button" className="qq-picker-row" onClick={()=>setTagsOpen(true)}><Tag size={16}/><span className="qq-picker-row-val">{currentTags.length ? currentTags.join(", ") : "Vybrat štítky…"}</span><ChevronRight size={16}/></button></div>
            </div>}
            {input.trim() && parsed.length > 0 ? <div className="qq-capture-preview"><div className="qq-qp-subhead"><strong><Sparkles size={15}/> Náhled zápisu · {parsed.length}</strong><button type="button" className="qq-qp-link" aria-pressed={smart} onClick={()=>setSmart(!smart)}>{smart ? "Původní text" : "Chytré zadání"}</button></div>{parsed.slice(0,4).map((item,i)=><div className="qq-preview-item" key={i}><Check size={14}/><span>{item.text}<small>{[item.dueDate && labelDate(item.dueDate),item.priority && ({high:"Vysoká",medium:"Střední",low:"Nízká"})[item.priority],...(item.tags || [])].filter(Boolean).join(" · ")}</small></span></div>)}{parsed.length > 4 && <small>+ {parsed.length - 4} dalších položek</small>}</div> : <p className="qq-qp-hint">Každý řádek vytvoří jednu položku. Zápis rozpoznává i termín, štítky a prioritu.</p>}

            {prefs.favorites.length > 0 && (
              <div className="qq-qp-fav-preview">
                <div className="qq-qp-subhead">
                  <strong>Oblíbené položky</strong>
                  <button type="button" className="qq-qp-link" onClick={() => setTab("favorites")}>
                    Všechny <ChevronRight size={14} aria-hidden="true" />
                  </button>
                </div>
                <div className="qq-qp-list">
                  {prefs.favorites.slice(0, 3).map((item) => renderFavRow(item, false))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Tab: Oblíbené */}
        {tab === "favorites" && (
          <div className="qq-qp-section">
            <div className="qq-qp-subhead"><strong>Oblíbené položky</strong></div>
            <p className="qq-qp-hint">Hvězdičku přidáš i přes tři tečky u položky.</p>
            {prefs.favorites.length ? (
              <div className="qq-qp-list">
                {prefs.favorites.map((item) => renderFavRow(item, true))}
              </div>
            ) : (
              <div className="qq-panel-empty">
                <Star size={24} />
                <strong>Zatím žádné oblíbené</strong>
                <small>Přidej často používanou položku z historie nebo nabídky u položky.</small>
              </div>
            )}
          </div>
        )}

        {/* Tab: Sady */}
        {tab === "packs" && (
          <div className="qq-qp-section">
            {packDraft ? (
              <>
                <Field label="Název sady">
                  <input
                    className="detail-input"
                    value={packDraft.name}
                    onChange={(e) => setPackDraft({ ...packDraft, name: e.target.value })}
                  />
                </Field>
                <Field label="Položky sady">
                  <textarea
                    className="detail-input"
                    rows={5}
                    value={packDraft.text}
                    onChange={(e) => setPackDraft({ ...packDraft, text: e.target.value })}
                  />
                </Field>
                <div className="qq-dialog-split-foot">
                  <button type="button" className="qq-ghost-btn" onClick={() => setPackDraft(null)}>Zrušit</button>
                  <button
                    type="button"
                    className="qq-primary-pill"
                    disabled={!packDraft.name.trim() || !packDraft.text.trim()}
                    onClick={savePack}
                  >
                    Uložit sadu
                  </button>
                </div>
              </>
            ) : selectedPack ? (
              <>
                <div className="qq-qp-subhead">
                  <strong>{selectedPack.name}</strong>
                  <div style={{ display: "flex", gap: 4 }}>
                    <button
                      type="button"
                      className="qq-qp-icon-sm"
                      aria-label="Upravit sadu"
                      onClick={() => {
                        setPackDraft({
                          id: selectedPack.id,
                          name: selectedPack.name,
                          text: selectedPack.items.map((i) => i.text).join("\n"),
                        });
                        setSelectedPack(null);
                      }}
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      type="button"
                      className="qq-qp-icon-sm is-danger"
                      aria-label="Smazat sadu"
                      onClick={() => {
                        savePrefs({ ...prefs, packs: prefs.packs.filter((p) => p.id !== selectedPack.id) });
                        setSelectedPack(null);
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
                <div className="qq-qp-list">
                  {selectedPack.items.map((item, index) => (
                    <label className="qq-qp-row" key={index} style={{ cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={selected.includes(index)}
                        disabled={activeNames.has(fold(item.text))}
                        onChange={(e) =>
                          setSelected(
                            e.target.checked ? [...selected, index] : selected.filter((i) => i !== index),
                          )
                        }
                      />
                      <span className="qq-qp-row-text"><strong>{item.text}</strong></span>
                      {activeNames.has(fold(item.text)) && <span className="qq-qp-exists">Už v seznamu</span>}
                    </label>
                  ))}
                </div>
                <div className="qq-dialog-split-foot">
                  <button type="button" className="qq-ghost-btn" onClick={() => setSelectedPack(null)}>Zpět</button>
                  <button
                    type="button"
                    className="qq-primary-pill"
                    disabled={!selected.length || busy || !canEdit}
                    onClick={() => add(selected.map((i) => selectedPack.items[i]))}
                  >
                    Přidat vybrané · {selected.length}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="qq-qp-subhead">
                  <strong>Moje sady</strong>
                  <button
                    type="button"
                    className="qq-qp-link"
                    onClick={() => setPackDraft({ name: "", text: "" })}
                  >
                    <Plus size={14} aria-hidden="true" /> Nová sada
                  </button>
                </div>
                {prefs.packs.length ? (
                  <div className="qq-pack-grid">
                    {prefs.packs.map((pack, idx) => {
                      const theme = PACK_THEMES[idx % PACK_THEMES.length];
                      const PackIcon = theme.icon;
                      const readyCount = pack.items.filter((it) => !activeNames.has(fold(it.text))).length;
                      return (
                        <button
                          key={pack.id}
                          type="button"
                          className={`qq-pack-card ${theme.cls}`}
                          onClick={() => {
                            setSelectedPack(pack);
                            setSelected(
                              pack.items.map((_, i) => i).filter((i) => !activeNames.has(fold(pack.items[i].text))),
                            );
                          }}
                        >
                          <div className="qq-pack-art" aria-hidden="true">
                            <span className="qq-pack-icon"><PackIcon size={17} /></span>
                          </div>
                          <div className="qq-pack-body">
                            <strong>{pack.name}</strong>
                            <small>{readyCount} z {pack.items.length} k přidání</small>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="qq-panel-empty">
                    <Layers size={24} />
                    <strong>Zatím žádné sady</strong>
                    <small>Vytvoř si sadu opakujících se položek, třeba „Na nákup“.</small>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* Tab: Historie */}
        {tab === "history" && (
          <div className="qq-qp-section">
            <div className="qq-settings"><Field label="Tah prstem doprava"><Select aria-label="Tah prstem doprava" value={prefs.rightSwipe || "off"} onChange={rightSwipe=>savePrefs({...prefs,rightSwipe})} options={[{value:"off",label:"Vypnuto"},{value:"menu",label:"Zobrazit nabídku"},{value:"tomorrow",label:"Přesunout na zítra"}]}/></Field></div>
            <div className="qq-qp-subhead"><strong>Znovu z archivu</strong></div>
            <p className="qq-qp-hint">Nová kopie si ponechá štítky a prioritu. Původní termín se nepřenese.</p>
            {history.length ? (
              <div className="qq-qp-list">
                {history.map((item) => renderFavRow(item, true))}
              </div>
            ) : (
              <div className="qq-panel-empty">
                <History size={24} />
                <strong>Historie je prázdná</strong>
              </div>
            )}
          </div>
        )}

        {error && <p className="qq-danger" role="alert">{error}</p>}
      </div>

      {tagsOpen && (
        <Dialog open title="Štítky" subtitle={input?.trim() || undefined} className="zt-tags-dialog" onClose={() => setTagsOpen(false)}>
          <TagsPickerSheet
            tags={tags}
            selectedIds={tags
              .filter((tg) => currentTags.some((n) => fold(n) === fold(tg.name)))
              .map((tg) => tg.id)}
            canEditContent={canEdit}
            onToggleTag={(tagName) => {
              const exists = currentTags.some((n) => fold(n) === fold(tagName));
              setTagsRaw?.((exists ? currentTags.filter((n) => fold(n) !== fold(tagName)) : [...currentTags, tagName]).join(", "));
            }}
            onCreateTag={(name, color) => {
              const trimmed = name.trim();
              if (!trimmed || !canEdit) return;
              onCreateTag?.(trimmed, color);
              if (!currentTags.some((n) => fold(n) === fold(trimmed))) {
                setTagsRaw?.([...currentTags, trimmed].join(", "));
              }
            }}
            onDone={() => setTagsOpen(false)}
          />
        </Dialog>
      )}
    </Dialog>
  );
}
