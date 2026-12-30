import { STATUSES } from "../constants.js";
import { useMemo, useState } from "react";
import {
  Copy,
  GitBranch,
  Link2,
  NotebookPen,
  Users,
  ChevronDown,
} from "lucide-react";
import { writeEdge } from "../services/dependencies.js";
import { saveDirectory } from "../services/directoryService.js";
import { connectionReview } from "./connectionReview.js";
import "./connectionReview.css";

const kinds = {
  duplicate: [Copy, "Možná duplicita", "Porovnat"],
  sequence: [GitBranch, "Navržené pořadí", "Uložit návaznost"],
  note: [NotebookPen, "Kontakt v poznámce", "Propojit s poznámkou"],
  project: [Users, "Spolupráce na projektu", "Zobrazit podklady"],
};

export function ConnectionReview({ app, rows, entries, graph, open, choose }) {
  const [all, expand] = useState(false);
  const [hidden, hide] = useState([]);
  const [busy, wait] = useState("");
  const [message, tell] = useState("");
  const space = app.activeWorkspaceId;
  const items = useMemo(
    () =>
      connectionReview(
        rows,
        entries,
        graph,
        space,
        new Set(app.tasks.filter((t) => t.recurrence).map((t) => t.id)),
      ),
    [rows, entries, graph, space, app.tasks],
  );
  const visible = items.filter((item) => !hidden.includes(item.id));
  const first = visible.filter(
    (r, i) => visible.findIndex((x) => x.kind === r.kind) === i,
  );
  if (!visible.length && !message) return null;
  async function act({ id, kind, a, b }) {
    if (busy) return;
    if (kind === "duplicate" || kind === "project") {
      const contact = entries.find((e) => e.id === a.id);
      const evidence =
        kind === "project" && contact
          ? rows.filter(
              (r) =>
                r.projects?.includes(b.id) &&
                ((r.type === "task" && contact.tasks.includes(r.id)) ||
                  (r.type === "note" && contact.notes.includes(r.id))),
            )
          : [];
      choose({
        keys: [a.key, b.key, ...evidence.slice(0, 4).map((r) => r.key)],
        query:
          kind === "duplicate"
            ? "Porovnej tyto dva úkoly. V čem se liší a má smysl je sloučit?"
            : "Shrň spolupráci na projektu podle vybraných podkladů.",
      });
      return;
    }
    if (!app.canEditContent) return;
    wait(id);
    tell("");
    try {
      if (kind === "sequence") {
        await writeEdge(space, b.id, a.id, false);
      } else {
        const entry = entries.find(
          (e) => e.id === a.id && e.workspace_id === space,
        );
        await saveDirectory(space, entry, {
          ...entry,
          notes: [...new Set([...entry.notes, b.id])],
        });
        window.dispatchEvent(new Event("zentero:directory-updated"));
      }
      hide((h) => [...h, id]);
      tell(
        kind === "sequence"
          ? "Návaznost je uložená."
          : "Poznámka je u kontaktu.",
      );
    } catch {
      tell("Vazbu se nepodařilo uložit. Obnov podklady a zkus to znovu.");
    } finally {
      wait("");
    }
  }
  return (
    <details className="zc-review">
      <summary>
        <Link2 size={17} />
        Souvislosti k revizi · {visible.length}
        <ChevronDown size={16} />
      </summary>
      {message && <small role="status">{message}</small>}
      {(all ? visible : first).map((item) => {
        const { id, kind, a, b, reason } = item;
        const [Icon, title, label] = kinds[kind];
        return (
          <section key={id}>
            <strong>
              <Icon size={16} />
              {title}
            </strong>
            {[a, b].map((row, i) => (
              <button key={row.key} type="button" onClick={() => open(row)}>
                {kind === "sequence" && i + 1 + ". "}
                {row.title}
                {kind === "duplicate" && (
                  <small>
                    {STATUSES[row.status]?.label} ·{" "}
                    {row.due
                      ? "Termín " +
                        new Date(row.due + "T12:00:00Z").toLocaleDateString(
                          "cs-CZ",
                        )
                      : "Bez termínu"}
                  </small>
                )}
              </button>
            ))}
            <small>{reason}</small>
            <footer>
              {(app.canEditContent ||
                ["project", "duplicate"].includes(kind)) && (
                <button
                  type="button"
                  disabled={!!busy}
                  onClick={() => act(item)}
                >
                  {busy === id ? "Ukládám…" : label}
                </button>
              )}
              <button
                type="button"
                disabled={!!busy}
                onClick={() => hide((h) => [...h, id])}
              >
                Teď ne
              </button>
            </footer>
          </section>
        );
      })}
      {visible.length > first.length && (
        <button className="zc-more" type="button" onClick={() => expand(!all)}>
          {all
            ? "Zobrazit méně"
            : "Další návrhy · " + (visible.length - first.length)}
        </button>
      )}
    </details>
  );
}
