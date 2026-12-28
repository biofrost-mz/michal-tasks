import { useMemo } from "react";
import { useSpaceSettings } from "../context/workspacePreferences.js";
import { entryIndex, suggest } from "../components/quickadd/suggestions.js";
import ContactSuggestions from "../components/quickadd/ContactSuggestions.jsx";
import { useContacts, connectSavedTask } from "../pages/tags/useContacts.js";
import { rememberChoice } from "./learning.js";
import "../components/quickadd/entry.css";
import "./insights.css";

export function useChoices(app) {
  const {
    activeWorkspaceId: id,
    userId: user,
    tasks,
    projects,
    tags,
  } = app || {};
  const { value: space } = useSpaceSettings(user, id, !!app);
  const directory = useContacts(id, !!user && !app?.demo);
  const entry = useMemo(
    () =>
      tasks &&
      entryIndex(
        tasks,
        projects || [],
        tags || [],
        user,
        id,
        space.ai?.excluded,
      ),
    [tasks, projects, tags, user, id, space.ai?.excluded],
  );
  return { space, directory, entry };
}

export async function savedChoice(app, id, title, contact, enabled) {
  if (enabled) rememberChoice(app.userId, app.activeWorkspaceId, id, title);
  if (contact) await connectSavedTask(id, app.activeWorkspaceId, contact);
}

export function ChoiceFields({ model, form, change, contact, pickContact }) {
  const { space, entry } = model;
  if (!entry || !space || !form.title.trim() || space.suggestions === false)
    return null;
  const result = suggest(entry, space, form);
  const project = !form.projectId && result?.project;
  const tags = result?.tags.filter((t) => !form.tagIds.includes(t.id)) || [];
  return (
    <>
      <ContactSuggestions
        m={{
          ...model,
          form,
          entryTitle: form.title,
          editField: change,
          contact,
          pickContact,
        }}
      />
      {(project || tags.length > 0) && (
        <div className="zi-panel">
          <small>Návrhy podle zadání</small>
          {project && (
            <button
              type="button"
              onClick={() => change("projectId", project.id)}
            >
              + {project.name}
            </button>
          )}
          {tags.map((t) => (
            <button
              type="button"
              key={t.id}
              onClick={() => change("tagIds", [...form.tagIds, t.id])}
            >
              + #{t.name}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
