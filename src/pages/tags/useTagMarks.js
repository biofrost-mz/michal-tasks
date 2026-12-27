import { useAppearance } from "../../sync/useAppearance.js";
import { createContext, useContext, useMemo } from "react";
import { keyForTags, readTags } from "../../context/tagStudio.js";
export const TagMarks = createContext({});
export const useTagMarks = () => useContext(TagMarks);

export function useWorkspaceMarks(app) {
  const key = keyForTags(app.userId, app.activeWorkspaceId);
  const { meta } = useAppearance(key, readTags, app.tagDefaults, "zentero:tag-preferences");
  return useMemo(() => Object.fromEntries(app.tags.map(t => [t.id, {
    ...t, icon: meta[t.id]?.style === "dot" ? null : meta[t.id]?.icon || "tag",
  }])), [app.tags, meta]);
}
