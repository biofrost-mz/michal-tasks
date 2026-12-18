import { useId } from "react";
import { NotebookPen, Users, SquareCheckBig, Bug, GitFork, RefreshCcw, Palette, ClipboardList, Feather, CodeXml, Lightbulb } from "lucide-react";
export const marks={blank:NotebookPen,meeting:Users,checklist:SquareCheckBig,bug:Bug,decision:GitFork,retro:RefreshCcw,brief:Palette,project:ClipboardList,article:Feather,code:CodeXml,idea:Lightbulb};
export const hues=["#08664f","#6646ac","#b76315","#226cb4","#ad3c6b","#566473"];
export const noteCover=(note,prefs)=>prefs.covers[note?.id]||{color:Math.abs([...String(note?.id||"")].reduce((a,c)=>a+c.charCodeAt(0),0))%6};
export function NoteMark({note,cover, size=20}) {
  const Mark=marks[cover?.icon]||NotebookPen;
  return <span className="nl-mark" style={{"--note-hue":hues[cover?.color??0]}}>{note?.icon&&!cover?.icon?<span>{note.icon}</span>:<Mark size={size}/>}</span>;
}
export function Cover({color=0}) {
  const id=useId().replace(/\W/g,"");const hue=hues[color]||hues[0];
  return <svg className="nl-art" viewBox="0 0 360 150" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id={id} x1="0" x2="1" y1=".2" y2=".9"><stop stopColor="#071e20"/><stop offset=".56" stopColor={hue}/><stop offset="1" stopColor="#c8e8d2"/></linearGradient></defs><rect width="360" height="150" fill={`url(#${id})`}/><g fill="none" stroke="white" opacity=".20" strokeWidth="1">{Array.from({length:35},(_,i)=><ellipse key={i} cx={295+i*3} cy={95-i*2} rx={68+i*4} ry={45+i*3} transform="rotate(-30 280 75)"/>)}</g><rect width="360" height="150" fill="#071e20" opacity=".13"/></svg>;
}
