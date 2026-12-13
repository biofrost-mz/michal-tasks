// Sdílená doménová logika přehledu (DashboardPage):
// 1) Vzájemně se vylučující rozdělení aktivních úkolů do hlavních stavových sekcí
//    v pořadí: Po termínu -> Rozpracované -> Čekající -> Ostatní aktivní (To do).
// 2) Pravdivé důvody doporučení založené výhradně na doložených polích úkolu
//    (žádné vymyšlené podúkoly ani neexistující závislosti).

/**
 * Rozdělí aktivní (nedokončené) úkoly do čtyř vzájemně se vylučujících stavových sekcí:
 * 1. `overdue` (`t.overdue === true`) — úkol si zachovává svůj skutečný `status` / `statusClass`.
 * 2. `doing` (`!t.overdue && t.status === "doing"`).
 * 3. `waiting` (`!t.overdue && t.status === "waiting"`).
 * 4. `todo` (`!t.overdue && t.status !== "doing" && t.status !== "waiting"`).
 */
export function partitionDashboardTasks(activeTasks = []) {
  const overdue = [];
  const doing = [];
  const waiting = [];
  const todo = [];

  if (!Array.isArray(activeTasks)) {
    return { overdue, doing, waiting, todo };
  }

  for (const task of activeTasks) {
    if (!task || task.status === "done" || task.status === "deleted") continue;
    if (task.overdue) {
      overdue.push(task);
    } else if (task.status === "doing") {
      doing.push(task);
    } else if (task.status === "waiting") {
      waiting.push(task);
    } else {
      todo.push(task);
    }
  }

  return { overdue, doing, waiting, todo };
}

/**
 * Sestaví text důvodu doporučení výhradně na základě reálných vlastností úkolu.
 * Pokud úkol nemá podúkoly, nikdy netvrdí opak; nikdy nevymýšlí závislosti/blokování.
 */
export function buildTaskSuggestionReason(task) {
  if (!task) return "Aktivní úkol připravený ke zpracování";

  const hasSubtasks = Number(task.hasSubtasks) > 0;
  const doneSubtasks = Number(task.doneSubtasks) || 0;
  const remainingSubtasks = hasSubtasks ? Math.max(0, Number(task.hasSubtasks) - doneSubtasks) : 0;

  if (task.overdue) {
    if (hasSubtasks && remainingSubtasks > 0) {
      return `Po termínu · zbývá ${remainingSubtasks} z ${task.hasSubtasks} podúkolů`;
    }
    if (task.status === "waiting" && task.waitingFor) {
      return `Po termínu · čeká na: ${task.waitingFor}`;
    }
    return "Po termínu — zaslouží si pozornost dnes";
  }

  if (task.priority === "high") {
    if (task.status === "waiting" && task.waitingFor) {
      return `Vysoká priorita · čeká na: ${task.waitingFor}`;
    }
    if (hasSubtasks && remainingSubtasks > 0) {
      return `Vysoká priorita · zbývá ${remainingSubtasks} podúkolů`;
    }
    if (task.due) {
      return `Vysoká priorita · termín ${task.due}`;
    }
    return "Vysoká priorita";
  }

  if (task.status === "doing") {
    if (hasSubtasks && remainingSubtasks > 0) {
      return `Rozpracovaný úkol · zbývá ${remainingSubtasks} podúkolů`;
    }
    return "Rozpracovaný úkol — nejblíže dokončení";
  }

  if (task.status === "waiting") {
    if (task.waitingFor) {
      return `Čeká na: ${task.waitingFor}`;
    }
    return "Ve stavu čekání — zkontroluj posun";
  }

  if (task.starred) {
    return "Označený mezi Top úkoly";
  }

  if (task.due) {
    return `Naplánovaný termín: ${task.due}`;
  }

  return "Aktivní úkol připravený k zahájení";
}
