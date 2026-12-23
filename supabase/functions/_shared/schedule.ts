// Čas připomínek a denního souhrnu. Bez závislosti na Deno, testuje se ve Vitestu.
export const CATCH_UP_HOURS = 12;

/** Od kdy se ještě dohánějí zmeškané připomínky. */
export function reminderSince(now: Date): string {
  return new Date(now.getTime() - CATCH_UP_HOURS * 3_600_000).toISOString();
}

/** Do kdy se připomínky berou: teď, s malou rezervou na rozběh plánovače. */
export function reminderUntil(now: Date): string {
  return new Date(now.getTime() + 30_000).toISOString();
}

export function pragueNow(now: Date): { date: string; hour: number } {
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague" }).format(now);
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Prague", hour: "2-digit", hourCycle: "h23" }).format(now));
  return { date, hour };
}

/** Hodinový režim: souhrn od zvolené hodiny, jednou denně, nejvýš 3 hodiny po ní. */
export function digestDue(pref: { digest_hour?: number | null } | undefined, sentOn: string | null | undefined, now: Date): boolean {
  const { date, hour } = pragueNow(now);
  const wanted = pref?.digest_hour ?? 8;
  return sentOn !== date && hour >= wanted && hour <= wanted + 3;
}
