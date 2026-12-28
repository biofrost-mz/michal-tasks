import { useState } from "react";
import { supabase } from "../supabase.js";
import { archiveChat, restoreChat } from "./savedChat.js";
export default function SavedChats({ app, history, map, restore, busy }) {
  const [list, set] = useState([]),
    [status, tell] = useState(""),
    [loading, wait] = useState(false);
  const scope = { workspace_id: app.activeWorkspaceId, user_id: app.userId };
  const table = () => supabase.from("assistant_history");
  async function run(action, id) {
    wait(true);
    tell("");
    try {
      if (action === "open") {
        const { data } = await table()
          .select("turns")
          .match({ ...scope, id })
          .single()
          .throwOnError();
        const snapshot = await restoreChat(data.turns, map);
        restore(snapshot);
        tell("Chat načten.");
        return;
      }
      if (action === "save")
        await table()
          .insert({ ...scope, turns: await archiveChat(history) })
          .throwOnError();
      if (action === "delete")
        await table()
          .delete()
          .match({ ...scope, id })
          .throwOnError();
      const { data } = await table()
        .select("id,created_at")
        .match(scope)
        .order("created_at", { ascending: false })
        .throwOnError();
      set(data);
      tell(
        action === "save"
          ? "Kopie uložená."
          : data.length
            ? ""
            : "Žádné uložené chaty.",
      );
    } catch {
      tell(
        action === "open"
          ? "Chat nelze otevřít. Podklady se mohly změnit nebo už nejsou dostupné."
          : "Historie není dostupná. Aktuální chat zůstává v paměti.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <details
      open
      onToggle={(e) => {
        if (e.currentTarget.open) run("list");
      }}
    >
      <summary>Moje uložené chaty</summary>
      <small>
        Na všech tvých zařízeních v tomto prostoru. Uloží se otázky, odpovědi a
        odkazy na podklady. Nový chat uložené kopie zachová.
      </small>
      {history.length > 0 && (
        <button
          type="button"
          className="za-link"
          disabled={loading || busy}
          onClick={() => run("save")}
        >
          Uložit kopii chatu
        </button>
      )}
      <small role="status">{loading ? "Pracuji…" : status}</small>
      {list.map((item) => (
        <div className="za-tools" key={item.id}>
          <button
            type="button"
            disabled={loading || busy}
            onClick={() => {
              if (
                !history.length ||
                window.confirm("Nahradit aktuální konverzaci uloženou kopií?")
              )
                run("open", item.id);
            }}
          >
            {new Date(item.created_at).toLocaleString("cs-CZ")}
          </button>
          <button
            type="button"
            disabled={loading || busy}
            onClick={() => {
              if (window.confirm("Smazat uloženou kopii ze všech zařízení?"))
                run("delete", item.id);
            }}
          >
            Smazat
          </button>
        </div>
      ))}
    </details>
  );
}
