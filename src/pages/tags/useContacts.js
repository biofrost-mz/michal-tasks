import { useEffect, useState } from "react";
import { fetchDirectory, saveDirectory } from "../../services/directoryService.js";

export function useContacts(space, enabled) {
  const [data, set] = useState(null);
  useEffect(() => {
    if (!space || !enabled) return;
    let request = 0;
    function load() {
      const current = ++request;
      fetchDirectory(space).then(entries => {
        if (request === current) set({space,entries});
      }).catch(() => {
        if (request === current) set({space,entries:[],error:true});
      });
    }
    load();
    window.addEventListener("zentero:directory-updated", load);
    window.addEventListener("online", load);
    window.addEventListener("focus", load);
    return () => {
      request++;
      window.removeEventListener("zentero:directory-updated", load);
      window.removeEventListener("online", load);
      window.removeEventListener("focus", load);
    };
  },[space, enabled]);
  return enabled && data?.space === space ? data : null;
}

// Read the current revision after task persistence, including any previous quick entry.
export async function connectCreated(task, contact) {
  const saved = await task.persistPromise;
  if (!saved?.ok || saved.data?.queued || task.workspaceId !== contact.workspace_id)
    throw Error("task_not_available");
  return connectSavedTask(task.id,task.workspaceId,contact);
}

export async function connectSavedTask(id,space,contact) {
  if (!id || !space || space!==contact.workspace_id) throw Error("task_not_available");
  const entries = await fetchDirectory(space);
  const entry = entries.find(e => e.id === contact.id);
  if (!entry) throw Error("missing_contact");
  if (!entry.tasks.includes(id)) {
    await saveDirectory(space, entry, {...entry,tasks:[...entry.tasks,id]});
    window.dispatchEvent(new Event("zentero:directory-updated"));
  }
}
