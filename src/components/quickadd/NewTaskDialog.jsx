// Okno „Nový úkol“ v novém stylu (etapa 9). Stav a ukládání zůstávají v QuickAdd.jsx,
// tady je jen vzhled z primitiv nového designu (Dialog, Field, SegmentedControl, Button).
import React, { useRef, useState } from "react";
import {
  AlignLeft, ArrowLeft, Bell, CalendarDays, ChevronDown, ClipboardList, Flag, Folder, FolderPlus, GitMerge, Hourglass, ListChecks, Mail, Plus, Repeat,
  SkipForward, SlidersHorizontal, Sparkles, Tag, Timer, TriangleAlert, UserRound, X,
} from "lucide-react";
import { DesignRoot } from "../../design/DesignRoot.jsx";
import { Dialog, Field, IconButton, SegmentedControl, Select } from "../../design/Controls.jsx";
import { ActionList, ChoiceList, ChoiceTiles } from "../../design/Choices.jsx";
import Button from "../ui/Button.jsx";
import TagsPickerSheet from "../task-drawer/TagsPickerSheet.jsx";
import {
  DueChoice, ProjectChoice, ProjectGlyph, ReminderChoice, estimateOptions, priorityOptions, projectOptions, recurrenceOptions, statusOptions,
} from "../pickers/pickers.jsx";
import { dueText, formatMoment } from "../pickers/dates.js";
import { formatEstimate } from "../../utils/taskDetailFields.js";
import { allowed, workspacePilot } from "../../context/workspacePreferences.js";
import "./newtask.css";

const ICON = { size: 16, strokeWidth: 1.75, "aria-hidden": true };
// Rozbalovací nabídka nezná prázdnou hodnotu.
const named = (options) => options.map((o) => ({ ...o, value: o.value || "none" }));

// Dlaždice vlastnosti: všechny jsou stejně velké. Prázdná ukazuje název pole, vyplněná nad ním i hodnotu.
// ai = doplnila ji umělá inteligence.
function Tile({ icon, name, value, color, ai, ...props }) {
  return (
    <button type="button" className="nt-tile" data-set={Boolean(value) || undefined} data-ai={ai || undefined}
      aria-label={value ? `${name}: ${value}${ai ? ", návrh AI" : ""}` : name} {...props}>
      <span className="nt-tile-icon" style={value && color ? { color } : undefined} aria-hidden="true">{icon}</span>
      <span className="nt-tile-text">{value && <small>{name}</small>}<span>{value || name}</span></span>
    </button>
  );
}

