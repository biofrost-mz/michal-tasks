import { IconImage } from "../../design/IconImage.jsx";
import { isIconImage } from "../../design/iconImage.js";
import { useId } from "react";
import { NotebookPen, Users, SquareCheckBig, Bug, GitFork, RefreshCcw, Palette, ClipboardList, Feather, CodeXml, Lightbulb, Send } from "lucide-react";
export const marks={blank:NotebookPen,meeting:Users,checklist:SquareCheckBig,bug:Bug,decision:GitFork,retro:RefreshCcw,brief:Palette,"project-brief":ClipboardList,project:ClipboardList,linkedin:Send,article:Feather,"dev-prompt":CodeXml,code:CodeXml,idea:Lightbulb};
export const hues=["#08664f","#6646ac","#b76315","#226cb4","#ad3c6b","#566473"];
export const coverNames=["Zelená","Fialová","Oranžová","Modrá","Růžová","Grafitová"];
export const noteCover=(note,prefs)=>prefs.covers[note?.id]||{color:Math.abs([...String(note?.id||"")].reduce((a,c)=>a+c.charCodeAt(0),0))%6};
export function NoteMark({note,cover, size=20}) {
  const Mark=Object.hasOwn(marks,cover?.icon)?marks[cover.icon]:NotebookPen;
  return <span className="nl-mark" style={{"--note-hue":hues[cover?.color??0]}}>{note?.icon&&!cover?.icon?<span>{note.icon}</span>:isIconImage(cover?.icon)?<IconImage value={cover.icon} size={size}/>:<Mark size={size}/>}</span>;
}
const palette = [
  ["#033d31", "#0e8058", "#17d481", "#bcffac"],
  ["#35236a", "#7048c7", "#bd89ff", "#ffdbfe"],
  ["#81321b", "#f0721c", "#ffb022", "#fff584"],
  ["#113864", "#1763ab", "#41c2ec", "#b2fff7"],
  ["#661c46", "#be3d75", "#ff8794", "#ffdeae"],
  ["#222c34", "#435667", "#8bb3bf", "#efffff"],
];
export function Cover({ color }) {
  const id = useId().replace(/\W/g, "");
  const [a, b, c, d] = palette[color] || palette[0];
  const url = (name) => "url(#" + id + name + ")";
  return (
    <svg
      className="nl-art"
      viewBox="0 0 360 184"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={id + "bg"} x2="95%" y2="25%">
          <stop stopColor={a} />
          <stop offset="1" stopColor={b} />
        </linearGradient>
        <linearGradient id={id + "r"} x2="92%" y2="33%">
          <stop stopColor={a} />
          <stop offset=".46" stopColor={b} />
          <stop offset=".82" stopColor={c} />
          <stop offset="1" stopColor={d} />
        </linearGradient>
        <linearGradient id={id + "fade"} x1="0" x2="100%" y2="0">
          <stop stopColor={a} stopOpacity=".95" />
          <stop offset=".42" stopColor={a} stopOpacity=".6" />
          <stop offset=".86" stopColor={a} stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="360" height="184" fill={url("bg")} />
      {color % 3 === 0 &&
        Array.from({ length: 26 }, (_, i) => (
          <path
            key={i}
            d="M75 224 Q309 162 261 -120 Q411 191 75 224"
            fill={url("r")}
            stroke={d}
            strokeOpacity=".31"
            strokeWidth=".55"
            transform={"rotate(" + (i * 4.25 - 30) + " 131 212)"}
          />
        ))}
      {color % 3 === 1 && (
        <g transform="translate(304 86) rotate(-32)">
          {Array.from({ length: 36 }, (_, i) => (
            <ellipse
              key={i}
              cx="30"
              cy="-37"
              rx="45"
              ry="101"
              transform={"rotate(" + i * 10 + ")"}
              fill={url("r")}
              stroke={d}
              strokeOpacity=".4"
              strokeWidth=".5"
            />
          ))}
        </g>
      )}
      {color % 3 === 2 &&
        Array.from({ length: 25 }, (_, i) => (
          <rect
            key={i}
            width="186"
            height="186"
            x={165 + i * 3}
            y={-138 + i * 9}
            rx={46 - i}
            transform={"rotate(" + (i * 4 - 20) + " 303 92)"}
            fill={url("r")}
            stroke={d}
            strokeOpacity=".55"
            strokeWidth="1"
          />
        ))}
      <rect width="360" height="184" fill={url("fade")} />
    </svg>
  );
}
