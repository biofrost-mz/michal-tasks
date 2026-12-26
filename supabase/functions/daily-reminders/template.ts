import { card, notificationFooter, hero, heroText, message, status, table } from "../_shared/brand.ts";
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

function taskRow(task: Task, digest: Digest, first: boolean) {
  const { title, workspace, project, priority, url } = taskDetails(task, digest);
  const overdue = task.due_date < digest.todayStr;
  const days = overdue ? daysOverdue(task.due_date, digest.todayStr) : 0;
  const late = overdue
    ? `<span class="digest-late" style="color:#b32941;font-weight:600">${days} ${plDni(days)} po termínu</span> &nbsp;·&nbsp; `
    : "";
  const detail = task.description?.trim();
  const description = detail?.length > 320 ? detail.slice(0,320)+"…" : detail;
  const divider = first ? "" : "border-top:1px solid #e6ece9;";
  const urgent = task.priority === "high" || task.priority === "critical";
  const priorityLabel = task.priority
    ? ` &nbsp;·&nbsp; <span class="${urgent ? "digest-late" : "em-muted"}" style="color:${urgent ? "#b32941" : "#526760"}">${escHtml(priority)}&nbsp;priorita</span>`
    : "";
  return `<tr>
    <td class="digest-task em-bd" style="${divider}padding:14px 0;overflow-wrap:anywhere;word-break:break-word">
      <a class="digest-title em-strong" style="color:#14241f;font-size:16px;font-weight:700;line-height:1.35;letter-spacing:-.25px;text-decoration:none" href="${escHtml(url)}">${escHtml(title)}</a>
      ${description ? `<div class="em-muted" style="margin-top:4px;color:#4e6058;font-size:14px;line-height:1.45">${escHtml(description)}</div>` : ""}
      <div class="digest-meta em-muted" style="margin-top:6px;color:#526760;font-size:12.5px;line-height:1.5">${status(digest.appUrl,task.status)} &nbsp;·&nbsp; ${late}${escHtml(project)} &nbsp;·&nbsp; ${escHtml(workspace)}${priorityLabel}</div>
    </td>
    <td class="em-bd" width="32" align="right" style="${divider}">
      <a class="digest-link" href="${escHtml(url)}" aria-label="Otevřít úkol" style="display:block;color:#00783d;text-decoration:none;font-size:23px;line-height:44px">›</a>
    </td>
  </tr>`;
}

interface Group {
  id: string;
  label: string;
  tint: string;
  items: Task[];
}

function taskGroup(group: Group, digest: Digest) {
  const { items, id, label, tint } = group;
  if (!items.length) return "";
  const extra = items.length - SECTION_LIMIT;
  return card(`
    <table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr>
      <td class="digest-icon" width="32" height="32" align="center" bgcolor="${tint}" style="border-radius:10px">
        <img src="${escHtml(digest.appUrl)}/digest-${id}.png" width="19" height="19" alt="" style="display:block;border:0">
      </td>
      <td style="padding-left:10px"><h2 class="em-strong" style="margin:0;color:#14241f;font-size:19px;letter-spacing:-.5px;line-height:1.25">${label}</h2></td>
    </tr></table>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="table-layout:fixed">
      ${items.slice(0, SECTION_LIMIT).map((task, index) => taskRow(task, digest, index === 0)).join("")}
    </table>
    ${extra > 0 ? `<a class="digest-link" href="${escHtml(digest.appUrl)}/#tasks" style="color:#00783d;font-weight:600;font-size:14px">Zobrazit další ${extra} ${plUkol(extra)}</a>` : ""}
  `);
}

export function renderDailyDigest(digest: Digest) {
  const { tasks, todayStr, tomorrowStr, appUrl, logoUrl } = digest;
  const groups = [
    { id: "overdue", label: "Po termínu", tint: "#fcebee", items: tasks.filter((t) => t.due_date < todayStr) },
    { id: "today", label: "Dnes", tint: "#dcf8e9", items: tasks.filter((t) => t.due_date === todayStr) },
    { id: "tomorrow", label: "Zítra", tint: "#eaf0fc", items: tasks.filter((t) => t.due_date === tomorrowStr) },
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
    + notificationFooter(appUrl,"Čas doručení můžeš změnit nebo přehled vypnout v nastavení na záložce Upozornění.","Nastavení přehledu");
  const html = message("Denní přehled · Zentero",dateLabel+" · "+summary,body);
  return { subject: `${summary} · Zentero`, html, text };
}
