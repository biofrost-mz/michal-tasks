import { czechStem } from "../components/quickadd/czechHistory.js";

// This module also runs inside a worker. No app state, storage or network access.
const fold = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const ignore = new Set(
  "kdo jak jaka jako jake jaky kde kdy proc pro se si do pod nad pred bez mezi co na jsem jsme budu bude mam mel resim jsou byl byla neni kde najdi zobraz ukaz hledam potrebuji chci vsechny moje ohledne kolem ktere ktery ktera jeste dalsi posledni ukol ukolu ukoly projekt projektu poznamka poznamky kontakt neco prvni priorita resit hotove hotovy dokoncene nedokoncene otevrene".split(
    " ",
  ),
);
// Each term retains its own lexical coordinate and can contribute to related concepts.
const groups = [
  /^(vakcin|ockov|preock)/,
  /^(chripk|influenz)/,
  /^(video|klip|film)/,
  /^(domen|dns)/,
  /^(faktur|vyuctov|platb|uhrad|zaplac|zaplat|nezapl|splatn|pohledav|proplat|nezaplac|dluh)/,
  /^(porad[ayue]|schuz|jednan|meeting|zapis|konzultac|setkan)/,
  /^(programat|vyvoj|developer|kodovan|implementac|softwar)/,
  /^(oprav|chyb|bug|zavad|defekt|nefung|rozbit|poruch|padani|reklamac)/,
  /^(rozpoc|nabidk|nacen|kalkulac|cenov|cenik|kalkulov)/,
  /^(odesl|zaslat|poslat|posil|zaslan)/,
  /^(urgenc|urgov|pripomen|upom|neodpov|ozvat|cekam|cekani)/,
  /^(grafik|design|vizual|vzhled|layout|grafick|wirefram)/,
  /^(klient|zakaznik|odberatel)/,
  /^(schval|odsouhlas|potvrzen|potvrdit|souhlas|akceptac)/,
  /^(nasaz|nasad|deploy|zverejn|spusti|publik|produkcn|ostry|ostro)/,
  /^(web|strank|internetov|homepage|landing)/,
  /^(nafot|vyfot|fotk|fotograf|snimk|obraz|galeri|focen)/,
  /^(tisk|vytisk|polygraf|letak|brozur|katalog)/,
  /^(smlouv|kontrakt|podpis|podeps|dohod)/,
  /^(propag|reklam[nayu]|marketing|kampan|inzer|promoc)/,
  /^(telefon|zavol|volat|hovor|zatelefon)/,
  /^(prihlas|hesl|pristup|login|autentiz)/,
  /^(zbozi|doruc|zasilk|doprav|expedic|preprav)/,
  /^(logo|loga|logotyp|znack|brand|identit)/,
  /^(dokumentac|navod|manual|instrukc)/,
  /^(podklad|material|zdrojov|vstupn)/,
  /^(termin|deadline|uzaverk|zpozden|nestih)/,
  /^(preklad|lokaliz|jazyk|anglick|nemeck)/,
  /^(mail|email|zprav|korespondenc)/,
  /^(objednav|objednat|nakup|koupit|poridit)/,
  /^(priloh|soubor|nahrat|upload|stahnout)/,
  /^(mereni|statistik|analyti|vyhodnot|report|vysledk)/,
  /^(zaloha|zalohov|backup)/,
  /^(rozdel|rozpad|podukol|rozloz)/,
];
function tokens(s) {
  return [
    ...new Set(
      fold(s)
        .split(" ")
        .filter((t) => t.length >= 3 && !ignore.has(t)),
    ),
  ];
}
function add(v, k, x) {
  v.set(k, (v.get(k) || 0) + x);
}
function features(text) {
  const v = new Map();
  for (const token of tokens(text)) {
    const word = czechStem(token);
    v.set("w:" + word, 1);
    for (let j = 0; j < groups.length; j++)
      if (groups[j].test(token)) v.set("c:" + j, 0.87);
    if (word.length >= 5) {
      const padded = "^" + word + "$";
      for (let i = 0; i < word.length; i++)
        v.set("g:" + padded.slice(i, i + 3), 0.64 / Math.sqrt(word.length));
    }
  }
  return v;
}
function unit(v) {
  let norm = 0;
  for (const x of v.values()) norm += x * x;
  norm = Math.sqrt(norm);
  if (norm) for (const [k, x] of v) v.set(k, x / norm);
  return v;
}
function combine(target, v, weight) {
  for (const [k, x] of v) add(target, k, x * weight);
}
function weight(v, idf) {
  for (const [k, x] of v)
    if (idf.has(k)) v.set(k, x * idf.get(k));
    else v.delete(k);
  return unit(v);
}
function cosine(a, b) {
  let total = 0;
  for (const [k, x] of a) total += x * (b.get(k) || 0);
  return total;
}
export function vectorIndex(items) {
  const freq = new Map(),
    idf = new Map(),
    postings = new Map();
  const docs = items
    .filter((r) => r.type !== "memory")
    .map((r) => {
      const vector = features(r.text);
      combine(vector, features(r.title), 1.8);
      combine(vector, features(r.hints), 0.7);
      for (const key of vector.keys()) add(freq, key, 1);
      return {
        key: r.key,
        type: r.type,
        hints: fold(r.hints),
        title: fold(r.title),
        names: tokens(r.title),
        text: fold(r.text),
        vector,
      };
    });
  for (const [key, n] of freq)
    idf.set(key, 1 + Math.log((1 + docs.length) / (1 + n)));
  for (const doc of docs) {
    weight(doc.vector, idf);
    for (const key of doc.vector.keys()) {
      if (!postings.has(key)) postings.set(key, []);
      postings.get(key).push(doc);
    }
  }
  return { docs, idf, postings };
}

