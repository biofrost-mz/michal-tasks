import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

// Unikátní klíč patří konkrétnímu termínu nebo dni, nikoli běhu plánovače.
// Při nejistém výsledku (timeout po odeslání) rezervaci nerušíme.
export async function deliver<T>(
  db: SupabaseClient, items: T[], key: (item: T) => string, send: (batch: T[]) => Promise<boolean>,
): Promise<T[]> {
  if (!items.length) return [];
  const rows = [...new Set(items.map(key))].sort().map(delivery_key => ({ delivery_key }));
  const { data, error } = await db.from("reminder_deliveries")
    .upsert(rows, { onConflict: "delivery_key", ignoreDuplicates: true }).select("delivery_key");
  if (error) {
    console.error("delivery reservation failed", error.code);
    return [];
  }
  const owned = new Set((data ?? []).map(row => row.delivery_key));
  const batch = items.filter(item => owned.has(key(item)));
  if (!batch.length) return [];
  let ok: boolean;
  try {
    ok = await send(batch);
  } catch {
    console.error("delivery outcome unknown", batch.length);
    return [];
  }
  // Krátké URL i pro větší souhrny.
  const keys = [...owned];
  for (let i = 0; i < keys.length; i += 25) {
    const table = db.from("reminder_deliveries");
    const query = ok ? table.update({ sent_at: new Date().toISOString() }) : table.delete();
    const result = await query.in("delivery_key", keys.slice(i, i + 25)).is("sent_at", null);
    if (result.error) console.error("delivery finalize failed", result.error.code);
  }
  return ok ? batch : [];
}
