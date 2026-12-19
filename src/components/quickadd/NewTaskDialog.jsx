// Okno „Nový úkol“ v novém stylu (etapa 9). Stav a ukládání zůstávají v QuickAdd.jsx,
// tady je jen vzhled z primitiv nového designu (Dialog, Field, SegmentedControl, Button).
import React, { useState } from "react";
import {
  ArrowLeft, CalendarDays, ClipboardList, GitMerge, Plus, SkipForward, Sparkles, TriangleAlert, X,
} from "lucide-react";
import { DesignRoot } from "../../design/DesignRoot.jsx";
import { Dialog, Field, IconButton, SegmentedControl } from "../../design/Controls.jsx";
import Button from "../ui/Button.jsx";
import { STATUSES, PRIORITIES } from "../../constants.js";
import { allowed, workspacePilot } from "../../context/workspacePreferences.js";
import "./newtask.css";

const ICON = { size: 16, strokeWidth: 1.75, "aria-hidden": true };
const STATUS_OPTIONS = Object.entries(STATUSES).map(([value, s]) => ({ value, label: s.label }));
const PRIORITY_OPTIONS = [{ value: "none", label: "Žádná" }, ...Object.entries(PRIORITIES).map(([value, p]) => ({ value, label: p.label }))];

// Prohlížeč může mít jiný jazyk než aplikaci; datum proto ukazujeme sami česky.
const czDate = (iso) => {
  const [y, mo, d] = iso.split("-").map(Number);
  if (!y || !mo || !d) return iso;
  return new Date(y, mo - 1, d).toLocaleDateString("cs-CZ", { weekday: "short", day: "numeric", month: "numeric", year: y === new Date().getFullYear() ? undefined : "numeric" });
};

function Chip({ active, color, children, ...props }) {
  return (
    <button type="button" className="nt-chip" aria-pressed={active} style={color ? { "--chip": color } : undefined} {...props}>
      {children}
    </button>
  );
}

function SectionHead({ children, action }) {
  return (
    <div className="nt-head">
      <span className="nt-label">{children}</span>
      {action}
    </div>
  );
}

function InlineCreate({ name, placeholder, value, onChange, color, onColor, onSubmit, onCancel, label }) {
  return (
    <form className="nt-inline" onSubmit={onSubmit}>
      <input className="nt-input" name={name} autoComplete="off" autoFocus placeholder={placeholder} value={value}
        onChange={(e) => onChange(e.target.value)} aria-label={label} />
      <input type="color" className="nt-color" value={color} onChange={(e) => onColor(e.target.value)} aria-label="Barva" />
      <Button type="submit" size="sm" variant="primary">Vytvořit</Button>
      <IconButton label="Zrušit" icon={X} onClick={onCancel} />
    </form>
  );
}