function NewProject({ onCreate }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [color, setColor] = useState("#3b82f6");
  if (!open) return <ActionList actions={[{ label: "Nový projekt", icon: FolderPlus, tone: "var(--zt-action)", onClick: () => setOpen(true) }]} />;
  return (
    <form className="nt-inline" onSubmit={(e) => { e.preventDefault(); if (name.trim()) onCreate(name.trim(), color); }}>
      <input className="nt-input" name="new-project-name" autoComplete="off" autoFocus placeholder="Název projektu" aria-label="Název nového projektu"
        value={name} onChange={(e) => setName(e.target.value)} />
      <input type="color" className="nt-color" value={color} onChange={(e) => setColor(e.target.value)} aria-label="Barva projektu" />
      <Button type="submit" disabled={!name.trim()}>Vytvořit</Button>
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
              <Select value={t.projectId || "none"} options={named(projectOptions(m.projects.filter((p) => p.status === "active")))}
                onChange={(v) => set({ projectId: v === "none" ? null : v })} />
            </Field>
            <Field label="Priorita">
              <Select value={t.priority || "none"} options={named(priorityOptions)} onChange={(v) => set({ priority: v === "none" ? null : v })} />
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
  const { form, editField, aiFilled } = m;
  const [confirmClose, setConfirmClose] = useState(false);
  const [more, setMore] = useState(false);
  const [sheet, setSheet] = useState("");
  const [descOpen, setDescOpen] = useState(false);
  const [stepsOpen, setStepsOpen] = useState(false);
  const titleRef = useRef(null);
  const waitingRef = useRef(null);
  const review = Boolean(m.aiSuggestedTasks);
  const dirty = Boolean(form.title.trim() || form.description.trim() || form.subtasks.length || review || m.aiInputText.trim());
  const requestClose = () => {
    if (confirmClose) { setConfirmClose(false); return; }
    if (dirty) { setConfirmClose(true); return; }
    m.close();
  };
  const draftAllowed = allowed(m.space, "draft", form.projectId);
  const stepsAllowed = allowed(m.space, "steps", form.projectId);
  const selectedCount = (m.aiSuggestedTasks || []).filter((t) => t.selected && t.action !== "skip").length;
  const project = m.projects.find((p) => p.id === form.projectId);
  const chosenTags = m.tags.filter((t) => form.tagIds.includes(t.id));
  const memberName = (x) => (x.userId === m.userId ? "Já" : x.displayName || x.email || "Člen týmu");
  const assignee = m.workspaceMembers.find((x) => x.userId === m.assignee);
  const templates = workspacePilot && m.space.features.templates ? m.space.templates : [];
  const option = (list, value) => list.find((o) => o.value === value);
  const priority = form.priority && option(priorityOptions, form.priority);
  const status = option(statusOptions, form.status);
  const hasAi = Object.keys(aiFilled).length > 0;
  const back = () => setSheet("");
  // Výběr jedné hodnoty zavře stránku a vrátí se do formuláře.
  const pick = (save) => (value) => { save(value); back(); };

  const showDesc = descOpen || Boolean(form.description);
  const showSteps = stepsOpen || form.subtasks.length > 0;
  const extras = [
    { key: "status", icon: status.icon, name: "Stav", value: form.status === "todo" ? "" : status.label, color: status.color, ai: "status" in aiFilled },
    form.status === "waiting" && { key: "waiting", icon: <Hourglass />, name: "Čekám na", value: form.waitingFor?.trim(), ai: "waitingFor" in aiFilled },
    { key: "estimate", icon: <Timer />, name: "Odhad", value: m.estimateMinutes ? formatEstimate(m.estimateMinutes) : "" },
    { key: "recurrence", icon: <Repeat />, name: "Opakování", value: m.recurrence ? option(recurrenceOptions, m.recurrence).label : "" },
    { key: "reminder", icon: <Bell />, name: "Připomínka", value: m.reminder ? formatMoment(m.reminder) : "" },
    (m.workspaceMembers.length > 1 || m.assignee) && { key: "assignee", icon: <UserRound />, name: "Řešitel", value: m.assignee ? (assignee ? memberName(assignee) : "Člen týmu") : "" },
    // Popis a podúkoly se otevřou pod mřížkou, dlaždice zůstává na místě.
    { key: "description", icon: <AlignLeft />, name: "Popis", "aria-expanded": showDesc, onClick: () => setDescOpen(!descOpen) },
    { key: "steps", icon: <ListChecks />, name: "Podúkoly", "aria-expanded": showSteps, onClick: () => setStepsOpen(!stepsOpen) },
    { key: "text", icon: <Mail />, name: "Návrh z textu", disabled: !draftAllowed, onClick: () => m.setShowAiDraft(true) },
    templates.length > 0 && { key: "template", icon: <ClipboardList />, name: "Šablona" },
  ].filter(Boolean);
  // Co je nastavené pod „Další možnosti“, je vidět i po sbalení.
  const extrasText = extras.map((x) => x.value).filter(Boolean).join(" · ");

  const footer = confirmClose ? (
    <>
      <span className="nt-confirm">Zahodit rozepsaný úkol?</span>
      <Button variant="secondary" onClick={() => setConfirmClose(false)}>Pokračovat</Button>
      <Button variant="danger" onClick={m.close}>Zahodit</Button>
    </>
  ) : review ? (
    <>
      <Button variant="secondary" onClick={m.cancelSuggestions}><ArrowLeft {...ICON} /> Zpět</Button>
      <Button onClick={m.saveSuggestions} disabled={!selectedCount}>
        Uložit {selectedCount > 1 ? `${selectedCount} úkoly` : "úkol"}
      </Button>
    </>
  ) : (
    <>
      {/* Fokus hned v klepnutí, jinak iPhone po založení schová klávesnici. */}
      <Button variant="secondary" className="nt-half" onClick={() => { titleRef.current?.focus(); m.create("next"); }}>Založit a další</Button>
      <Button variant="secondary" className="nt-half" onClick={() => m.create("open")}>Založit a otevřít</Button>
      <Button className="nt-main" onClick={() => m.create()}>Založit úkol</Button>
    </>
  );

  return (
    <DesignRoot settings={m.uiSettings} className="nt-root">
      <Dialog open onClose={requestClose} title={review ? "Návrh úkolů z AI" : "Nový úkol"} footer={footer} initialFocus={m.isMobile ? undefined : titleRef}>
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
            <div className="nt-title">
              <input ref={titleRef} name="task-title" autoComplete="off" value={form.title} placeholder="Název úkolu" aria-label="Název úkolu" maxLength={200}
                onChange={(e) => editField("title", e.target.value)} onBlur={m.commitTyped}
                onKeyDown={(e) => {
                  if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
                  e.preventDefault();
                  m.create(e.metaKey || e.ctrlKey ? "next" : e.shiftKey ? "open" : "");
                }} />
              <button type="button" className="nt-ai" aria-label="Doplnit pomocí AI" title={draftAllowed ? "Doplnit pomocí AI" : "Návrhy AI jsou vypnuté v předvolbách prostoru"}
                aria-busy={m.aiLoading || undefined} disabled={!draftAllowed || m.aiLoading}
                onClick={() => (form.title.trim() ? m.generateAiDraft("title") : m.setShowAiDraft(true))}>
                <Sparkles aria-hidden="true" />
              </button>
            </div>
            <div className="nt-hint" role="status">
              {m.aiLoading ? "AI doplňuje…"
                : hasAi ? <><span>Čárkovaně navrhla AI</span> <button type="button" onClick={m.undoAi}>Zrušit návrh</button></>
                : m.addedTitle ? <>Založeno: {m.addedTitle}</>
                : null}
            </div>

            <div className="nt-tiles">
              <Tile icon={<ProjectGlyph project={project} />} name="Projekt" value={project?.name} ai={"projectId" in aiFilled} onClick={() => setSheet("project")} />
              <Tile icon={<CalendarDays />} name="Termín" value={dueText(form.dueDate)} ai={"dueDate" in aiFilled} onClick={() => setSheet("due")} />
              <Tile icon={priority ? priority.icon : <Flag />} name="Priorita" value={priority?.label} color={priority?.color} ai={"priority" in aiFilled} onClick={() => setSheet("priority")} />
              <Tile icon={<Tag />} name="Štítky" value={chosenTags.length > 2 ? `${chosenTags[0].name} +${chosenTags.length - 1}` : chosenTags.map((t) => t.name).join(", ")}
                color={chosenTags[0]?.color} ai={"tagIds" in aiFilled} onClick={() => setSheet("tags")} />
            </div>
            <button type="button" className="nt-more" aria-expanded={more} aria-label={!more && extrasText ? `Další možnosti: ${extrasText}` : undefined} data-ai={(!more && "status" in aiFilled) || undefined} onClick={() => setMore(!more)}>
              <SlidersHorizontal aria-hidden="true" />
              <span>Další možnosti</span>
              {!more && extrasText && <small>{extrasText}</small>}
              <ChevronDown aria-hidden="true" />
            </button>
            {more && (
              <div className="nt-tiles">
                {extras.map(({ key, ...x }) => <Tile key={key} onClick={() => setSheet(key)} {...x} />)}
              </div>
            )}

            {showDesc && (
              <Field label={"description" in aiFilled ? "Popis · návrh AI" : "Popis"}>
                <textarea className="nt-input" name="task-description" autoComplete="off" autoFocus={descOpen}
                  rows={form.description.split("\n").length > 5 ? 6 : 3} value={form.description}
                  onChange={(e) => editField("description", e.target.value)} placeholder="Podrobnosti k úkolu" />
              </Field>
            )}

            {showSteps && (
              <section className="nt-steps-box">
                <div className="nt-head">
                  <span className="zt-group-label">Podúkoly{form.subtasks.length ? ` · ${form.subtasks.length}` : ""}{"subtasks" in aiFilled ? " · návrh AI" : ""}</span>
                  <Button variant="ghost" size="sm" onClick={m.aiSubtasks} loading={m.aiSubtasksLoading}
                    disabled={!form.title.trim() || !stepsAllowed} title={stepsAllowed ? undefined : "Vypnuto v předvolbách prostoru"}>
                    <Sparkles {...ICON} /> {m.aiSubtasksLoading ? "Navrhuji…" : "Rozdělit pomocí AI"}
                  </Button>
                </div>
                {form.subtasks.length > 0 && (
                  <ul className="nt-steps">
                    {form.subtasks.map((s) => (
                      <li key={s.id}>
                        <span>{s.text}</span>
                        <IconButton label={`Odebrat podúkol ${s.text}`} icon={X} onClick={() => m.removeSubtask(s.id)} />
                      </li>
                    ))}
                  </ul>
                )}
                <div className="nt-add">
                  <input className="nt-input" type="text" value={m.newSubtaskText} aria-label="Nový podúkol" placeholder="Přidat podúkol" autoFocus={stepsOpen}
                    onChange={(e) => m.setNewSubtaskText(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); m.addSubtask(); } }} />
                  <IconButton label="Přidat podúkol" icon={Plus} onClick={m.addSubtask} disabled={!m.newSubtaskText.trim()} />
                </div>
              </section>
            )}

            <Dialog open={sheet === "project"} title="Projekt" onClose={back}>
              <ProjectChoice projects={m.projects.filter((p) => p.status === "active")} value={form.projectId || ""} onChange={pick((v) => editField("projectId", v || null))} />
              <NewProject onCreate={(name, color) => { if (m.createProject(name, color)) back(); }} />
            </Dialog>
            <Dialog open={sheet === "due"} title="Termín" onClose={back}>
              <DueChoice value={form.dueDate} onChange={pick((v) => editField("dueDate", v || ""))} />
            </Dialog>
            <Dialog open={sheet === "priority"} title="Priorita" onClose={back}>
              <ChoiceList label="Priorita" options={priorityOptions} value={form.priority || ""} onChange={pick((v) => editField("priority", v || null))} />
            </Dialog>
            <Dialog open={sheet === "tags"} title="Štítky" onClose={back}>
              <TagsPickerSheet selectedIds={form.tagIds} tags={m.tags} canEditContent onDone={back} onCreateTag={m.createTag}
                onToggleTag={(id) => editField("tagIds", form.tagIds.includes(id) ? form.tagIds.filter((x) => x !== id) : [...form.tagIds, id])} />
            </Dialog>
            <Dialog open={sheet === "status"} title="Stav" onClose={back}>
              <ChoiceList label="Stav" options={statusOptions} value={form.status}
                onChange={(v) => { editField("status", v); setSheet(v === "waiting" ? "waiting" : ""); }} />
            </Dialog>
            <Dialog open={sheet === "waiting"} title="Čekám na" icon={Hourglass} onClose={back} initialFocus={waitingRef} footer={<Button onClick={back}>Hotovo</Button>}>
              <Field label="Na koho nebo na co čekám" hint="Nepovinné, můžeš doplnit později.">
                <input ref={waitingRef} className="nt-input" name="waiting-for" autoComplete="off" maxLength={200} value={form.waitingFor || ""}
                  onChange={(e) => editField("waitingFor", e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); back(); } }} />
              </Field>
            </Dialog>
            <Dialog open={sheet === "estimate"} title="Odhad" onClose={back}>
              <ChoiceTiles label="Odhad" options={estimateOptions} value={m.estimateMinutes} onChange={pick(m.setEstimateMinutes)} />
            </Dialog>
            <Dialog open={sheet === "recurrence"} title="Opakování" onClose={back}>
              <ChoiceList label="Opakování" options={recurrenceOptions} value={m.recurrence || ""} onChange={pick((v) => m.setRecurrence(v || null))} />
            </Dialog>
            <Dialog open={sheet === "reminder"} title="Připomínka" onClose={back}>
              <ReminderChoice value={m.reminder} onChange={pick(m.setReminder)} />
            </Dialog>
            <Dialog open={sheet === "assignee"} title="Řešitel" onClose={back}>
              <ChoiceList label="Řešitel" value={m.assignee || ""} onChange={pick((v) => m.setAssignee(v || null))}
                options={[{ value: "", label: "Nepřiřazeno", icon: <UserRound /> }, ...m.workspaceMembers.map((x) => ({ value: x.userId, label: memberName(x), icon: <UserRound /> }))]} />
            </Dialog>
            <Dialog open={sheet === "template"} title="Šablona" icon={ClipboardList} onClose={back}>
              <ActionList actions={templates.map((tpl) => ({ label: tpl.title, icon: ClipboardList, onClick: () => { m.applyTaskTemplate(tpl); back(); } }))} />
            </Dialog>
            <Dialog open={m.showAiDraft} title="Návrh z textu" onClose={() => m.setShowAiDraft(false)} footer={
              <Button onClick={() => m.generateAiDraft("text")} loading={m.aiLoading} disabled={!draftAllowed || !m.aiInputText.trim()}>
                <Sparkles {...ICON} /> {m.aiLoading ? "Navrhuji…" : "Navrhnout"}
              </Button>
            }>
              <Field label="Zadání nebo e-mail" hint="AI doplní projekt, termín, prioritu, štítky i podúkoly. Když najde víc úkolů, nabídne je ke kontrole.">
                <textarea className="nt-input" name="ai-task-input" autoComplete="off" rows={6} value={m.aiInputText} onChange={(e) => m.setAiInputText(e.target.value)} />
              </Field>
              <SegmentedControl label="Délka popisu" value={m.aiLength} onChange={m.setAiLength}
                options={[{ value: "short", label: "Stručný popis" }, { value: "long", label: "Podrobný popis" }]} />
            </Dialog>
          </>
        )}
      </Dialog>
    </DesignRoot>
  );
}
