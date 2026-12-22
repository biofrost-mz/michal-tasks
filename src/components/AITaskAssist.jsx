// AI pomocník v detailu úkolu, nový styl (etapa 9). Logika v src/ai/taskAssist.js,
// volání AI přes aiService. Návrh se vždy jen ukáže; úkol se změní až po potvrzení.
import React, { useEffect, useRef, useState } from "react";
import { ArrowUp, ChevronDown, FileText, ListChecks, Sparkles, Tag, Wand2 } from "lucide-react";
import { useApp } from "../context/AppContext.jsx";
import { useToast } from "./Toast.jsx";
import { Notice } from "../design/Feedback.jsx";
import Button from "./ui/Button.jsx";
import { getAiErrorMessage, parseAiJsonResult } from "../utils/aiErrors.js";
import { renderMarkdown, sanitizeHtml } from "../utils/richText.js";
import { invokeAiTaskAssist, invokeTaskOptimize } from "../services/aiService.js";
import { ACTIONS, PRIORITY_LABELS, buildRequest, normalizeResult, planApply } from "../ai/taskAssist.js";
import "../ai/taskAssist.css";

const ICONS = { optimize: Wand2, subtasks: ListChecks, tags: Tag, description: FileText, priority: ArrowUp };
const ICON = { size: 15, strokeWidth: 1.75, "aria-hidden": true };
const TAG_COLORS = ["#6366f1", "#ec4899", "#3b82f6", "#22c55e", "#eab308", "#ef4444", "#8b5cf6", "#f97316"];

