import ContactSuggestions from "./ContactSuggestions.jsx";
// Okno „Nový úkol“ v novém stylu (etapa 9). Stav a ukládání zůstávají v QuickAdd.jsx,
// tady je jen vzhled z primitiv nového designu (Dialog, Field, SegmentedControl, Button).
import { DateField } from "../../design/Calendar.jsx";
import React, { useRef, useState } from "react";
import { AlignLeft, ArrowLeft, ClipboardList, GitMerge, ListChecks, Mail, Plus, SkipForward, Sparkles, TriangleAlert } from "lucide-react";
import { DesignRoot } from "../../design/DesignRoot.jsx";
import { Dialog, Field, SegmentedControl, Select } from "../../design/Controls.jsx";
import { ActionList } from "../../design/Choices.jsx";
import Button from "../ui/Button.jsx";
import { priorityOptions, projectOptions } from "../pickers/pickers.jsx";
import { allowed } from "../../context/workspacePreferences.js";
import { StepsField, TaskFields, TitleField } from "../tasks/TaskFields.jsx";
import EntrySuggestions from "./EntrySuggestions.jsx";
import "./newtask.css";

const ICON = { size: 16, strokeWidth: 1.75, "aria-hidden": true };
// Rozbalovací nabídka nezná prázdnou hodnotu.
const named = (options) => options.map((o) => ({ ...o, value: o.value || "none" }));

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
            <DateField value={t.dueDate} clearLabel="Bez termínu" placeholder="Bez termínu" onChange={(dueDate) => set({ dueDate })} />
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
  const [template, setTemplate] = useState(false);
  const [descOpen, setDescOpen] = useState(false);
  const [stepsOpen, setStepsOpen] = useState(false);
  const titleRef = useRef(null);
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
  const templates = m.space.features.templates ? m.space.templates : [];
  const hasAi = Object.keys(aiFilled).length > 0;
  const own = { estimateMinutes: m.setEstimateMinutes, recurrence: m.setRecurrence, remindAt: m.setReminder, assignee: m.setAssignee };
  const set = (key, v) => (own[key] ? own[key](v) : editField(key, v));
  const showDesc = descOpen || Boolean(form.description);
  const showSteps = stepsOpen || form.subtasks.length > 0;

  const footer = confirmClose ? (
    <>
      <span className="nt-confirm">Zahodit rozepsaný úkol?</span>
      <Button variant="secondary" onClick={() => setConfirmClose(false)}>Pokračovat</Button>
      <Button variant="danger" onClick={() => {
        m.close();
        if (confirmClose.id) m.setTaskDetail(confirmClose.id);
      }}>{confirmClose.id ? "Zahodit a otevřít" : "Zahodit"}</Button>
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
            <TitleField inputRef={titleRef} value={form.title} onChange={(v) => editField("title", v)} onBlur={m.commitTyped}
              onKeyDown={(e) => {
                if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
                e.preventDefault();
                m.create(e.metaKey || e.ctrlKey ? "next" : e.shiftKey ? "open" : "");
              }}>
              <button type="button" className="nt-ai" aria-label="Doplnit pomocí AI" title={draftAllowed ? "Doplnit pomocí AI" : "Návrhy AI jsou vypnuté v předvolbách prostoru"}
                aria-busy={m.aiLoading || undefined} disabled={!draftAllowed || m.aiLoading}
                onClick={() => (form.title.trim() ? m.generateAiDraft("title") : m.setShowAiDraft(true))}>
                <Sparkles aria-hidden="true" />
              </button>
            </TitleField>
            <div className="nt-hint" role="status">
              {m.aiLoading ? "AI doplňuje…"
                : hasAi ? <><span>Čárkovaně navrhla AI</span> <button type="button" onClick={m.undoAi}>Zrušit návrh</button></>
                : m.addedTitle ? <>Založeno: {m.addedTitle}</>
                : null}
            </div>

            <ContactSuggestions m={m} />
            <EntrySuggestions m={m} openDuplicate={id => setConfirmClose({ id })}/>
            <TaskFields value={{ ...form, estimateMinutes: m.estimateMinutes, recurrence: m.recurrence, remindAt: m.reminder, assignee: m.assignee }} onChange={set}
              extra={["status", "estimateMinutes", "recurrence", "remindAt", "assignee"]} aiFilled={aiFilled}
              projects={m.projects} tags={m.tags} members={m.workspaceMembers} userId={m.userId}
              onCreateProject={m.createProject} onCreateTag={m.createTag}
              more={[
                // Popis a podúkoly se otevřou pod mřížkou, dlaždice zůstává na místě.
                { key: "description", icon: <AlignLeft />, name: "Popis", "aria-expanded": showDesc, onClick: () => setDescOpen(!descOpen) },
                { key: "steps", icon: <ListChecks />, name: "Podúkoly", "aria-expanded": showSteps, onClick: () => setStepsOpen(!stepsOpen) },
                { key: "text", icon: <Mail />, name: "Návrh z textu", disabled: !draftAllowed, onClick: () => m.setShowAiDraft(true) },
                templates.length > 0 && { key: "template", icon: <ClipboardList />, name: "Šablona", onClick: () => setTemplate(true) },
              ].filter(Boolean)} />

            {showDesc && (
              <Field label={"description" in aiFilled ? "Popis · návrh AI" : "Popis"}>
                <textarea className="nt-input" name="task-description" autoComplete="off" autoFocus={descOpen}
                  rows={form.description.split("\n").length > 5 ? 6 : 3} value={form.description}
                  onChange={(e) => editField("description", e.target.value)} placeholder="Podrobnosti k úkolu" />
              </Field>
            )}

            {showSteps && (
              <StepsField label={"subtasks" in aiFilled ? "Podúkoly · návrh AI" : "Podúkoly"} steps={form.subtasks.map((x) => ({ id: x.id, title: x.text }))}
                onRemove={(x) => m.removeSubtask(x.id)} text={m.newSubtaskText} onText={m.setNewSubtaskText} onAdd={m.addSubtask} autoFocus={stepsOpen}
                action={
                  <Button variant="ghost" size="sm" onClick={m.aiSubtasks} loading={m.aiSubtasksLoading}
                    disabled={!form.title.trim() || !stepsAllowed} title={stepsAllowed ? undefined : "Vypnuto v předvolbách prostoru"}>
                    <Sparkles {...ICON} /> {m.aiSubtasksLoading ? "Navrhuji…" : "Rozdělit pomocí AI"}
                  </Button>
                } />
            )}

            <Dialog open={template} title="Šablona" icon={ClipboardList} onClose={() => setTemplate(false)}>
              <ActionList actions={templates.map((tpl) => ({ label: tpl.title, icon: ClipboardList, onClick: () => { m.applyTaskTemplate(tpl); setTemplate(false); } }))} />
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
