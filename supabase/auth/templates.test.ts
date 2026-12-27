import { describe, expect, it } from "vitest";
import { renderAuth } from "./templates.ts";
import { reminderHtml } from "../functions/task-reminders/template.ts";
import { existsSync } from "node:fs";

describe("Zentero e-maily", () => {
  for (const type of ["confirmation","magic_link","recovery"] as const) {
    it(type+" zachová jediný ověřovací odkaz a platnost v patičce",()=>{
      const {html} = renderAuth(type);
      expect(html).toMatch(/<h1[^>]*><span class="gmail-screen"><span class="gmail-difference">/);
      expect(html).toContain("u + .em-bg .gmail-screen");
      expect(html).toContain("mix-blend-mode:difference");
      expect(html).not.toContain("#user-profile");
      expect(html).toContain("mail-ShieldCheck");
      expect(html.match(/{{ .ConfirmationURL }}/g)).toHaveLength(1);
      expect(html).toContain('href="{{ .ConfirmationURL }}"');
      expect(html.indexOf("mail-Clock3")).toBeGreaterThan(html.indexOf("ConfirmationURL"));
      for(const [,file] of html.matchAll(/https:\/\/tasks.zichmichal.cz\/([\w-]+\.png)/g)) {
        expect(existsSync("public/"+file)).toBe(true);
      }
    });
  }
  it("oddělí úkoly z různých prostorů a escapuje obsah",()=>{
    const tasks = ["a","b"].map(id=>({id,workspace_id:id,status:"doing",title:"A & B",description:"<img>"}));
    const html = reminderHtml(tasks,{}, {a:"Studio",b:"Tým"},"https://example.invalid","","Dnes");
    expect(html).toContain('class="gmail-difference">Připomínka 2 úkolů');
    expect(html.match(/Otevřít úkol/g)).toHaveLength(2);
    expect(html).toContain("mail-SlidersHorizontal.png");
    for(const text of ["Studio","Tým","?task=a","?task=b","Rozpracováno","A &amp; B","&lt;img&gt;","Nastavení připomínek"]) expect(html).toContain(text);
  });
});
