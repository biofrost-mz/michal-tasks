import {
  canChangeMemberRole,
  canRemoveMember,
} from "../services/permissionService.js";
const day = 86400000;
export const roles = {
  owner: ["Vlastník", "Spravuje celý prostor, jeho název, členy i správce."],
  admin: [
    "Správce",
    "Upravuje obsah, zve členy a pozorovatele a spravuje jejich přístupy.",
  ],
  member: ["Člen", "Vytváří a upravuje úkoly, projekty a poznámky."],
  viewer: ["Pozorovatel", "Prohlíží si obsah bez možnosti úprav."],
};
export const available = (actor) =>
  Object.keys(roles).filter((r) => canChangeMemberRole(actor.role, r));
export const fold = (s) =>
  s.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
export const stamp = (n, clock = false) =>
  new Date(n).toLocaleString("cs-CZ", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/Prague",
    ...(clock ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
export const left = (i, now) => {
  const ms = Date.parse(i.expires_at) - now;
  if (ms <= 0) return "Platnost skončila";
  if (ms <= day)
    return ms < 3600000
      ? "Zbývá méně než hodina"
      : "Zbývá " + Math.ceil(ms / 3600000) + " h";
  const n = Math.min(7, Math.ceil(ms / day));
  return n < 5 ? "Zbývají " + n + " dny" : "Zbývá " + n + " dní";
};

export function label(person) {
  return (
    person.displayName?.trim() ||
    person.email ||
    "Člen " + person.userId.slice(0, 8)
  );
}
export function openTasks(app) {
  return app.tasks.filter(
    (t) =>
      t.workspaceId === app.activeWorkspaceId &&
      t.assigneeUserId &&
      !["done", "deleted"].includes(t.status),
  );
}
export function teamKey(user, workspace) {
  return (
    "zentero.team.v1:" +
    encodeURIComponent(user) +
    ":" +
    encodeURIComponent(workspace)
  );
}
export function membersFor(members, tasks, { term, role, order, pins }) {
  const rank = { owner: 0, admin: 1, member: 2, viewer: 3 };
  const counts = new Map();
  for (const task of tasks)
    counts.set(task.assigneeUserId, (counts.get(task.assigneeUserId) || 0) + 1);
  const search = fold(term);
  return members
    .filter(
      (m) =>
        (role === "all" || m.role === role) &&
        fold(label(m) + " " + (m.email || "")).includes(search),
    )
    .sort(
      (a, b) =>
        Number(pins.includes(b.userId)) - Number(pins.includes(a.userId)) ||
        (order === "tasks"
          ? (counts.get(b.userId) || 0) - (counts.get(a.userId) || 0)
          : order === "role"
            ? rank[a.role] - rank[b.role]
            : 0) ||
        label(a).localeCompare(label(b), "cs"),
    );
}

export function eligible(members, source) {
  return members.filter(
    (m) => m.userId !== source && ["owner", "admin", "member"].includes(m.role),
  );
}
export function distribute(tasks, members, source) {
  const loads = eligible(members, source).map((m) => ({
    id: m.userId,
    count: 0,
  }));
  if (!loads.length) return {};
  const dest = {};
  for (const t of tasks) {
    const current = loads.find((l) => l.id === t.assigneeUserId);
    if (current) current.count++;
  }
  for (const task of tasks.filter((t) => t.assigneeUserId === source)) {
    const best = loads.reduce((a, b) => (a.count <= b.count ? a : b));
    dest[task.id] = best.id;
    best.count++;
  }
  return dest;
}
export function planChange(app, person, next, dest) {
  const actor = app.workspaceRole;
  const id = person.userId;
  if (
    !Object.hasOwn(roles, person.role) ||
    (next !== null && !Object.hasOwn(roles, next)) ||
    id === app.userId ||
    !app.workspaceMembers.some((m) => m.userId === id && m.role === person.role)
  )
    return null;
  if (
    next === null
      ? !canRemoveMember(actor, person.role)
      : !canChangeMemberRole(actor, person.role) ||
        !canChangeMemberRole(actor, next)
  )
    return null;
  const manual = next === person.role;
  const full = !manual && (next === null || next === "viewer");
  const recipients = eligible(app.workspaceMembers, id);
  const moves = [];
  if (full || manual) {
    for (const t of openTasks(app).filter((t) => t.assigneeUserId === id)) {
      const target = dest[t.id];
      if (manual && (!target || target === id)) continue;
      if (!recipients.some((m) => m.userId === target)) return null;
      moves.push([t.id, target]);
    }
  }
  if (manual && !moves.length) return null;
  return { full, manual, moves };
}

export async function applyTeamChange(app, person, next, dest, verify, active) {
  const plan = planChange(app, person, next, dest);
  if (!plan) throw Error("Zkontroluj roli a nové řešitele.");
  const { moves, manual, full } = plan;
  const from = person.userId,
    workspaceId = app.activeWorkspaceId;
  let saved = 0;
  try {
    for (const [id, to] of moves) {
      if (!active()) throw Error();
      const result = await app.updateTask(
        id,
        (t) =>
          t.assigneeUserId === from &&
          t.workspaceId === workspaceId &&
          !["done", "deleted"].includes(t.status)
            ? { assigneeUserId: to }
            : null,
        { silent: true, handoff: { from, workspaceId } },
      );
      if (!result?.ok) throw Error();
      saved++;
    }
    if (full) await verify(workspaceId, from);
    if (!active()) throw Error();
    if (next === null) await app.removeMember(from);
    else if (!manual) await app.updateMemberRole(from, next);
  } catch (error) {
    const reason =
      error?.code === "OPEN_ASSIGNMENTS"
        ? "Člen má stále otevřené úkoly. Přístup zůstal stejný. Obnov seznam a předej zbývající úkoly."
        : "Změnu se nepodařilo dokončit. Obnov seznam a zkontroluj úkoly i přístup.";
    throw Error(
      (saved ? "Předáno " + saved + " z " + moves.length + " úkolů. " : "") +
        reason,
    );
  }
  return saved;
}
