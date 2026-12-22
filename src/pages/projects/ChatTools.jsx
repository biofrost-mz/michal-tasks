import { openNativeDatePicker } from "../../utils/openNativeDatePicker.js";
import { useState } from "react";
import { ChevronRight, NotebookPen, Search, Plus } from "lucide-react";
import DOMPurify from "dompurify";
import { Dialog, Field } from "../../design/Controls.jsx";
import { Button } from "../../components/ui/index.js";
import { StatusGlyph } from "../../components/tasks/TaskDetailControls.jsx";
import { STATUSES } from "../../constants.js";
import { stripNotePlainText } from "../../services/noteRelationsService.js";
import { formatEstimate } from "../../utils/taskDetailFields.js";
import { renderMarkdown } from "../../utils/richText.js";
import { clean, caps, proposals } from "./assistant.js";

export const markdown = (text) =>
  DOMPurify.sanitize(renderMarkdown(text), {
    ALLOWED_TAGS: [
      "p",
      "br",
      "strong",
      "em",
      "del",
      "pre",
      "code",
      "li",
      "ol",
      "ul",
      "h1",
      "h2",
      "h3",
      "blockquote",
      "hr",
      "span",
    ],
    ALLOWED_ATTR: [],
  });
export function Source({ item, onClick }) {
  const task = item.key.startsWith("task:");
  const summary = task
    ? [
        STATUSES[item.status]?.label,
        item.dueDate &&
          new Date(item.dueDate + "T12:00:00").toLocaleDateString("cs-CZ"),
        item.estimateMinutes && formatEstimate(item.estimateMinutes),
      ]
        .filter(Boolean)
        .join(" · ")
    : "Poznámka";
  return (
    <button className="pc-source" onClick={onClick}>
      {task ? <StatusGlyph status={item.status} /> : <NotebookPen size={17} />}
      <span>
        <b>{item.title}</b>
        <small>{summary}</small>
      </span>
      <ChevronRight size={16} />
    </button>
  );
}
export function SourceDetails({ item, items, app, close, only }) {
  const now = items.find((s) => s.key === item.key);
  const changed =
    now && (now.title !== item.title || now.updatedAt !== item.updatedAt);
  const task = now?.kind === "task";
  return (
    <Dialog
      open
      title={task ? "Úkol" : "Podklad"}
      onClose={close}
      footer={
        now && (
          <>
            <Button variant="secondary" onClick={() => only(now.key)}>
              Jen tento zdroj
            </Button>
            <Button
              onClick={() => {
                close();
                if (task) app.setTaskDetail(now.id);
                else app.openNote(now.id);
              }}
            >
              {task ? "Otevřít úkol" : "Otevřít poznámku"}
            </Button>
          </>
        )
      }
    >
      <div className="pc-fields">
        {changed && (
          <small>
            Od odpovědi se podklad změnil. Původní název byl „{item.title}“.
          </small>
        )}
        {now ? (
          <>
            <Source
              item={now}
              onClick={() => {
                close();
                if (task) app.setTaskDetail(now.id);
                else app.openNote(now.id);
              }}
            />
            <div>
              {task ? now.description : stripNotePlainText(now.content)}
            </div>
          </>
        ) : (
          <p>Podklad už není v tomto projektu dostupný.</p>
        )}
      </div>
    </Dialog>
  );
}
export function Scope({ items, chosen, save, close }) {
  const [keys, set] = useState(chosen.map((s) => s.key)),
    [q, search] = useState("");
  return (
    <Dialog
      open
      title="Podklady pro odpověď"
      onClose={close}
      footer={
        <>
          <Button variant="secondary" onClick={() => save(null)}>
            Výchozí
          </Button>
          <Button onClick={() => save(keys)}>
            Použít výběr · {keys.length}
          </Button>
        </>
      }
    >
      <div className="pc-fields">
        <small>
          Asistent vždy dostane název, stav a popis projektu. Při vlastním
          výběru se předchozí zprávy neposílají.
        </small>
        <label className="pc-search">
          <Search size={16} />
          <input
            aria-label="Hledat v podkladech"
            placeholder="Hledat v podkladech…"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        {Object.entries(caps).map(([kind, max]) => {
          const all = items.filter((s) => s.kind === kind),
            n = all.filter((s) => keys.includes(s.key)).length;
          const limit = Math.min(max, all.length);
          return (
            <div key={kind} className="pc-group">
              <label>
                <input
                  type="checkbox"
                  checked={!!n && n === limit}
                  disabled={!limit}
                  onChange={() =>
                    set([
                      ...keys.filter((k) => !k.startsWith(kind + ":")),
                      ...(n === limit
                        ? []
                        : all.slice(0, max).map((s) => s.key)),
                    ])
                  }
                />
                <b>{kind === "task" ? "Úkoly" : "Poznámky"}</b>
                <small>
                  {n} z {all.length}
                  {all.length > max ? " · max. " + max : ""}
                </small>
              </label>
              <div>
                {all
                  .filter((s) => clean(s.title).includes(clean(q)))
                  .map((s) => (
                    <label key={s.key}>
                      <input
                        type="checkbox"
                        checked={keys.includes(s.key)}
                        disabled={n === max && !keys.includes(s.key)}
                        onChange={(e) =>
                          set(
                            e.target.checked
                              ? [...keys, s.key]
                              : keys.filter((k) => k !== s.key),
                          )
                        }
                      />
                      {s.title}
                      <button type="button" onClick={() => set([s.key])}>
                        Jen tento
                      </button>
                    </label>
                  ))}
              </div>
            </div>
          );
        })}
      </div>
    </Dialog>
  );
}
export function Action({ mode, message, question, p, app, close, done }) {
  const note = mode === "note",
    plan = mode === "plan";
  const existing = new Set(p.tasks.map((t) => clean(t.title)));
  const [body, edit] = useState(message.content),
    [date, setDate] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const blank = { title: "", minutes: "", checked: true };
  const [rows, setRows] = useState(() => {
    const titles = plan ? proposals(message.content) : [];
    return titles.length
      ? titles.map((title) => ({
          ...blank,
          title,
          checked: !existing.has(clean(title)),
        }))
      : [{ ...blank, title: note ? question.slice(0, 100) : "" }];
  });
  const patch = (i, data) =>
    setRows(rows.map((r, j) => (i === j ? { ...r, ...data } : r)));
  const duplicate = (r, i) =>
    !note &&
    (existing.has(clean(r.title)) ||
      rows
        .slice(0, i)
        .some((x) => x.checked && clean(x.title) === clean(r.title)));
  const selected = rows.filter(
    (r, i) => r.checked && r.title.trim() && !duplicate(r, i),
  );
  async function submit(e) {
    e.preventDefault();
    if (busy || !app.canEditContent || !selected.length) return;
    setBusy(true);
    const results = await Promise.allSettled(
      selected.map(async (r) => {
        const value = note
          ? app.addNote({
              title: r.title.trim(),
              primaryProjectId: p.id,
              content: markdown(body),
            })
          : app.addTask(
              {
                title: r.title.trim(),
                projectId: p.id,
                description: plan ? "" : body,
                dueDate: date || null,
                estimateMinutes: Number(r.minutes) || null,
              },
              { silent: true },
            );
        const result = await value?.persistPromise;
        if (!result?.ok) throw new Error();
      }),
    );
    setBusy(false);
    const failed = selected.filter((_, i) => results[i].status === "rejected");
    if (failed.length) {
      setRows(failed);
      setError(
        note
          ? "Poznámku se nepodařilo uložit. Zkontroluj koncept v Poznámkách."
          : "Některé úkoly se neuložily. Zůstaly tu jen neuložené návrhy.",
      );
      return;
    }
    done(note ? "Poznámka uložena" : "Přidáno do úkolů · " + selected.length);
  }
  return (
    <Dialog
      open
      onClose={() => !busy && close()}
      title={
        note ? "Uložit poznámku" : plan ? "Navazující úkoly" : "Vytvořit úkol"
      }
      footer={
        <>
          <Button disabled={busy} variant="secondary" onClick={close}>
            Zrušit
          </Button>
          <Button
            type="submit"
            form="pc-action"
            loading={busy}
            disabled={!selected.length || (note && (!body.trim() || !!error))}
          >
            {note
              ? "Uložit poznámku"
              : plan
                ? "Přidat do úkolů · " + selected.length
                : "Vytvořit úkol"}
          </Button>
        </>
      }
    >
      <form id="pc-action" className="pc-fields" onSubmit={submit}>
        <small>
          {p.name}
          {plan
            ? " · Zkontroluj návrhy z odpovědi a vyber, které chceš přidat."
            : ""}
        </small>
        {plan && (
          <b>
            {selected.length} vybráno ·{" "}
            {selected.reduce((sum, r) => sum + Number(r.minutes || 0), 0)} min
          </b>
        )}
        {rows.map((r, i) => (
          <div className="pc-step" key={i}>
            {plan && (
              <input
                aria-label={"Vybrat návrh " + (i + 1)}
                type="checkbox"
                checked={r.checked}
                onChange={(e) => patch(i, { checked: e.target.checked })}
              />
            )}
            <input
              aria-label={"Název " + (i + 1)}
              placeholder="Název"
              value={r.title}
              onChange={(e) => patch(i, { title: e.target.value })}
            />
            {!note && (
              <label>
                <input
                  aria-label={"Odhad " + (i + 1)}
                  type="number"
                  placeholder="Odhad"
                  min="1"
                  max="1440"
                  value={r.minutes}
                  disabled={!r.checked}
                  onChange={(e) => patch(i, { minutes: e.target.value })}
                />{" "}
                min
              </label>
            )}
            {r.title && duplicate(r, i) && (
              <small>Duplicitní název · nepřidá se</small>
            )}
          </div>
        ))}
        {plan ? (
          <Button variant="secondary" onClick={() => setRows([...rows, blank])}>
            <Plus size={16} /> Další návrh
          </Button>
        ) : (
          <Field label={note ? "Obsah poznámky" : "Popis"}>
            <textarea
              rows={6}
              value={body}
              onChange={(e) => edit(e.target.value)}
            />
          </Field>
        )}
        {!note && (
          <Field label={plan ? "Společný termín" : "Termín"}>
            <input
              type="date"
              onClick={openNativeDatePicker}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </Field>
        )}
        {error && <div role="alert">{error}</div>}
      </form>
    </Dialog>
  );
}
