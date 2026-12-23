// AI asistent poznámky. Návrh se jen ukáže; do poznámky nebo úkolů se dostane až po potvrzení.
import React, { useEffect, useRef, useState } from "react";
import { AlignLeft, Copy, List, ListChecks, PenLine, SpellCheck } from "lucide-react";
import Button from "../../components/ui/Button.jsx";
import { useToast } from "../../components/Toast.jsx";
import { Notice } from "../../design/Feedback.jsx";
import { invokeAiTaskAssist } from "../../services/aiService.js";
import { getAiErrorMessage, parseAiJsonResult } from "../../utils/aiErrors.js";
import { renderMarkdown, sanitizeHtml } from "../../utils/richText.js";
import "../../ai/taskAssist.css";

const ICON = { size: 15, strokeWidth: 1.75, "aria-hidden": true };
const ACTIONS = [
  { id: "note_summary", label: "Shrnout", Icon: AlignLeft },
  { id: "note_summary_bullet", label: "Do odrážek", Icon: List },
  { id: "note_fix_tone", label: "Opravit text", Icon: SpellCheck },
  { id: "note_continue", label: "Pokračovat", Icon: PenLine },
  { id: "note_extract_tasks", label: "Najít úkoly", Icon: ListChecks },
];
const LIMIT = 4000; // server delší text ořízne

export default function NoteAssistant({ getNote, enabled, onAppend, onTasks }) {
  const toast = useToast();
  const [loading, setLoading] = useState(null);
  const [proposal, setProposal] = useState(null); // { action, text | tasks }
  const [picked, setPicked] = useState([]);
  const [problem, setProblem] = useState(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  if (!enabled) return <Notice type="info" title="AI je v tomto prostoru vypnutá">Zapneš ji v nastavení prostoru.</Notice>;

  const fail = (error, data) => {
    const { title, message, severity } = getAiErrorMessage(error, data);
    setProblem({ title, message, tone: severity });
  };
  const run = async (action) => {
    if (loading) return;
    const note = getNote();
    setProposal(null);
    setProblem(null);
    if (!note.content.trim()) {
      setProblem({ title: "Poznámka je prázdná", message: "Nejdřív do ní něco napiš.", tone: "info" });
      return;
    }
    setLoading(action);
    try {
      const { data, error } = await invokeAiTaskAssist({ action, note });
      if (!alive.current) return;
      if (error || data?.error || !data?.result) {
        fail(error || new Error(data?.error || "AI nevrátila žádný návrh."), data || {});
        return;
      }
      if (action === "note_extract_tasks") {
        const raw = parseAiJsonResult(data.result);
        const tasks = (Array.isArray(raw) ? raw : []).filter((t) => typeof t === "string" && t.trim()).map((t) => t.trim()).slice(0, 20);
        if (!tasks.length) setProblem({ title: "Žádné úkoly", message: "V poznámce nic k vyřízení není.", tone: "info" });
        else { setPicked(tasks.map((_, i) => i)); setProposal({ action, tasks }); }
      } else setProposal({ action, text: String(data.result), cut: action !== "note_continue" && note.content.length > LIMIT });
    } catch (error) {
      if (alive.current) fail(error, {});
    } finally {
      if (alive.current) setLoading(null);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(proposal.text);
      toast("Zkopírováno", "success");
    } catch {
      toast("Text se nepodařilo zkopírovat", "error");
    }
  };
  const chosen = proposal?.tasks?.filter((_, i) => picked.includes(i)) || [];

  return (
    <div className="ta-body">
      <div className="ta-actions nl-ai-actions" role="group" aria-label="Co má AI udělat">
        {ACTIONS.map(({ id, label, Icon }) => (
          <Button key={id} size="sm" variant={proposal?.action === id ? "primary" : "secondary"} loading={loading === id}
            disabled={!!loading && loading !== id} onClick={() => run(id)}>
            {loading !== id && <Icon {...ICON} />} {label}
          </Button>
        ))}
      </div>
      {loading && <p className="ta-status" role="status">AI připravuje návrh…</p>}
      {problem && <Notice type={problem.tone} title={problem.title}>{problem.message}</Notice>}
      {proposal && (
        <div className="ta-proposal">
          {proposal.cut && <Notice type="warning" title="Návrh nezahrnuje celou poznámku">AI zpracovala jen začátek textu.</Notice>}
          {proposal.tasks ? (
            <div className="nl-ai-tasks">
              {proposal.tasks.map((title, i) => (
                <label key={i}>
                  <input type="checkbox" checked={picked.includes(i)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, i] : p.filter((x) => x !== i)))} />
                  <span>{title}</span>
                </label>
              ))}
            </div>
          ) : <div className="nl-ai-text" dangerouslySetInnerHTML={{ __html: sanitizeHtml(renderMarkdown(proposal.text)) }} />}
          <div className="ta-buttons">
            {proposal.tasks
              ? <Button size="sm" variant="primary" disabled={!chosen.length} onClick={() => { onTasks(chosen); setProposal(null); }}>Přidat úkoly · {chosen.length}</Button>
              : <>
                <Button size="sm" variant="primary" onClick={() => { onAppend(sanitizeHtml(renderMarkdown(proposal.text))); setProposal(null); }}>Přidat na konec</Button>
                <Button size="sm" variant="secondary" onClick={copy}><Copy {...ICON} /> Kopírovat</Button>
              </>}
            <Button size="sm" variant="ghost" onClick={() => setProposal(null)}>Zahodit</Button>
          </div>
        </div>
      )}
    </div>
  );
}
