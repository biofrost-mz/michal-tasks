import { icon, notificationFooter, hero, heroText, message, table } from "../_shared/brand.ts";
import { escHtml } from "../_shared/email.ts";

const SECTION_LIMIT = 5;
const PRIORITY_LABELS: Record<string, string> = {
  critical: "Kritická",
  high: "Vysoká",
  medium: "Střední",
  low: "Nízká",
};

type Task = Record<string, string>;
interface Digest {
  tasks: Task[];
  projectIcons?: Record<string, string>;
  projectMap: Record<string, string>;
  workspaceMap: Record<string, string>;
  todayStr: string;
  tomorrowStr: string;
  appUrl: string;
  logoUrl: string;
}

function plUkol(n: number): string {
  return n === 1 ? "úkol" : n >= 2 && n <= 4 ? "úkoly" : "úkolů";
}
function plDni(n: number): string {
  return n === 1 ? "den" : n >= 2 && n <= 4 ? "dny" : "dní";
}

function daysOverdue(due: string, todayStr: string): number {
  const diff = (new Date(todayStr + "T00:00:00Z").getTime() - new Date(due + "T00:00:00Z").getTime()) / 86400000;
  return Math.max(1, Math.round(diff));
}

function taskDetails(task: Task, digest: Digest) {
  const workspace = digest.workspaceMap[task.workspace_id] ?? "Workspace";
  const project = digest.projectMap[task.project_id] ?? "Bez projektu";
  const priority = task.priority ? PRIORITY_LABELS[task.priority] ?? task.priority : "Normální";
  const url = `${digest.appUrl}/?task=${encodeURIComponent(task.id)}`;
  return { title: task.title || "Bez názvu", workspace, project, priority, url };
}

const states = { todo: "K řešení", doing: "Rozpracováno", waiting: "Čekám" };
const projectIcons = new Set("layers book-open coffee code-xml camera house briefcase rocket compass flame heart palette globe zap shield star target folder smartphone".split(" "));

function taskRow(task: Task, digest: Digest, color: string) {
  const { title, workspace, project, priority, url } = taskDetails(task, digest);
  const state = task.status === "doing" || task.status === "waiting" ? task.status : "todo";
  const key = digest.projectIcons?.[task.project_id] ?? "";
  const projectIcon = projectIcons.has(key) ? key : "folder";
  const showSpace = digest.tasks.some(t => t.workspace_id !== task.workspace_id);
  const due = new Date(task.due_date+"T12:00:00Z");
  const date = `${due.getUTCDate()}.&nbsp;${due.getUTCMonth()+1}.`;
  const days = daysOverdue(task.due_date,digest.todayStr);
  const late = task.due_date < digest.todayStr ? ` title="${days} ${plDni(days)} po termínu"` : "";
  const detail = task.description?.trim();
  const description = detail?.length > 320 ? detail.slice(0,320)+"…" : detail;
  const urgent = task.priority === "high" || task.priority === "critical";
  const meta = (name: string, value: string, weight: number) => `
    <tr><td width="20" valign="top" style="padding-top:5px">${icon(digest.appUrl,"dg-"+name,14)}</td>
    <td class="em-muted" style="padding-top:5px;font-size:13px;font-weight:${weight};line-height:1.42;color:#526760;overflow-wrap:anywhere;word-break:break-word">${escHtml(value)}</td></tr>`;
  return `<tr><td class="em-bd" style="border-top:1px solid #14241f1a;padding:13px 12px">
    ${table}<tr>
      <td width="27" valign="top" style="padding-top:1px">${icon(digest.appUrl,"dg-"+state,19,states[state])}</td>
      <td valign="top" style="overflow-wrap:anywhere;word-break:break-word">
        <a class="em-strong" style="color:#14241f;font-size:15px;font-weight:700;line-height:1.35;letter-spacing:-.25px;text-decoration:none" href="${escHtml(url)}">${escHtml(title)}</a>${urgent ? "&nbsp;"+icon(digest.appUrl,"dg-priority",14,priority+" priorita") : ""}
        ${table}${meta(projectIcon,showSpace ? project+" · "+workspace : project,600)}${description ? meta("desc",description,400) : ""}</table>
      </td>
      <td class="dg-date" width="47" valign="top" align="right"${late} style="padding-top:3px;font-size:12px;font-weight:bold;color:${color}">${date}</td>
    </tr></table>
  </td></tr>`;
}

interface Group {
  id: string;
  label: string;
  items: Task[];
}

