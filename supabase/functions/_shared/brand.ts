import { emailShell, escHtml as esc } from "./email.ts";

export const table = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="table-layout:fixed">';
export function icon(app: string, name: string, size = 18, alt = "") {
  return `<img src="${esc(app)}/mail-${name}.png" width="${size}" height="${size}" alt="${esc(alt)}" style="vertical-align:middle;border:0">`;
}

// Gmail iOS inverts text but keeps the wave image. Blend only escaped text,
// never the PNG icons. https://www.hteumeuleu.com/2021/fixing-gmail-dark-mode-css-blend-modes/
export function heroText(value: string) {
  const text = esc(value).replace("Vítejte v aplikaci Zentero","Vítejte v aplikaci<br>Zentero");
  return `<span class="gmail-screen"><span class="gmail-difference">${text}</span></span>`;
}

export function hero(app: string, title: string, badge: string, subtitle = "", workspace = "", stats = "", logo = "") {
  const mark = logo ? `<img src="${esc(logo)}" alt="" width="31" height="31" style="vertical-align:middle">` : icon(app,"Logo",31);
  return `<tr><td class="em-hero-pad" bgcolor="#073e2c" background="${esc(app)}/digest-waves.png" style="background-size:100% 100%;background-repeat:no-repeat;border-radius:22px;padding:22px 24px;color:#fff">
    ${table}<tr><td width="127" style="font-size:22px;font-weight:bold;letter-spacing:-.8px">${mark} ${heroText("zentero")}</td>
    <td align="right" style="font-size:13px;color:#ffffff;text-shadow:0 1px 3px #003119;overflow-wrap:anywhere">${workspace ? icon(app,"Layers",16)+" "+heroText(workspace) : ""}</td></tr></table>
    ${table}<tr><td style="padding-top:23px">
    <h1 class="em-title" style="font-size:33px;line-height:1.12;letter-spacing:-1px;margin:0;color:white">${heroText(title)}</h1>
    ${subtitle ? `<div style="font-size:14px;color:#d4f5e1;margin-top:8px">${heroText(subtitle)}</div>` : ""}</td>
    <td width="80" align="right" style="padding-top:22px">${badge}</td></tr></table>${stats}</td></tr>`;
}

export function badge(app: string, name: string) {
  return `<div class="badge" style="width:68px;line-height:68px;text-align:center;border-radius:20px;border:1px solid #90dfab;background:#073f2b;background-image:linear-gradient(#073f2b,#073f2b);transform:rotate(7deg);box-shadow:0 0 0 5px #cbffdb19">${icon(app,name,34)}</div>`;
}

export function card(content: string) {
  return `<tr><td style="padding-top:14px">${table}<tr><td class="em-card em-pad" bgcolor="#ffffff" style="padding:22px;border:1px solid #dde7e1;border-radius:20px;color:#14241f;overflow-wrap:anywhere;word-break:break-word">${content}</td></tr></table></td></tr>`;
}

export function action(url: string, label: string) {
  return `${table}<tr><td bgcolor="#00783d" align="center" style="border-radius:13px;mso-padding-alt:15px 20px"><a href="${esc(url)}" style="display:block;padding:15px 10px;color:#fff;text-decoration:none;font-size:15px;font-weight:bold">${esc(label)} &nbsp;→</a></td></tr></table>`;
}

export function notificationFooter(app: string, note: string, settings: string) {
  return `<tr><td style="padding:23px 4px 0">
    ${table}<tr><td class="em-bd" style="border-top:1px solid #ceded5;padding:17px 3px 0">
      ${table}<tr>
        <td width="108"><a class="em-strong" style="color:#163c2a;font-weight:bold;font-size:19px;letter-spacing:-.7px;text-decoration:none" href="${esc(app)}">${icon(app,"Logo",27)} zentero</a></td>
        <td align="right"><a class="digest-link" style="color:#00733d;font-size:13px;font-weight:600;text-decoration:none;line-height:1.6" href="${esc(app)}/#user-profile">${icon(app,"SlidersHorizontal",16)} ${esc(settings)}</a></td>
      </tr></table>
      <div class="em-muted" style="margin-top:9px;color:#516960;font-size:13px;line-height:1.5">${esc(note)}</div>
    </td></tr></table>
  </td></tr>`;
}

export function authFooter(app: string, note: string, expiry: string) {
  return `<tr><td style="padding:26px 8px 0">
    ${table}<tr><td class="em-muted em-bd" align="center" style="border-top:1px solid #d5e1db;padding:18px 4px 0;color:#526760;font-size:13px;line-height:1.55">
    ${expiry ? `<div style="margin-bottom:7px">${icon(app,"Clock3",16)} ${esc(expiry)}</div>` : ""}
    <div>${expiry ? icon(app,"ShieldCheck",16)+" " : ""}${esc(note)}</div>
    <div style="margin-top:14px"><a style="text-decoration:none;font-size:17px;font-weight:bold;color:#23543d" class="em-strong" href="${esc(app)}">${icon(app,"Logo",22)} zentero</a>
    </div></td></tr></table>
  </td></tr>`;
}

export function message(title: string, preheader: string, body: string, extraStyles = "") {
  return emailShell({title,preheader,body,background:"#f3f7f5",styles:`
    u + .em-bg .gmail-screen { display:inline-block;max-width:100%;background:#000;mix-blend-mode:screen; }
    u + .em-bg .gmail-difference { display:block;color:#fff;background:#000;mix-blend-mode:difference; }
    @media only screen and (max-width:628px){.em-container{width:100%!important}.em-outer{padding:14px 8px!important}.badge{width:50px!important;line-height:50px!important}.badge img{width:26px!important;height:26px!important}.metric{font-size:22px!important}.metric img{width:19px!important;height:19px!important}}
    @media(prefers-color-scheme:dark){body,.em-bg{background:#101614!important}.em-card{background:#1b2521!important;color:#eef6f2!important}.em-card,.em-bd{border-color:#35463d!important}.em-muted{color:#b0bfb7!important}.digest-link{color:#65e8a1!important}.digest-late{color:#ff9dac!important}}
  ` + extraStyles});
}

export function status(app: string, value: string) {
  const [name,label] = value === "doing" ? ["CircleDot","Rozpracováno"] : value === "waiting" ? ["Hourglass","Čekám"] : ["Circle","K řešení"];
  return icon(app,name,16)+" "+label;
}
