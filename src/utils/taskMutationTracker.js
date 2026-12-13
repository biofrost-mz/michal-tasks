// Sledovač souběžných optimistických mutací na úrovni jednotlivých úkolů.
// Udržuje poslední serverem/úspěchem potvrzený základ (`base`) a frontu
// rozběhnutých lokálních patchů (`pending`) s rostoucím sekvenčním číslem.
// Pokud starší mutace selže až po dokončení novější mutace nebo Realtime
// aktualizaci, vrátí se pouze pole té neúspěšné mutace a novější změny zůstanou.

export function createTaskMutationTracker() {
  return {
    nextSeq: 0,
    entries: new Map(),
  };
}

function computeTaskFromEntry(entry) {
  const result = { ...entry.base };
  for (const mutation of entry.pending) {
    for (const [key, value] of Object.entries(mutation.patch)) {
      if (mutation.seq > (entry.baseSeq[key] || 0)) {
        result[key] = value;
      }
    }
  }
  return result;
}

export function beginTaskMutation(tracker, taskId, currentTask, patch) {
  let entry = tracker.entries.get(taskId);
  if (!entry) {
    entry = {
      base: currentTask,
      baseSeq: {},
      pending: [],
    };
    tracker.entries.set(taskId, entry);
  }
  const seq = ++tracker.nextSeq;
  entry.pending.push({ seq, patch: { ...patch } });
  return {
    seq,
    task: computeTaskFromEntry(entry),
  };
}

export function commitTaskMutation(tracker, taskId, seq) {
  const entry = tracker.entries.get(taskId);
  if (!entry) return null;

  const idx = entry.pending.findIndex((m) => m.seq === seq);
  if (idx === -1) {
    return {
      task: computeTaskFromEntry(entry),
      base: { ...entry.base },
    };
  }

  const [mutation] = entry.pending.splice(idx, 1);
  const nextBase = { ...entry.base };
  for (const [key, value] of Object.entries(mutation.patch)) {
    if (mutation.seq >= (entry.baseSeq[key] || 0)) {
      nextBase[key] = value;
      entry.baseSeq[key] = mutation.seq;
    }
  }
  entry.base = nextBase;

  const task = computeTaskFromEntry(entry);
  const base = { ...entry.base };
  if (entry.pending.length === 0) {
    tracker.entries.delete(taskId);
  }
  return { task, base };
}

export function rollbackTaskMutation(tracker, taskId, seq) {
  const entry = tracker.entries.get(taskId);
  if (!entry) return null;

  const idx = entry.pending.findIndex((m) => m.seq === seq);
  if (idx !== -1) {
    entry.pending.splice(idx, 1);
  }

  const task = computeTaskFromEntry(entry);
  if (entry.pending.length === 0) {
    tracker.entries.delete(taskId);
  }
  return task;
}

export function mergeIntoTaskMutationBase(tracker, taskId, patch) {
  const entry = tracker.entries.get(taskId);
  if (!entry || !patch) return;
  entry.base = { ...entry.base, ...patch };
}

export function applyRealtimeTaskUpdate(tracker, serverTask) {
  if (!serverTask?.id) return serverTask;
  const entry = tracker.entries.get(serverTask.id);
  if (!entry) return serverTask;
  entry.base = serverTask;
  return computeTaskFromEntry(entry);
}

export function clearTaskMutation(tracker, taskId) {
  tracker.entries.delete(taskId);
}

export function getTaskMutationBase(tracker, taskId) {
  return tracker.entries.get(taskId)?.base ?? null;
}

export function updatePendingTaskMutationPatch(tracker, taskId, seq, nextPatch) {
  const entry = tracker.entries.get(taskId);
  if (!entry) return null;
  const mutation = entry.pending.find((m) => m.seq === seq);
  if (!mutation) return null;
  mutation.patch = { ...nextPatch };
  return computeTaskFromEntry(entry);
}

export function resetTaskMutationTracker(tracker) {
  tracker.entries.clear();
}
