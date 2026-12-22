// Server vrací nejvýš 1 000 řádků na dotaz. Bez stránkování by zbytek tiše chyběl.
const PAGE = 1000;
const BATCH = 100;

/**
 * Načte všechny řádky dotazu. Chyba kterékoli stránky se předá dál, neúplný seznam nikdy nevrátí.
 * @param {() => any} query vytvoří nový dotaz (select + filtry + řazení)
 * @param {string[]} key sloupce, které řádek jednoznačně určují
 */
export async function fetchAllRows(query, key = ["id"]) {
  const rows = new Map();
  for (let from = 0; ; from += PAGE) {
    // Jednoznačné pořadí: při shodném datu nebo pozici by se řádky mezi stránkami míchaly.
    const { data, error } = await key.reduce((q, column) => q.order(column), query()).range(from, from + PAGE - 1);
    if (error) throw error;
    for (const row of data || []) rows.set(key.map((column) => row[column]).join(":"), row);
    if (!data || data.length < PAGE) return [...rows.values()];
  }
}

/** Dotazy podle dlouhého seznamu ID po dávkách, ať se adresa vejde do limitu serveru. */
export async function fetchInBatches(ids, run) {
  const batches = [];
  for (let i = 0; i < ids.length; i += BATCH) batches.push(ids.slice(i, i + BATCH));
  return (await Promise.all(batches.map(run))).flat();
}
