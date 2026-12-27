import { describe, expect, it } from "vitest";
import { renderDailyDigest } from "./template.ts";

const digest = {
  todayStr: "2026-03-29",
  tomorrowStr: "2026-03-30",
  projectMap: { p: "Web & design" },
  workspaceMap: { w: "Studio" },
  appUrl: "https://example.invalid",
  logoUrl: "https://example.invalid/logo.png",
};
const task = { id: "1", title: "Test", project_id: "p", workspace_id: "w", due_date: digest.todayStr };

describe("Denní přehled", () => {
  it("přeskočí prázdnou zprávu a vzdálenější termíny", () => {
    expect(renderDailyDigest({ ...digest, tasks: [] })).toBeNull();
    expect(renderDailyDigest({ ...digest, tasks: [{ ...task, due_date: "2026-03-31" }] })).toBeNull();
  });

  it("řadí termíny i při přechodu na letní čas a chrání obsah HTML", () => {
    const tasks = [
      { ...task, title: "<test>", description: "A & B" },
      { ...task, id: "2", due_date: "2026-03-28" },
      { ...task, id: "3", due_date: digest.tomorrowStr },
    ];
    const email = renderDailyDigest({ ...digest, tasks })!;
    expect(email.html).toContain('class="gmail-difference">Denní přehled');
    expect(email.html.match(/class="gmail-difference">1<\/span>/g)).toHaveLength(3);
    expect(email.html).not.toContain("Otevřít Zentero");
    expect(email.html).toContain("Nastavení přehledu");
    expect(email.html).toContain('href="https://example.invalid/#user-profile"');
    expect(email.text).toContain("/#user-profile");
    expect(email.subject).toBe("1 po termínu, 1 dnes, 1 zítra · Zentero");
    expect(email.html).toContain('src="cid:zentero-digest-ring"');
    expect(email.html).toContain('alt="3 úkoly"');
    expect(email.html).not.toContain("conic-gradient");
    expect(email.attachments).toEqual([expect.objectContaining({
      content_id: "zentero-digest-ring",
      content_type: "image/png",
      content: expect.stringMatching(/^iVBORw0KGgo/),
    })]);
    expect(email.html).toContain("1 den po termínu");
    expect(email.html).toContain("&lt;test&gt;");
    expect(email.html).toContain("A &amp; B");
    expect(email.html).toContain("Web &amp; design");
    expect(email.text).toContain("Web & design");
    expect(email.html.indexOf("?task=2")).toBeLessThan(email.html.indexOf("?task=1"));
  });

  it("řadí stav, název s prioritou, projekt, popis a termín podle varianty A", () => {
    const tasks = [{ ...task, status: "doing", description: "Poznámka", priority: "high" }];
    const { html } = renderDailyDigest({ ...digest, tasks, projectIcons: { p: "globe" } })!;
    const parts = ["dg-doing.png", "?task=1", "dg-priority.png", "dg-globe.png", "dg-desc.png", "29.&nbsp;3."];
    const positions = parts.map(part => html.indexOf(part));
    expect(positions.every((pos,i) => pos > (positions[i-1] ?? -1))).toBe(true);
    expect(html).not.toContain("digest-meta");
    expect(html).toContain("dg-waiting.png");
  });

  it("omezí HTML na pět úkolů v každé sekci a v textu zachová všechny", () => {
    const tasks = Array.from({ length: 7 }, (_, index) => ({ ...task, id: String(index) }));
    tasks.push({ ...task, id: "tomorrow", due_date: digest.tomorrowStr });
    const email = renderDailyDigest({ ...digest, tasks })!;
    expect(email.subject).toBe("7 dnes, 1 zítra · Zentero");
    expect(email.html).toContain("Zobrazit další 2 úkoly");
    expect(email.html).not.toContain("?task=5");
    expect(email.html).toContain("?task=tomorrow");
    expect(email.text).toContain("?task=6");
  });
});
