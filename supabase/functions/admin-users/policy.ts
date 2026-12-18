// Pravidla globální správy účtů (etapa 8). Čisté funkce bez Deno/Supabase,
// testované ve Vitestu (policy.test.ts). Index je volá před každou akcí.

export const ASSIGNABLE_ROLES = ["admin", "member", "viewer"] as const;

export type Membership = { workspace_id: string; user_id: string; role: string };
export type OwnedCounts = {
  tasks: number;
  projects: number;
  notes: number;
  quick_todos: number;
  attachments: number;
  assigned: number;
};

const plural = (n: number, one: string, few: string, many: string) =>
  `${n} ${n === 1 ? one : n >= 2 && n <= 4 ? few : many}`;

/** Prostory, kde je uživatel jediným vlastníkem. */
export function soleOwnerWorkspaces(userId: string, memberships: Membership[]): string[] {
  const owned = memberships.filter((m) => m.user_id === userId && m.role === "owner").map((m) => m.workspace_id);
  return owned.filter((ws) => !memberships.some((m) => m.workspace_id === ws && m.role === "owner" && m.user_id !== userId));
}

/** Proč účet nejde smazat. Prázdné pole = smazat lze. */
export function deleteBlockers(input: {
  targetIsAdmin: boolean;
  memberships: Membership[];
  userId: string;
  owned: OwnedCounts;
}): string[] {
  const reasons: string[] = [];
  if (input.targetIsAdmin) reasons.push("Systémového správce nelze smazat.");
  const o = input.owned;
  const parts = [
    o.tasks && plural(o.tasks, "úkol", "úkoly", "úkolů"),
    o.projects && plural(o.projects, "projekt", "projekty", "projektů"),
    o.notes && plural(o.notes, "poznámku", "poznámky", "poznámek"),
    o.quick_todos && plural(o.quick_todos, "položku Rychlého seznamu", "položky Rychlého seznamu", "položek Rychlého seznamu"),
    o.attachments && plural(o.attachments, "přílohu", "přílohy", "příloh"),
  ].filter(Boolean);
  // Mazání účtu by kaskádou smazalo jeho úkoly a projekty i ve sdílených prostorech.
  if (parts.length) reasons.push(`Účet vlastní ${parts.join(", ")}. Smazáním by zmizely i ve sdílených prostorech.`);
  if (o.assigned) reasons.push(`Je řešitelem ${plural(o.assigned, "úkolu", "úkolů", "úkolů")}.`);
  const sole = soleOwnerWorkspaces(input.userId, input.memberships);
  if (sole.length) reasons.push(`Je jediným vlastníkem ${plural(sole.length, "prostoru", "prostorů", "prostorů")}.`);
  return reasons;
}

export function disableBlockers(input: { targetIsAdmin: boolean }): string[] {
  return input.targetIsAdmin ? ["Systémového správce nelze zakázat."] : [];
}

/** Přidání do prostoru nebo změna role. Vlastníka tady měnit nelze. */
export function membershipChangeError(input: { role: unknown; current: Membership | null; workspaceExists: boolean }): string | null {
  if (!input.workspaceExists) return "Prostor neexistuje.";
  if (typeof input.role !== "string" || !(ASSIGNABLE_ROLES as readonly string[]).includes(input.role)) return "Neplatná role.";
  if (input.current?.role === "owner") return "Vlastníka prostoru tady nelze změnit. Vlastnictví se předává v nastavení prostoru.";
  return null;
}

export function membershipRemoveError(input: { current: Membership | null }): string | null {
  if (!input.current) return "Uživatel není členem prostoru.";
  if (input.current.role === "owner") return "Vlastníka prostoru nelze odebrat. Nejdřív předej vlastnictví.";
  return null;
}
