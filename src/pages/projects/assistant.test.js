import { describe, expect, it, vi } from "vitest";
import {
  selection,
  sources,
  mentions,
  proposals,
  requestFor,
  conversations,
} from "./assistant.js";
import {
  readConversations,
  saveTurn,
  deleteConversation,
} from "../../services/projectChatService.js";
import { supabase } from "../../supabase.js";
vi.mock("../../supabase.js", () => ({ supabase: { from: vi.fn() } }));

const scope = { workspaceId: "ws", userId: "me", projectId: "p" };
const base = {
  title: "Zápis z porady",
  workspaceId: "ws",
  primaryProjectId: "p",
  content: "<b>Čas</b>",
};
describe("Projektový asistent", () => {
  it("izoluje zdroje prostorů a projektů a vynechá archiv i koš", () => {
    const items = sources(
      {
        id: "p",
        tasks: [
          { id: "t", workspaceId: "b", projectId: "p" },
          { id: "x", workspaceId: "ws", projectId: "x" },
        ],
      },
      [
        base,
        { ...base, id: "1" },
        { ...base, id: "2", workspaceId: "b" },
        { ...base, id: "3", archived: true },
        { ...base, id: "4", status: "deleted" },
        { ...base, id: "5", primaryProjectId: "x" },
      ],
      "ws",
    );
    expect(items.map((x) => x.key)).toEqual(["note:1"]);
    expect(requestFor({}, items, [], "test").projectContext.notes).toEqual([
      { title: base.title, content: "Čas" },
    ]);
  });
  it("výběr uplatní před limitem a prázdný výběr respektuje", () => {
    const notes = Array.from({ length: 70 }, (_, id) => ({
      key: "note:" + id,
      kind: "note",
    }));
    expect(selection(notes, null)).toHaveLength(50);
    expect(selection(notes, ["note:68"])).toEqual([notes[68]]);
    expect(selection(notes, [])).toEqual([]);
  });
  it("nespojí dvě shodná jména se zdrojem ani část slova", () => {
    expect(mentions("Zápis z porady", [base, base])).toEqual([]);
    expect(mentions("Zápis z porady", [{ title: "porad" }])).toEqual([]);
    expect(mentions("Zapis z porady.", [base])).toHaveLength(1);
  });
  it("návrhy vybere ze sekce kroků", () => {
    expect(
      proposals(
        "- Riziko\n### Další kroky\n1. **Zkontrolovat**\n- [ ] Odeslat",
      ),
    ).toEqual(["Zkontrolovat", "Odeslat"]);
  });
  it("historie rozdělí staré a nové konverzace", () => {
    const messages = [
      { role: "user", content: "Starší" },
      { role: "user", thread_id: "a", content: "Nová" },
      { role: "assistant", thread_id: "a", content: "Odpověď" },
    ];
    expect(
      conversations(messages).map((t) => [t.id, t.messages.length]),
    ).toEqual([
      ["a", 2],
      [null, 1],
    ]);
  });
  it("staré schéma načte bez metadat a uloží dvojici najednou", async () => {
    const q = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi
        .fn()
        .mockResolvedValueOnce({ error: { code: "42703" } })
        .mockResolvedValueOnce({ data: [] }),
      insert: vi.fn().mockResolvedValue({ error: null }),
    };
    supabase.from.mockReturnValue(q);
    expect((await readConversations(scope)).legacy).toBe(true);
    expect(q.eq).toHaveBeenCalledWith("workspace_id", "ws");
    expect(q.eq).toHaveBeenCalledWith("project_id", "p");
    await saveTurn(
      scope,
      [
        { id: "1", role: "user", content: "Dotaz" },
        { id: "2", role: "assistant", content: "Odpověď" },
      ],
      true,
    );
    expect(q.insert.mock.calls[0][0]).toHaveLength(2);
    expect(q.insert.mock.calls[0][0][0]).not.toHaveProperty("thread_id");
  });
  it("chybu oprávnění nepovažuje za staré schéma", async () => {
    const q = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue({ error: { code: "42501" } }),
    };
    supabase.from.mockReturnValue(q);
    await expect(readConversations(scope)).rejects.toMatchObject({
      code: "42501",
    });
    expect(q.limit).toHaveBeenCalledTimes(1);
  });
  it("odstraní jen vybrané vlákno a nepřijme nepotvrzené smazání", async () => {
    const q = {
      delete: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      select: vi.fn().mockResolvedValue({ data: [] }),
    };
    supabase.from.mockReturnValue(q);
    await expect(deleteConversation(scope, "a", false)).rejects.toThrow();
    expect(q.eq.mock.calls).toEqual([
      ["workspace_id", "ws"],
      ["project_id", "p"],
      ["thread_id", "a"],
    ]);
  });
});
