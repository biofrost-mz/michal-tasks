import SuggestionPanel from "../../design/SuggestionPanel.jsx";
import { ContactMark } from "../../pages/tags/ContactMark.jsx";
import { contactHints } from "../../pages/tags/relationships.js";
import { ProjectGlyph } from "../pickers/pickers.jsx";
import { Check, Plus } from "lucide-react";
import "../../pages/tags/directory.css";

export default function ContactSuggestions({ m }) {
  const { directory, contact, pickContact, form, entryTitle, editField } = m;
  if (!directory || m.space?.suggestions===false) return null;
  const hints = contactHints(directory.entries, m.entry, {...form,title:entryTitle});
  if (contact && !hints.some(h=>h.entry.id===contact.id)) hints.unshift({entry:contact,tags:[]});
  if (!hints.length) return null;
  return <SuggestionPanel className="entry-box contact-hints" label="Kontakty k úkolu">
    {hints.map(({entry, repeated, semantic, direct, project, tags, count}) => {
      const chosen = contact?.id === entry.id;
      return <div key={entry.id}>
        <button type="button" className="contact-pick" aria-pressed={chosen}
          onClick={()=>pickContact(chosen ? null : entry)}>
          <ContactMark entry={entry} />
          <span>{entry.name}<small>{chosen ? "Propojím po uložení" : direct ? "Shoda jména · propojit" : repeated ? "Podle tvých voleb" : semantic ? "Podobný význam · "+count+" úkolů" : "Stejný projekt a štítek · "+count+" úkolů"}</small></span>
          {chosen ? <Check /> : <Plus />}
        </button>
        {(project || tags.length>0) && <div className="contact-pattern">
          <small>Podle historie</small>
          {project && <button type="button" onClick={()=>editField("projectId",project.id)}><ProjectGlyph project={project} size={15}/>{project.name}</button>}
          {tags.map(tag=><button type="button" key={tag.id} onClick={()=>editField("tagIds",[...form.tagIds,tag.id])}>#{tag.name}</button>)}
        </div>}
      </div>;
    })}
  </SuggestionPanel>;
}
