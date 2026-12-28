async function fingerprint(rows) {
  const data = new TextEncoder().encode(
    JSON.stringify(rows.map((r) => [r.key, r.text])),
  );
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", data)),
  ).join("-");
}
export function archiveChat(history) {
  return Promise.all(
    history.map(async ({ question, answer, rows }) => ({
      question,
      answer,
      keys: rows.map((r) => r.key),
      stamp: await fingerprint(rows),
    })),
  );
}
export async function restoreChat(turns, map) {
  if (!Array.isArray(turns) || !turns.length || turns.length > 8) throw Error();
  return Promise.all(
    turns.map(async ({ question, answer, keys, stamp }) => {
      const rows = keys.map((k) => map.get(k));
      if (
        !rows.length ||
        rows.some((r) => !r) ||
        typeof question !== "string" ||
        typeof answer !== "string" ||
        stamp !== (await fingerprint(rows))
      )
        throw Error();
      return { question, answer, rows };
    }),
  );
}