// flat = v okně „AI asistent“ jsou možnosti vidět rovnou, bez dalšího rozbalování.
export default function AITaskAssist({ task, onTitleChange, flat = false }) {
  const { tags, projects, updateTask, activeWorkspaceId, addTag, canEditContent } = useApp();
  const toast = useToast();
  const [open, setOpen] = useState(flat);
  const [loading, setLoading] = useState(null);
  const [proposal, setProposal] = useState(null); // { action, result, model, taskId }
  const [problem, setProblem] = useState(null);
  const alive = useRef(true);
  const runId = useRef(0);
  useEffect(() => {
    alive.current = true; // StrictMode efekt spustí dvakrát, příznak se musí obnovit
    return () => { alive.current = false; };
  }, []);
  // Návrh patří k úkolu, pro který vznikl. Při přepnutí úkolu se zahodí.
  const current = proposal && proposal.taskId === task.id ? proposal : null;

  const run = async (action) => {
    if (loading || !canEditContent) return;
    const id = ++runId.current;
    const forTask = task.id;
    setLoading(action);
    setProposal(null);
    setProblem(null);
    try {
      const { fn, body } = buildRequest(action, task, { tags, projects, workspaceId: activeWorkspaceId });
      const { data, error } = await (fn === "gemini-task-optimize" ? invokeTaskOptimize(body) : invokeAiTaskAssist(body));
      if (!alive.current || id !== runId.current) return;
      if (error || data?.error || !data?.result) {
        const info = getAiErrorMessage(error || new Error(data?.error || "AI nevrátila žádný návrh."), data || {});
        setProblem({ title: info.title, message: info.message, tone: info.severity === "warning" ? "warning" : "error" });
        return;
      }
      let raw = data.result;
      if (typeof raw === "string" && action !== "description") raw = parseAiJsonResult(raw);
      const result = normalizeResult(action, raw);
      if (!result) {
        setProblem({ title: "Návrh nejde použít", message: "AI vrátila odpověď v nečekaném formátu. Zkus to znovu.", tone: "warning" });
        return;
      }
      setProposal({ action, result, model: data?.meta?.model || "", taskId: forTask });
    } catch (err) {
      if (!alive.current || id !== runId.current) return;
      const info = getAiErrorMessage(err, {});
      setProblem({ title: info.title, message: info.message, tone: "error" });
    } finally {
      if (alive.current && id === runId.current) setLoading(null);
    }
  };

  const apply = (descriptionMode) => {
    if (!current || !canEditContent) return;
    const { action, result } = current;
    const { updates, newTags, skipped } = planApply(action, result, task, { tags, projects, descriptionMode });
    const created = [];
    for (const name of newTags) {
      const tag = addTag({ name, color: TAG_COLORS[created.length % TAG_COLORS.length] });
      if (tag?.id) created.push(tag);
    }
    if (created.length) updates.tagIds = [...new Set([...(updates.tagIds || task.tagIds || []), ...created.map((t) => t.id)])];
    if (!Object.keys(updates).length) {
      toast(skipped.length ? `Nic nového: ${skipped.join(", ")}` : "Úkol už návrhu odpovídá.", "info");
      setProposal(null);
      return;
    }
    updateTask(task.id, updates);
    if (updates.title) onTitleChange?.(updates.title);
    const extra = [created.length && `nové štítky: ${created.map((t) => t.name).join(", ")}`, ...skipped].filter(Boolean);
    toast(`Návrh AI použit${extra.length ? ` (${extra.join("; ")})` : ""}`, "success");
    setProposal(null);
  };

  if (!canEditContent) return null;
  return (
    <section className="ta-root" aria-label="AI pomocník">
      {!flat && <button type="button" className="ta-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Sparkles {...ICON} />
        <span>AI pomocník</span>
        <ChevronDown {...ICON} className="ta-chevron" />
      </button>}
      {open && (
        <div className="ta-body">
          <div className="ta-actions" role="group" aria-label="Co má AI navrhnout">
            {ACTIONS.map((a) => {
              const Icon = ICONS[a.id];
              return (
                <Button key={a.id} size="sm" variant={current?.action === a.id ? "primary" : "secondary"} title={a.hint}
                  loading={loading === a.id} disabled={!!loading && loading !== a.id} onClick={() => run(a.id)}>
                  {loading !== a.id && <Icon {...ICON} />} {a.label}
                </Button>
              );
            })}
          </div>
          {loading && <p className="ta-status" role="status">AI připravuje návrh…</p>}
          {problem && <Notice type={problem.tone} title={problem.title}>{problem.message}</Notice>}
          {current && (
            <div className="ta-proposal">
              <Proposal {...current} task={task} tags={tags} projects={projects} />
              {current.model && <p className="ta-model">Model: {current.model}</p>}
              <div className="ta-buttons">
                {current.action === "description" && (task.description || "").trim() ? (
                  <>
                    <Button size="sm" variant="primary" onClick={() => apply("append")}>Přidat k popisu</Button>
                    <Button size="sm" variant="secondary" onClick={() => apply("replace")}>Nahradit popis</Button>
                  </>
                ) : (
                  <Button size="sm" variant="primary" onClick={() => apply()}>Použít</Button>
                )}
                <Button size="sm" variant="ghost" onClick={() => setProposal(null)}>Zahodit</Button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function Row({ label, children }) {
  return <div className="ta-row"><dt>{label}</dt><dd>{children}</dd></div>;
}

function Chips({ items, known }) {
  if (!items.length) return <span className="ta-none">Žádné</span>;
  return (
    <span className="ta-chips">
      {items.map((t) => <span key={t} className="ta-chip" data-new={known && !known(t) ? "" : undefined}>#{t}{known && !known(t) ? " · nový" : ""}</span>)}
    </span>
  );
}

function Proposal({ action, result, task, tags, projects }) {
  const knownTag = (name) => tags.some((t) => t.name.toLowerCase() === name.toLowerCase());
  if (action === "optimize") {
    const projectExists = result.project && projects.some((p) => p.status !== "deleted" && p.name.toLowerCase() === result.project.toLowerCase());
    return (
      <dl className="ta-list">
        <Row label="Název">{result.title || <span className="ta-none">beze změny</span>}</Row>
        <Row label="Projekt">{result.project ? <>{result.project}{!projectExists && <span className="ta-none"> · neexistuje, nepřiřadí se</span>}</> : <span className="ta-none">Žádný</span>}</Row>
        <Row label="Štítky"><Chips items={result.tags.filter(knownTag)} />{result.tags.some((t) => !knownTag(t)) && <span className="ta-none"> · neexistující se přeskočí</span>}</Row>
        <Row label="Odhad">{result.estimate ? <>{result.estimate}{task.estimateMinutes != null && <span className="ta-none"> · odhad už má, nezmění se</span>}</> : <span className="ta-none">Žádný</span>}</Row>
        <Row label="Podúkoly">{result.subtasks.length ? <ul className="ta-steps">{result.subtasks.map((s) => <li key={s}>{s}</li>)}</ul> : <span className="ta-none">Žádné</span>}</Row>
      </dl>
    );
  }
  if (action === "subtasks") return <><h4 className="ta-h">Navržené podúkoly</h4><ul className="ta-steps">{result.map((s) => <li key={s}>{s}</li>)}</ul></>;
  if (action === "tags") return <><h4 className="ta-h">Navržené štítky</h4><Chips items={result} known={knownTag} /></>;
  if (action === "priority") return <><h4 className="ta-h">Navržená priorita</h4><p className="ta-priority" data-priority={result.priority}><strong>{PRIORITY_LABELS[result.priority]}</strong>{result.reason && <span> · {result.reason}</span>}</p></>;
  return <><h4 className="ta-h">Navržený popis</h4><div className="ta-md" dangerouslySetInnerHTML={{ __html: sanitizeHtml(renderMarkdown(result)) }} /></>;
}