// Expand a query only when several independent sources repeatedly pair its
// terms with another concept. A single long note cannot create a new link.
function expand(index, query) {
  const tail = new Map();
  for (const [key, importance] of query) {
    if (!key.startsWith("w:")) continue;
    const matches = index.postings.get(key) || [];
    if (matches.length < 2 || matches.length > 80) continue;
    const votes = new Map();
    for (const doc of matches) {
      for (const [other, val] of doc.vector) {
        if (query.has(other) || !other.startsWith("w:") || val < 0.08) continue;
        const ids = votes.get(other) || new Set();
        ids.add(
          doc.key
            .replace(/^passage\//, "note/")
            .replace(/^event\//, "task/")
            .split("/")
            .slice(0, 2)
            .join("/"),
        );
        votes.set(other, ids);
      }
    }
    for (const [other, sources] of votes) {
      if (sources.size < 2) continue;
      const support =
        sources.size /
        Math.sqrt(matches.length * index.postings.get(other).length);
      if (support >= 0.45) add(tail, other, importance * support);
    }
  }
  return new Map([...tail].sort((a, b) => b[1] - a[1]).slice(0, 6));
}
export const inScope = (type, scope) =>
  scope === "all" ||
  scope === type ||
  (scope === "note" && type === "passage") ||
  (scope === "task" && type === "event");
// Allow one edit per long word, including a transposition. Codes and numbers stay literal.
export function nearWord(a, b) {
  if (a === b) return true;
  if (
    Math.min(a.length, b.length) < 5 ||
    Math.abs(a.length - b.length) > 1 ||
    /\d/.test(a + b)
  )
    return false;
  let i = 0;
  while (a[i] === b[i]) i++;
  if (a.length !== b.length)
    return a.length > b.length
      ? a.slice(i + 1) === b.slice(i)
      : a.slice(i) === b.slice(i + 1);
  return (
    a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] &&
      a[i + 1] === b[i] &&
      a.slice(i + 2) === b.slice(i + 2))
  );
}
export function nearest(index, text, limit = 15, scope = "all") {
  const phrase = fold(text);
  if (phrase.length < 3) return [];
  const query = weight(features(phrase), index.idf);
  const tail = expand(index, query);
  const candidates = new Set();
  const terms = tokens(phrase),
    close = new Set();
  for (const k of [...query.keys(), ...tail.keys()])
    for (const doc of index.postings.get(k) || []) candidates.add(doc);
  // Preserve exact names/codes even if they consist of stop words.
  for (const doc of index.docs) {
    if (doc.title.includes(phrase)) candidates.add(doc);
    else if (
      terms.length &&
      terms.length <= 8 &&
      (phrase.match(/\d+/g) || []).every((n) =>
        doc.title.split(" ").includes(n),
      ) &&
      terms.every((w) => doc.names.some((n) => nearWord(w, n))) &&
      terms.some((w) => !doc.names.includes(w))
    ) {
      candidates.add(doc);
      close.add(doc);
    }
  }
  const scored = [];
  for (const doc of candidates) {
    if (!inScope(doc.type, scope)) continue;
    const exact = doc.title.includes(phrase)
      ? 2
      : doc.text.includes(phrase)
        ? 1
        : 0;
    const direct = cosine(query, doc.vector),
      association = cosine(tail, doc.vector);
    let word = false,
      concept = false,
      grams = 0,
      bridge = "",
      best = 0;
    for (const k of query.keys())
      if (doc.vector.has(k)) {
        if (k.startsWith("w:")) word = true;
        else if (k.startsWith("c:")) concept = true;
        else grams++;
      }
    for (const [key, val] of tail) {
      const w = val * (doc.vector.get(key) || 0);
      if (w > best) {
        best = w;
        bridge = key.slice(2);
      }
    }
    const fuzzy =
      grams >= 3 &&
      grams >= 0.45 * Math.min(12, phrase.length) &&
      direct >= 0.13;
    if (
      !close.has(doc) &&
      !exact &&
      !word &&
      !concept &&
      !fuzzy &&
      association < 0.1
    )
      continue;
    const reason = exact
      ? "Přesná fráze"
      : close.has(doc)
        ? "Možný překlep"
        : doc.hints.includes(phrase)
          ? "Propojený kontakt nebo projekt"
          : word
            ? "Shodný výraz"
            : concept
              ? "Příbuzný význam"
              : association >= 0.1
                ? "Častá souvislost · " +
                  (tokens(doc.text + " " + doc.hints).find(
                    (t) => czechStem(t) === bridge,
                  ) || bridge)
                : "Podobný zápis";
    scored.push({
      key: doc.key,
      score:
        exact +
        direct +
        0.38 * association +
        (!exact && close.has(doc) ? 0.8 : 0),
      reason,
    });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}

// Reuse the same Czech meaning groups for fast, offline entry suggestions.
export function meaningKeys(text) {
  return new Set(
    tokens(text).flatMap((word) =>
      groups.flatMap((group, i) => (group.test(word) ? [i] : [])),
    ),
  );
}
export function meaningHistory(index, title, projectId) {
  const wanted = meaningKeys(title);
  if (!wanted.size) return [];
  return index.rows
    .filter(
      (r) =>
        r.mine &&
        (!projectId || r.task.projectId === projectId) &&
        r.meanings &&
        [...wanted].every((k) => r.meanings.has(k)),
    )
    .sort((a, b) => b.task.createdAt - a.task.createdAt)
    .slice(0, 12);
}
