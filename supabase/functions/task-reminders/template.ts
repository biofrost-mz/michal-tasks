import { escHtml as esc } from "../_shared/email.ts";
import { action, badge, card, notificationFooter, hero, icon, message, status, table } from "../_shared/brand.ts";

type Fields = Record<string,string>;
const priorities: Fields = {critical:"Kritická", high:"Vysoká", medium:"Střední", low:"Nízká"};

function date(value: string, time = false) {
  if (!value) return "Bez termínu";
  return new Date(time ? value : value+"T12:00:00Z").toLocaleString("cs-CZ",{
    timeZone:"Europe/Prague",day:"numeric",month:"long",
    ...(time ? {hour:"2-digit",minute:"2-digit"} as const : {}),
  });
}

export function reminderHtml(tasks: Fields[], projects: Fields, workspaces: Fields, app: string, logo: string, dateLabel: string) {
  const multiple = tasks.length > 1;
  const title = multiple ? `Připomínka ${tasks.length} úkolů` : "Připomínka úkolu";
  const shared = tasks.every(t=>t.workspace_id === tasks[0].workspace_id);
  const items = tasks.map(t=>{
    const workspace = workspaces[t.workspace_id] || "Workspace";
    const project = projects[t.project_id] || "Bez projektu";
    const high = ["high","critical"].includes(t.priority);
    return card(`
      <div class="em-muted" style="font-size:13px;font-weight:bold;color:#526760">${esc(shared ? project : workspace+" · "+project)} &nbsp; · &nbsp; ${status(app,t.status)}</div>
      <h2 style="margin:17px 0 7px;font-size:24px;letter-spacing:-.7px">${esc(t.title || "Bez názvu")}</h2>
      ${t.description ? `<div class="em-muted" style="font-size:15px;line-height:1.5;color:#526760">${esc(t.description.slice(0,320))}${t.description.length>320?"…":""}</div>` : ""}
      ${multiple ? `<p class="em-muted" style="font-size:13px;color:#526760">${icon(app,"Clock3",16)} ${date(t.remind_at,true)}</p>` : ""}
      <div style="padding:18px 0">${table}<tr>
      <td style="background:#edf9f2;border:1px solid #b7dec8;padding:12px;border-radius:14px;color:#18533a;font-size:14px">${icon(app,"CalendarDays")} Termín<br><b>${date(t.due_date)}</b></td>
      <td width="10"></td>
      <td style="background:${high?"#fff1f2":"#f3f6f5"};border:1px solid ${high?"#f2c4cb":"#dce4df"};padding:12px;border-radius:14px;color:${high?"#ab3248":"#41554c"};font-size:14px">${icon(app,"Flag")} Priorita<br><b>${esc(priorities[t.priority] || t.priority || "Normální")}</b></td>
      </tr></table></div>
      ${action(app+"/?task="+encodeURIComponent(t.id),"Otevřít úkol")}`);
  }).join("");
  return message(title+" · Zentero",title+" · "+dateLabel,
    hero(app,title,badge(app,"BellRing"),multiple ? dateLabel : date(tasks[0].remind_at,true),shared ? workspaces[tasks[0].workspace_id] : "","",logo)
    +items+notificationFooter(app,"Čas připomínky upravíš přímo u úkolu. E-maily můžeš vypnout na záložce Upozornění.","Nastavení připomínek"));
}
