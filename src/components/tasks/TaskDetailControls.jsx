import {useState} from "react";
import {Flag, Mail, Pencil, Hourglass, Plus, Sparkles, X, Clock, Minus, ChevronRight} from "lucide-react";
import {STATUSES, PRIORITIES} from "../../constants.js";
import {Dialog,Field,Select,IconButton} from "../../design/Controls.jsx";
import {Button} from "../ui/index.js";
import {readWaitingContext,waitingPatch,formatEstimate} from "../../utils/taskDetailFields.js";
import "./detail.css";

export function StatusGlyph({status,size=20}) {
  const key=STATUSES[status]?status:"todo";
  return <svg viewBox="0 0 24 24" width={size} height={size} className="td-status-glyph" data-status={key} aria-hidden="true"><circle cx="12" cy="12" r="9.2" fill={key==="done"?"currentColor":"none"} stroke="currentColor" strokeWidth="1.7"/>{key==="doing"&&<path d="M12 5.9a6.1 6.1 0 0 1 0 12.2Z" fill="currentColor"/>}{key==="waiting"&&<circle cx="12" cy="12" r="6" fill="currentColor"/>}{key==="done"&&<path d="m7.8 12.2 2.8 2.7 5.8-6" stroke="var(--zt-panel, white)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none"/>}</svg>;
}
export function PriorityGlyph({priority,size=18}) {return <Flag size={size} className="td-priority-glyph" data-priority={priority||"none"} fill={priority?"currentColor":"none"} aria-hidden="true"/>;}
export function StateControls({task,update,disabled}) {
  const values=Object.entries(STATUSES).map(([value,v])=>({value,label:<span className="td-option-label" data-status={value}><StatusGlyph status={value}/>{v.label}</span>}));
  const priorities=[{value:"none",label:<span className="td-option-label" data-priority="none"><PriorityGlyph/> Bez priority</span>},...Object.entries(PRIORITIES).map(([value,v])=>({value,label:<span className="td-option-label" data-priority={value}><PriorityGlyph priority={value}/>{v.label}</span>}))];
  return <div className="td-state-controls"><div className="td-choice" data-status={task.status}><small>Stav</small><Select aria-label="Stav úkolu" disabled={disabled} value={task.status} onChange={status=>update({status})} options={values}/></div><div className="td-choice" data-priority={task.priority||"none"}><small>Priorita</small><Select aria-label="Priorita úkolu" disabled={disabled} value={task.priority||"none"} onChange={priority=>update({priority:priority==="none"?null:priority})} options={priorities}/></div></div>;
}
export function WaitingBox({task,onEdit,canEdit,onFollowup,onAnalyzeEmail}) {
  const waiting=readWaitingContext(task);
  if(task.status!=="waiting"&&!task.waitingFor)return null;
  const hasReason = Boolean(waiting.reason);
  return (
    <section className="td-wait">
      <header>
        <span><Hourglass size={17}/> Čekám na</span>
        {canEdit && hasReason && (
          <button type="button" className="td-text-button" onClick={onEdit} aria-label="Upravit čekání">
            <Pencil size={14}/> Upravit
          </button>
        )}
      </header>
      <div>
        {waiting.people.length>0 && <strong>{waiting.people.join(", ")}</strong>}
        {hasReason ? (
          <p>{waiting.reason}</p>
        ) : canEdit ? (
          <button type="button" className="td-wait-empty-btn" onClick={onEdit}>
            <Plus size={15} aria-hidden="true"/> Doplnit důvod čekání
          </button>
        ) : (
          <p>{!waiting.people.length ? "Zatím bez upřesnění" : "Bez uvedeného důvodu"}</p>
        )}
        {(onFollowup || onAnalyzeEmail) && (
          <div className="td-wait-actions">
            {onFollowup && (
              <button type="button" className="td-wait-action-pill" onClick={onFollowup}>
                <Sparkles size={13} aria-hidden="true"/> Připravit follow-up
              </button>
            )}
            {onAnalyzeEmail && (
              <button type="button" className="td-wait-action-pill" onClick={onAnalyzeEmail}>
                <Mail size={13} aria-hidden="true"/> Analyzovat e-mail
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
export function WaitingDialog({task,people,onClose,onSave}) {
  const initial=readWaitingContext(task),[names,setNames]=useState(initial.people),[reason,setReason]=useState(initial.reason),[person,setPerson]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const suggestions=[...new Set(people)].filter(name=>name&&name.toLowerCase().includes(person.trim().toLowerCase())&&!names.some(n=>n.toLowerCase()===name.toLowerCase())).slice(0,6);
  function add(name){const value=name.trim();if(value&&!names.some(n=>n.toLowerCase()===value.toLowerCase()))setNames([...names,value]);setPerson("");}
  async function save(end=false){if(busy)return;setBusy(true);setError("");try{const patch=end?{...waitingPatch([],""),...(task.status==="waiting"?{status:"doing"}:{})}:{...waitingPatch([...names,...(person.trim()?[person.trim()]:[])],reason),status:"waiting"};if(await onSave(patch))onClose();else setError("Změnu čekání se nepodařilo uložit.");}finally{setBusy(false);}}
  return <Dialog open title="Čekání" onClose={onClose} footer={<><Button variant="secondary" disabled={busy} onClick={()=>save(true)}>Ukončit čekání</Button><Button loading={busy} onClick={()=>save()}>Uložit</Button></>}><div className="td-dialog-stack"><Field label="Na koho čekám"><input className="detail-input" value={person} onChange={e=>setPerson(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();add(person);}}} placeholder="Jméno nebo nový kontakt"/></Field><div className="td-people-chips">{names.map(name=><button type="button" key={name} onClick={()=>setNames(names.filter(n=>n!==name))}>{name}<X size={14}/></button>)}</div>{suggestions.length>0&&<div className="td-suggestions">{suggestions.map(name=><button type="button" key={name} onClick={()=>add(name)}>{name}<Plus size={14}/></button>)}</div>}{person.trim()&&<Button variant="secondary" onClick={()=>add(person)}><Plus size={15}/> Přidat {person}</Button>}<Field label="Na co čekám"><textarea className="detail-input" rows={3} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Důvod čekání"/></Field>{error&&<p role="alert" className="td-error">{error}</p>}</div></Dialog>;
}
export function EstimateDialog({task,onClose,onSave}) {
  const [minutes,setMinutes]=useState(task.estimateMinutes||30),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const valid=Number.isInteger(Number(minutes))&&Number(minutes)>0&&Number(minutes)<=2147483647;
  async function save(value){if(busy)return;setBusy(true);setError("");try{if(await onSave({estimateMinutes:value}))onClose();else setError("Odhad se nepodařilo uložit.");}finally{setBusy(false);}}
  return <Dialog open title="Odhad práce" onClose={onClose} footer={<><Button variant="secondary" disabled={busy} onClick={()=>save(null)}>Odebrat odhad</Button><Button disabled={!valid} loading={busy} onClick={()=>save(Number(minutes))}>Uložit</Button></>}><div className="td-dialog-stack"><div className="td-estimate-dial"><IconButton label="Ubrat 15 minut" icon={Minus} onClick={()=>setMinutes(Math.max(1,Number(minutes||0)-15))}/><div><Clock size={23}/><strong>{formatEstimate(Number(minutes))}</strong></div><IconButton label="Přidat 15 minut" icon={Plus} onClick={()=>setMinutes(Number(minutes||0)+15)}/></div><div className="td-presets">{[15,30,45,60,90,120].map(value=><button type="button" aria-pressed={Number(minutes)===value} key={value} onClick={()=>setMinutes(value)}><span className="td-time-ring" style={{"--time":`${Math.min(value/120,1)*100}%`}}/>{formatEstimate(value)}</button>)}</div><Field label="Vlastní odhad v minutách"><input className="detail-input" type="number" min="1" step="1" value={minutes} onChange={e=>setMinutes(e.target.value)}/></Field>{error&&<p role="alert" className="td-error">{error}</p>}</div></Dialog>;
}

/* Sbalitelný řádek detailu (návrh 03.1): ikona, název, počet a shrnutí; obsah se ukáže po klepnutí. */
export function DetailFold({icon:FoldIcon,title,count,summary,className="",defaultOpen=false,children}) {
  const [open,setOpen]=useState(defaultOpen);
  return <div className={`td-fold ${className}`} data-open={open||undefined}>
    <button type="button" className="td-fold-head" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>
      {FoldIcon&&<FoldIcon size={19} aria-hidden="true"/>}
      <span className="td-fold-text"><strong>{title}{count?<em>{count}</em>:null}</strong>{summary&&<small>{summary}</small>}</span>
      <ChevronRight size={17} className="td-fold-chev" aria-hidden="true"/>
    </button>
    {open&&<div className="td-fold-body">{children}</div>}
  </div>;
}
export function DetailGroup({title,className="",children}) {
  return <section className={`td-group ${className}`}>{title&&<h3 className="td-group-title">{title}</h3>}<div className="td-group-card">{children}</div></section>;
}