function taskGroup(group: Group, digest: Digest) {
  const { items, id, label } = group;
  if (!items.length) return "";
  const extra = items.length - SECTION_LIMIT;
  const overdue = id === "overdue";
  const [name,color] = overdue ? ["late","#b32941"] : id === "today" ? ["now","#00783d"] : ["next","#225ac8"];
  return `<tr><td style="padding-top:14px">${table}<tr><td class="dg-${name} ${overdue ? "dg-overdue" : "em-card"}" bgcolor="${overdue?"#fff4f5":"#ffffff"}" style="border:1px solid ${overdue?"#e9bec4":"#dde7e1"};border-radius:18px">
    ${table}<tr><td style="padding:12px">
      <h2 class="${overdue?"digest-late":"em-strong"}" style="margin:0;color:${overdue?color:"#14241f"};font-size:16px;letter-spacing:-.3px;line-height:1.35">${icon(digest.appUrl,"dg-"+name,18)}&nbsp; ${label} &nbsp;<span class="em-soft em-muted" style="background:#ebf0ed;border-radius:7px;padding:2px 7px;font-size:13px;color:#526760">${items.length}</span></h2>
    </td></tr>
    ${items.slice(0, SECTION_LIMIT).map(task => taskRow(task,digest,color)).join("")}
    ${extra > 0 ? `<tr><td style="padding:0 12px 14px"><a class="digest-link" href="${escHtml(digest.appUrl)}/#tasks" style="color:#00783d;font-weight:600;font-size:14px">Zobrazit další ${extra} ${plUkol(extra)}</a></td></tr>` : ""}
    </table></td></tr></table></td></tr>`;
}

function legend(app: string) {
  return `<tr><td align="center" class="em-muted" style="padding-top:17px;color:#526760;font-size:11px;line-height:2">${Object.entries(states).map(([id,label])=>`<span style="white-space:nowrap">${icon(app,"dg-"+id,15)} ${label}</span>`).join(" &nbsp; ")}</td></tr>`;
}

export function renderDailyDigest(digest: Digest) {
  const { tasks, todayStr, tomorrowStr, appUrl, logoUrl } = digest;
  const groups = [
    { id: "overdue", label: "Po termínu", items: tasks.filter((t) => t.due_date < todayStr) },
    { id: "today", label: "Dnes", items: tasks.filter((t) => t.due_date === todayStr) },
    { id: "tomorrow", label: "Zítra", items: tasks.filter((t) => t.due_date === tomorrowStr) },
  ];
  const active = groups.filter((group) => group.items.length);
  if (!active.length) return null;
  const today = new Date(todayStr + "T12:00:00Z");
  const date = today.toLocaleDateString("cs-CZ", { timeZone: "Europe/Prague", weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const dateLabel = date[0].toUpperCase() + date.slice(1);
  const summary = active.map(({ label, items }) => `${items.length} ${label.toLowerCase()}`).join(", ");
  const text = [
    `Denní přehled · ${dateLabel}`,
    summary,
    ...active.map(({ label, items }) => [
      label,
      ...items.map((task) => {
        const { title, workspace, project, priority, url } = taskDetails(task, digest);
        return `- ${title} (${project}, ${workspace}, priorita: ${priority})\n  ${url}`;
      }),
    ].join("\n")),
    `Nastavení přehledu: ${appUrl}/#user-profile`,
  ].join("\n\n");

  const app = escHtml(appUrl);
  const colors = ["#ffa2af","#7bf0af","#9bc5ff"];
  const stats = `<div style="padding-top:21px">${table}<tr>${groups.map(({id,label,items},i)=>`
    ${i ? '<td width="8"></td>' : ""}
    <td class="metric" align="center" bgcolor="#073529" style="background-image:linear-gradient(#073529,#073529);border:1.5px solid ${colors[i]};border-radius:15px;padding:12px 0;color:#fff;font-size:28px;font-weight:bold">
      <img src="${app}/mail-${id}.png" width="25" height="25" style="vertical-align:middle" alt="${label}"> ${heroText(String(items.length))}
    </td>`).join("")}</tr></table></div>`;
  const count = active.reduce((sum,g)=>sum+g.items.length,0);
  const a = groups[0].items.length/count*100;
  const b = a+groups[1].items.length/count*100;
  const ring = `<div style="background:#73eca6;background:conic-gradient(${colors[0]} ${a}%,${colors[1]} ${a}% ${b}%,${colors[2]} ${b}%);padding:5px;border-radius:50%;width:66px">
    <div style="border-radius:50%;background:#063828;background-image:linear-gradient(#063828,#063828);text-align:center;padding:11px 0;color:white;font-size:26px;font-weight:bold;line-height:28px">${heroText(String(count))}<div style="font-size:12px;line-height:16px">${heroText(plUkol(count))}</div></div></div>`;
  const workspace = tasks.every(t=>t.workspace_id===tasks[0].workspace_id) ? digest.workspaceMap[tasks[0].workspace_id] : "";
  const body = hero(appUrl,"Denní přehled",ring,dateLabel,workspace,stats,logoUrl)
    + active.map(group=>taskGroup(group,digest)).join("")
    + legend(appUrl)
    + notificationFooter(appUrl,"Čas doručení můžeš změnit nebo přehled vypnout v nastavení na záložce Upozornění.","Nastavení přehledu");
  const html = message("Denní přehled · Zentero",dateLabel+" · "+summary,body,`
    @media (prefers-color-scheme: dark) {
      .dg-overdue {background:#2b272a!important;border-color:#84555e!important}
      .dg-late .dg-date {color:#ff91a1!important}
      .dg-now .dg-date {color:#49e68a!important}
      .dg-next .dg-date {color:#8cb4ff!important}
    }`);
  return { subject: `${summary} · Zentero`, html, text };
}