function SuggestionCard({ t, m }) {
  const set = (fields) => m.updateSuggestedTask(t.id, fields);
  return (
    <li className="nt-card" data-off={!t.selected || undefined}>
      <div className="nt-card-head">
        <input type="checkbox" className="nt-check" checked={t.selected} onChange={() => set({ selected: !t.selected })}
          aria-label={t.selected ? "Nezakládat tento úkol" : "Založit tento úkol"} />
        <input className="nt-input nt-card-title" name="suggested-task-title" autoComplete="off" value={t.title}
          onChange={(e) => set({ title: e.target.value.slice(0, 200) })} disabled={!t.selected} placeholder="Název úkolu…" maxLength={200}
          aria-label="Název navrženého úkolu" />
      </div>
      {t.selected && (
        <div className="nt-card-body">
          <textarea className="nt-input" name="suggested-task-description" autoComplete="off" rows={2} value={t.description}
            onChange={(e) => set({ description: e.target.value })} placeholder="Popis (volitelný)" aria-label="Popis navrženého úkolu" />
          <div className="nt-grid2">
            <Field label="Projekt">
              <select className="nt-input" value={t.projectId || ""} onChange={(e) => set({ projectId: e.target.value || null })}>
                <option value="">Bez projektu</option>
                {m.projects.filter((p) => p.status === "active").map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
            <Field label="Priorita">
              <select className="nt-input" value={t.priority || ""} onChange={(e) => set({ priority: e.target.value || null })}>
                <option value="">Žádná</option>
                {Object.entries(PRIORITIES).map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Termín">
            <input type="date" className="nt-input" value={t.dueDate || ""} onChange={(e) => set({ dueDate: e.target.value })} />
          </Field>
          {t.duplicateOfTaskId && (
            <div className="nt-dup">
              <p><TriangleAlert {...ICON} /> Podobný otevřený úkol: <b>{t.duplicateOfTaskTitle}</b></p>
              <SegmentedControl label="Co s duplicitou" value={t.action} onChange={(action) => set({ action })}
                options={[
                  { value: "merge", label: <><GitMerge size={14} aria-hidden="true" /> Sloučit</> },
                  { value: "create", label: <><Plus size={14} aria-hidden="true" /> Nový</> },
                  { value: "skip", label: <><SkipForward size={14} aria-hidden="true" /> Přeskočit</> },
                ]} />
            </div>
          )}
        </div>
      )}
    </li>
  );
}

/** m = stav a obsluha z QuickAdd (viz volání v QuickAdd.jsx). */
export default function NewTaskDialog({ m }) {
  const [confirmClose, setConfirmClose] = useState(false);
  const dirty = Boolean(m.modalTitle.trim() || m.description.trim() || m.draftSubtasks.length || m.aiSuggestedTasks || m.aiInputText.trim());
  const requestClose = () => {
    if (dirty && !confirmClose) { setConfirmClose(true); return; }
    setConfirmClose(false);
    m.close();
  };
  const draftAllowed = allowed(m.space, "draft", m.projectId);
  const stepsAllowed = allowed(m.space, "steps", m.projectId);
  const activeProjects = m.projects.filter((p) => p.status === "active");
  const quickIds = m.quickProjects.map((p) => p.id);
  const otherProjects = activeProjects.filter((p) => !quickIds.includes(p.id));
  const quickTagIds = m.quickTags.map((t) => t.id);
  const otherTags = m.tags.filter((t) => !quickTagIds.includes(t.id));
  const review = Boolean(m.aiSuggestedTasks);
  const selectedCount = (m.aiSuggestedTasks || []).filter((t) => t.selected && t.action !== "skip").length;
  const memberName = m.assignee === m.userId ? "já" : m.workspaceMembers.find((x) => x.userId === m.assignee)?.displayName || "člen týmu";

  const footer = confirmClose ? (
    <>
      <span className="nt-confirm">Zahodit rozepsaný úkol?</span>
      <Button variant="secondary" onClick={() => setConfirmClose(false)}>Pokračovat</Button>
      <Button variant="danger" onClick={() => { setConfirmClose(false); m.close(); }}>Zahodit</Button>
    </>
  ) : review ? (
    <>
      <Button variant="ghost" onClick={m.cancelSuggestions}><ArrowLeft {...ICON} /> Zpět</Button>
      <Button variant="primary" onClick={m.saveSuggestions} disabled={!selectedCount}>
        Uložit {selectedCount > 1 ? `${selectedCount} úkoly` : "úkol"}
      </Button>
    </>
  ) : (
    <>
      <Button variant="ghost" onClick={() => m.create(true)}>Založit a otevřít detail</Button>
      <span className="nt-spacer" />
      <Button variant="secondary" onClick={requestClose}>Zrušit</Button>
      <Button variant="primary" onClick={() => m.create(false)}>Založit úkol</Button>
    </>
  );

  return (
    <DesignRoot settings={m.uiSettings} className="nt-root">
      <Dialog open onClose={requestClose} title={review ? "Návrh úkolů z AI" : "Nový úkol"} footer={footer}>
        <div
          className="nt"
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !review && e.target.tagName === "INPUT" && e.target.name === "task-title") {
              e.preventDefault();
              m.create(false);
            }
          }}
        >
          {review ? (
            <>
              {m.aiExplanation && (
                <div className="nt-ai-note"><Sparkles {...ICON} /><p>{m.aiExplanation}</p></div>
              )}
              <ul className="nt-cards">
                {m.aiSuggestedTasks.map((t) => <SuggestionCard key={t.id} t={t} m={m} />)}
              </ul>
            </>
          ) : (
            <>
              {workspacePilot && m.space.features.templates && m.space.templates.length > 0 && (
                <div className="nt-templates">
                  <Button variant="secondary" size="sm" aria-expanded={m.templateOpen} onClick={() => m.setTemplateOpen((v) => !v)}>
                    <ClipboardList {...ICON} /> Použít šablonu
                  </Button>
                  {m.templateOpen && (
                    <div className="nt-template-list">
                      {m.space.templates.map((tpl) => (
                        <button type="button" key={tpl.id} className="nt-template" onClick={() => m.applyTaskTemplate(tpl)}>
                          <span>{tpl.title}</span><small>{tpl.steps.length} podúkolů</small>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <Field label="Název">
                <input className="nt-input nt-title" name="task-title" autoComplete="off" autoFocus={!m.isMobile} value={m.modalTitle}
                  onChange={(e) => m.setModalTitle(e.target.value)} placeholder="Co je třeba udělat?" maxLength={200} />
              </Field>

              <section className="nt-ai" data-open={m.showAiDraft || undefined}>
                <Button variant="ghost" size="sm" className="nt-ai-toggle" disabled={!m.showAiDraft && !draftAllowed}
                  aria-expanded={m.showAiDraft} onClick={() => m.setShowAiDraft(!m.showAiDraft)}>
                  <Sparkles {...ICON} /> {m.showAiDraft ? "Skrýt návrh z AI" : "Navrhnout pomocí AI"}
                </Button>
                {!draftAllowed && <small className="nt-muted">Návrhy AI jsou vypnuté v předvolbách prostoru.</small>}
                {m.showAiDraft && (
                  <div className="nt-ai-panel">
                    <Field label="Zadání pro AI" hint="Napiš, co je potřeba, nebo vlož celý e-mail. AI navrhne projekt, štítky, prioritu, termín i podúkoly.">
                      <textarea className="nt-input" name="ai-task-input" autoComplete="off" rows={3} value={m.aiInputText}
                        onChange={(e) => m.setAiInputText(e.target.value)} />
                    </Field>
                    <div className="nt-row">
                      <SegmentedControl label="Délka návrhu" value={m.aiLength} onChange={m.setAiLength}
                        options={[{ value: "short", label: "Kratší" }, { value: "long", label: "Delší" }]} />
                      <Button variant="primary" size="sm" onClick={m.generateAiDraft} loading={m.aiLoading} disabled={!draftAllowed}>
                        <Sparkles {...ICON} /> {m.aiLoading ? "Navrhuji…" : "Navrhnout"}
                      </Button>
                    </div>
                  </div>
                )}
              </section>

              <section>
                <SectionHead action={!m.description && (
                  <Button variant="ghost" size="sm" onClick={() => m.setDescription(" ")}><Plus {...ICON} /> Přidat popis</Button>
                )}>Popis</SectionHead>
                {m.description ? (
                  <textarea className="nt-input" name="task-description" autoComplete="off" aria-label="Popis úkolu"
                    rows={m.description.split("\n").length > 5 ? 6 : 3} value={m.description}
                    onChange={(e) => m.setDescription(e.target.value)} placeholder="Podrobnosti k úkolu…" />
                ) : null}
              </section>

              <section>
                <SectionHead action={
                  <Button variant="ghost" size="sm" onClick={m.aiSubtasks} loading={m.aiSubtasksLoading}
                    disabled={!m.modalTitle.trim() || !stepsAllowed} title={stepsAllowed ? undefined : "Vypnuto v předvolbách prostoru"}>
                    <Sparkles {...ICON} /> {m.aiSubtasksLoading ? "Navrhuji…" : "Rozdělit pomocí AI"}
                  </Button>
                }>Podúkoly{m.draftSubtasks.length ? ` · ${m.draftSubtasks.length}` : ""}</SectionHead>
                {m.draftSubtasks.length > 0 && (
                  <ul className="nt-steps">
                    {m.draftSubtasks.map((s) => (
                      <li key={s.id}>
                        <span>{s.text}</span>
                        <IconButton label={`Odebrat podúkol ${s.text}`} icon={X} onClick={() => m.removeSubtask(s.id)} />
                      </li>
                    ))}
                  </ul>
                )}
                <div className="nt-add">
                  <input className="nt-input" type="text" value={m.newSubtaskText} aria-label="Nový podúkol" placeholder="Přidat podúkol (Enter)"
                    onChange={(e) => m.setNewSubtaskText(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); m.addSubtask(); } }} />
                  <IconButton label="Přidat podúkol" icon={Plus} onClick={m.addSubtask} disabled={!m.newSubtaskText.trim()} />
                </div>
              </section>

              <div className="nt-grid2">
                <section>
                  <SectionHead>Stav</SectionHead>
                  <SegmentedControl label="Stav" value={m.status} onChange={m.setStatus} options={STATUS_OPTIONS} />
                </section>
                <section>
                  <SectionHead>Priorita</SectionHead>
                  <SegmentedControl label="Priorita" value={m.priority || "none"} onChange={(v) => m.setPriority(v === "none" ? null : v)} options={PRIORITY_OPTIONS} />
                </section>
              </div>

              <section>
                <SectionHead action={!m.newProjOpen && (
                  <Button variant="ghost" size="sm" onClick={() => m.setNewProjOpen(true)}><Plus {...ICON} /> Nový projekt</Button>
                )}>Projekt</SectionHead>
                {m.newProjOpen && (
                  <InlineCreate name="new-project-name" label="Název nového projektu" placeholder="Název nového projektu…"
                    value={m.newProjName} onChange={m.setNewProjName} color={m.newProjColor} onColor={m.setNewProjColor}
                    onSubmit={m.createProject} onCancel={() => m.setNewProjOpen(false)} />
                )}
                <div className="nt-chips">
                  {m.quickProjects.map((p) => (
                    <Chip key={p.id ?? "none"} active={m.projectId === p.id} color={p.color} onClick={() => m.setProjectId(p.id)}>
                      {p.id ? p.name : "Bez projektu"}
                    </Chip>
                  ))}
                  {otherProjects.length > 0 && (
                    <select className="nt-input nt-select" aria-label="Další projekty" data-active={!quickIds.includes(m.projectId) || undefined}
                      value={quickIds.includes(m.projectId) ? "" : m.projectId || ""} onChange={(e) => m.setProjectId(e.target.value || null)}>
                      <option value="">Další projekty…</option>
                      {otherProjects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                  )}
                </div>
              </section>

              {workspacePilot && (m.assignee || m.reminder) && (
                <div className="nt-chips">
                  {m.assignee && <Chip active onClick={() => m.setAssignee(null)}>Řeší {memberName} ×</Chip>}
                  {m.reminder && (
                    <Chip active onClick={() => { m.setAutoReminder(false); m.setRemindAt(null); }}>
                      Připomenout {new Date(m.reminder).toLocaleString("cs-CZ", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" })} ×
                    </Chip>
                  )}
                </div>
              )}

              <section>
                <SectionHead>Termín</SectionHead>
                <div className="nt-chips">
                  <label className="nt-date" data-active={m.dueDate ? true : undefined}>
                    <CalendarDays {...ICON} />
                    <span aria-hidden="true">{m.dueDate ? czDate(m.dueDate) : "Vybrat datum"}</span>
                    <input type="date" lang="cs" value={m.dueDate} aria-label="Termín" onChange={(e) => m.setDueDate(e.target.value)}
                      onClick={m.openNativeDatePicker} />
                  </label>
                  <Chip onClick={() => m.setRelativeDate(0)}>Dnes</Chip>
                  <Chip onClick={() => m.setRelativeDate(1)}>Zítra</Chip>
                  {m.dueDate && <Chip onClick={() => m.setDueDate("")}>Bez termínu</Chip>}
                </div>
              </section>

              <section>
                <SectionHead action={!m.newTagOpen && (
                  <Button variant="ghost" size="sm" onClick={() => m.setNewTagOpen(true)}><Plus {...ICON} /> Nový štítek</Button>
                )}>Štítky</SectionHead>
                {m.newTagOpen && (
                  <InlineCreate name="new-tag-name" label="Název nového štítku" placeholder="Název nového štítku…"
                    value={m.newTagName} onChange={m.setNewTagName} color={m.newTagColor} onColor={m.setNewTagColor}
                    onSubmit={m.createTag} onCancel={() => m.setNewTagOpen(false)} />
                )}
                <div className="nt-chips">
                  {m.quickTags.map((tg) => (
                    <Chip key={tg.id} active={m.tagIds.includes(tg.id)} color={tg.color} onClick={() => m.toggleTag(tg.id)}>{tg.name}</Chip>
                  ))}
                  {m.tagIds.filter((id) => !quickTagIds.includes(id)).map((id) => {
                    const tg = m.tags.find((x) => x.id === id);
                    return tg ? <Chip key={id} active color={tg.color} onClick={() => m.toggleTag(id)}>{tg.name} ×</Chip> : null;
                  })}
                  {otherTags.length > 0 && (
                    <select className="nt-input nt-select" aria-label="Další štítky" value="" onChange={(e) => e.target.value && m.toggleTag(e.target.value)}>
                      <option value="">Další štítky…</option>
                      {otherTags.map((tg) => <option key={tg.id} value={tg.id}>{m.tagIds.includes(tg.id) ? `✓ ${tg.name}` : tg.name}</option>)}
                    </select>
                  )}
                  {!m.tags.length && !m.newTagOpen && <small className="nt-muted">Zatím žádné štítky.</small>}
                </div>
              </section>
            </>
          )}
        </div>
      </Dialog>
    </DesignRoot>
  );
}
