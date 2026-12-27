// Po odstranění diakritiky porovnáváme jen omezený seznam koncovek.
// Krátká slova, čísla a kódy ponecháváme. Shoda sama nestačí k doporučení.
const ending =
  /(?:eho|ych|emu|ymi|ami|emi|ovi|ich|ach|ech|ou|em|um|am|im|mi|a|u|y|e|i|o)$/;
const connectors = new Set(
  "na do od po ve ke se si za pro pod nad pri podle a v k s z u o".split(" "),
);

export function czechStem(word) {
  if (!/^[a-z]{5,}$/.test(word)) return word;
  const stem = word.replace(ending, "");
  return stem.length >= 4 ? stem : word;
}

export function historyTerms(title, useful) {
  const tokens = title.split(" ").filter(Boolean);
  const stems = tokens.map(czechStem);
  const phrases = new Set();
  for (let start = 0; start < tokens.length; start++) {
    for (const length of [2, 3]) {
      const phrase = tokens.slice(start, start + length);
      if (phrase.length !== length) continue;
      if (
        phrase.filter((word) => useful(word) && !connectors.has(word)).length <
        2
      )
        continue;
      if (connectors.has(phrase[0]) || connectors.has(phrase.at(-1))) continue;
      if (phrase.some((word) => /\d/.test(word))) continue;
      phrases.add(stems.slice(start, start + length).join(" "));
    }
  }
  return {
    stems: new Set(
      stems.filter((_, i) => useful(tokens[i]) && !connectors.has(tokens[i])),
    ),
    phrases,
  };
}

export function expandedHistory(rows, query, projectId, limit) {
  const matches = [];
  const support = new Map();
  for (const row of rows) {
    if (!row.mine || (projectId && row.task.projectId !== projectId)) continue;
    const phrases = [...query.phrases].filter((phrase) =>
      row.terms.phrases.has(phrase),
    );
    const overlap = [...query.stems].filter((stem) =>
      row.terms.stems.has(stem),
    ).length;
    if (!overlap) continue;
    for (const phrase of phrases)
      support.set(phrase, (support.get(phrase) || 0) + 1);
    matches.push({ row, phrases, overlap });
  }
  const recurring = [...support]
    .filter(([, count]) => count >= 2)
    .sort(
      ([a], [b]) =>
        b.split(" ").length - a.split(" ").length ||
        support.get(b) - support.get(a),
    );
  const [phrase, count] = recurring[0] || [];
  // Srovnatelně podložené různé fráze neposouváme před standardní hledání.
  const unambiguous =
    phrase &&
    !recurring.some(
      ([other, occurrences]) =>
        other !== phrase &&
        other.split(" ").length === phrase.split(" ").length &&
        occurrences === count,
    );
  const ordered = matches.sort(
    (a, b) =>
      b.overlap - a.overlap || b.row.task.createdAt - a.row.task.createdAt,
  );
  return {
    phrase: unambiguous
      ? ordered
          .filter((hit) => hit.phrases.includes(phrase))
          .slice(0, limit)
          .map((hit) => hit.row)
      : [],
    variants: ordered.slice(0, limit).map((hit) => hit.row),
  };
}
