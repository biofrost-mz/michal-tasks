/** Rozdělí textový výpis pg_dump na SQL a bloky dat (COPY … FROM stdin). */
export function splitDump(text) {
  const parts = [];
  let sql = [], copy = null;
  const flush = () => { if (sql.some((l) => l.trim() && !l.startsWith("--"))) parts.push({ sql: sql.join("\n") }); sql = []; };
  for (const line of text.split("\n")) {
    if (copy) {
      if (line === "\\.") { parts.push({ ...copy, rows: copy.data.length, data: copy.data.map((l) => l + "\n").join("") }); copy = null; }
      else copy.data.push(line);
      continue;
    }
    const m = /^(COPY (\S+) \(.*\)) FROM stdin;$/.exec(line);
    if (m) { flush(); copy = { copy: m[1], table: m[2], data: [] }; continue; }
    if (/^\\(un)?restrict /.test(line)) continue;
    // Každý objekt výpisu začíná hlavičkou „-- Name:“, chyba tak ukáže přesné místo.
    if (line.startsWith("-- Name: ") || line.startsWith("-- Data for Name: ")) flush();
    sql.push(line);
  }
  if (copy) throw new Error(`Záloha je useknutá v tabulce ${copy.table}.`);
  flush();
  return parts;
}
