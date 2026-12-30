import { czechStem } from "../components/quickadd/czechHistory.js";
import {
  getPragueDateKey,
  shiftDateKey,
} from "../services/taskStatsService.js";

const fold = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
const words = (s) =>
  new Set(
    (fold(s).match(/[a-z0-9]+/g) || [])
      .filter(
        (w) =>
          w.length >= 4 &&
          !/^(poslat|odeslat|pripravit|prosim|dobry|diky|dekuji|bude|zitra|zaslat|posilam|poslu|priloz|dodam|dnes)$/.test(
            w,
          ),
      )
      .map(czechStem),
  );
const weekdays = ["nedel", "pondel", "uter", "stred", "ctvrt", "pat", "sobot"];
const dow = (day) => new Date(day + "T12:00Z").getUTCDay();
export function promisedDay(raw, today) {
  const s = fold(raw);
  const numeric = s.match(/\b(\d{1,2})\.\s*(\d{1,2})\.(?:\s*(\d{4}))?/);
  if (numeric) {
    const md = numeric[2].padStart(2, "0") + "-" + numeric[1].padStart(2, "0");
    const day =
      (numeric[3] || Number(today.slice(0, 4)) + Number(md < today.slice(5))) +
      "-" +
      md;
    return shiftDateKey(day, 0) === day ? day : "";
  }
  const relative = s.match(
    /\b(pozitri|zitra|dnes|za (\d{1,2}) (?:dny|dni|den))\b/,
  );
  if (relative)
    return shiftDateKey(
      today,
      Number(relative[2] || ["dnes", "zitra", "pozitri"].indexOf(relative[1])),
    );
  const match = s.match(
    /\b(?:do|v|ve|na) (pristi(?:ho)? )?(pondeli|utery|uteryho|stredy|stredu|ctvrtek|ctvrtka|patek|patku|soboty|sobotu|nedele|nedeli)\b/,
  );
  if (!match) return "";
  const day = weekdays.findIndex((d) => match[2].startsWith(d));
  const delta = (day - dow(today) + 7) % 7;
  return shiftDateKey(
    today,
    match[1] ? 7 - ((dow(today) + 6) % 7) + ((day + 6) % 7) : delta,
  );
}
export function reviewDay(promised, today, previous = 0) {
  let day = shiftDateKey(
    promised || today,
    promised ? 1 : previous >= 2 ? 2 : 4,
  );
  while ([0, 6].includes(dow(day))) day = shiftDateKey(day, 1);
  return day < today ? today : day;
}
export function replyBody(text) {
  return text
    .split(
      /^(?:On .+ wrote:|Dne .+ (?:napsal|napsala|píše).*|[- ]{2,}(?:Original Message|Původní zpráva|Forwarded message)|--\s*$)/im,
    )[0]
    .split("\n")
    .filter(
      (l) =>
        !/^\s*(?:>|From:|Od:|To:|Komu:|Subject:|Předmět:|Sent:|Odesláno:)/i.test(
          l,
        ),
    )
    .join("\n")
    .trim();
}
export function identify(text, entries) {
  const header = text.match(/^(?:Od|From):[^\r\n]+/im)?.[0] || "";
  const email = header.match(/^(?:Od|From):.*?([\w.+-]+@[\w.-]+)/im)?.[1];
  const found = entries.filter((e) =>
    email
      ? e.email?.toLowerCase() === email.toLowerCase()
      : [e.name, ...(e.aliases || [])].some(
          (n) => n.length >= 4 && fold(header).includes(fold(n)),
        ),
  );
  return found.length === 1 ? found[0] : null;
}
export function scopeTasks(app, excluded = [], project) {
  const allowed = new Set(
    app.projects
      .filter(
        (p) =>
          p.status === "active" &&
          !excluded.includes(p.id) &&
          (!p.workspaceId || p.workspaceId === app.activeWorkspaceId),
      )
      .map((p) => p.id),
  );
  return app.tasks.filter(
    (t) =>
      t.status !== "deleted" &&
      t.workspaceId === app.activeWorkspaceId &&
      (!project || t.projectId === project) &&
      (!t.projectId || allowed.has(t.projectId)),
  );
}
export function suggestReplies(
  text,
  tasks,
  contact,
  today = getPragueDateKey(Date.now()),
) {
  const body = replyBody(text);
  if (!body) return [];
  const sentences = body
    .split(
      /\n+|(?<=[^\d][.!?;,])\s+(?!(?:možná|snad|asi|pokud)\b)|(?<=\d\.)(?=\s+\p{Lu})/u,
    )
    .filter((s) => s.trim().length > 3)
    .slice(0, 80)
    .map((s) => ({ text: s.trim().slice(0, 500), terms: words(s) }));
  const names = words(contact?.name);
  return tasks
    .filter((t) => t.status !== "done")
    .map((t) => {
      const linked = contact?.tasks.includes(t.id);
      const terms = words([t.title, t.waitingFor].join(" "));
      for (const w of names) terms.delete(w);
      let score = 0,
        best = "";
      for (const part of sentences) {
        const hits = [...terms].filter((w) => part.terms.has(w)).length;
        if (hits > score) {
          score = hits;
          best = part.text;
        }
      }
      const snippet = best || sentences[0]?.text || body.slice(0, 500);
      const s = fold(snippet);
      const unsure =
        !best ||
        /\?|\b(ne\w+|snad|mozna|pokud|asi|zkusim)\b/.test(
          s.replace(/\bnedel[ie]\b/g, ""),
        );
      const promise =
        !unsure &&
        /\b(poslu|posleme|dodam|dodame|zaslu|zasleme|pripravim|pripravime|dokoncim|dokoncime|potvrdim|ozvu|ozveme|doda|posle|bude hotov\w*)\b/.test(
          s,
        );
      const received =
        !unsure &&
        /\b(posilam|posilame|zasilam|prikladam|priloze|hotovo|schvaluji|potvrzuji|vyreseno|odeslano)\b/.test(
          s,
        );
      const action = promise ? "promise" : received ? "received" : "note";
      const promised = promise ? promisedDay(snippet, today) : "";
      const previous =
        t.phases?.filter(
          (p) => p.reply || p.text?.startsWith("Odeslání follow-upu"),
        ).length || 0;
      const who =
        snippet.match(
          /(?:^|\s)([A-ZÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ]\p{Ll}+)\s+(?:dodá|pošle)(?=\s|$|[.,])/u,
        )?.[1] ||
        contact?.name ||
        t.waitingContext?.people?.[0] ||
        "";
      const duplicate = t.phases?.some(
        (p) => p.reply && p.text?.endsWith(" · " + snippet),
      );
      return {
        task: t,
        editing: action === "promise" && !who,
        score: score * 4 + (linked ? 2 : 0),
        reason: [
          score ? "Shoda v textu" : "",
          linked ? "Vazba na kontakt" : "",
          duplicate ? "Už v průběhu" : "",
        ]
          .filter(Boolean)
          .join(" · "),
        selected: !duplicate && score > 0 && (linked || score >= 2),
        action,
        who,
        promised,
        checkOn: reviewDay(promised, today, previous),
        text: snippet,
        previous,
        duplicate,
      };
    })
    .sort((a, b) => b.score - a.score)
    .map((item, i) => (i >= 20 ? { ...item, selected: false } : item));
}

export function timeline(tasks, contact, entries = []) {
  const people = new Set(
    entries.filter((e) => e.company_id === contact?.id).map((e) => e.id),
  );
  const linked = new Set([
    ...(contact?.tasks || []),
    ...entries.filter((e) => people.has(e.id)).flatMap((e) => e.tasks),
  ]);
  return tasks
    .flatMap((task) =>
      (task.phases || [])
        .filter((p) => {
          const r = p.reply;
          if (!r && !p.text?.startsWith("Odeslání follow-upu")) return false;
          if (!contact) return true;
          if (!r?.contact) return linked.has(task.id);
          return (
            r.contact === contact.id ||
            r.company === contact.id ||
            people.has(r.contact)
          );
        })
        .map((phase) => ({ phase, task })),
    )
    .sort((a, b) => b.phase.date - a.phase.date);
}
