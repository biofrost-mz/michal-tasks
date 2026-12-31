import { StatusGlyph } from "./StatusGlyph.jsx";
import {useState} from "react";
import { Flag, Mail, Pencil, Hourglass, Plus, Sparkles, Clock, Minus } from "lucide-react";
import { Dialog, Field, IconButton } from "../../design/Controls.jsx";
import {Button} from "../ui/index.js";
import { readWaitingContext, formatEstimate } from "../../utils/taskDetailFields.js";
import {checkOn} from "../../communication/review.js";
import "./detail.css";

export { StatusGlyph };
export function PriorityGlyph({priority,size=18}) {return <Flag size={size} className="td-priority-glyph" data-priority={priority||"none"} fill={priority?"currentColor":"none"} aria-hidden="true"/>;}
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
        {checkOn(task)&&<p>Ověřit odpověď · {checkOn(task).split("-").reverse().join(". ")}</p>}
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
export function EstimateDialog({task,onClose,onSave}) {
  const [minutes,setMinutes]=useState(task.estimateMinutes||30),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const valid=Number.isInteger(Number(minutes))&&Number(minutes)>0&&Number(minutes)<=2147483647;
  async function save(value){if(busy)return;setBusy(true);setError("");try{if(await onSave({estimateMinutes:value}))onClose();else setError("Odhad se nepodařilo uložit.");}finally{setBusy(false);}}
  return <Dialog open title="Odhad práce" onClose={onClose} footer={<><Button variant="secondary" disabled={busy} onClick={()=>save(null)}>Odebrat odhad</Button><Button disabled={!valid} loading={busy} onClick={()=>save(Number(minutes))}>Uložit</Button></>}><div className="td-dialog-stack"><div className="td-estimate-dial"><IconButton label="Ubrat 15 minut" icon={Minus} onClick={()=>setMinutes(Math.max(1,Number(minutes||0)-15))}/><div><Clock size={23}/><strong>{formatEstimate(Number(minutes))}</strong></div><IconButton label="Přidat 15 minut" icon={Plus} onClick={()=>setMinutes(Number(minutes||0)+15)}/></div><div className="td-presets">{[15,30,45,60,90,120].map(value=><button type="button" aria-pressed={Number(minutes)===value} key={value} onClick={()=>setMinutes(value)}><span className="td-time-ring" style={{"--time":`${Math.min(value/120,1)*100}%`}}/>{formatEstimate(value)}</button>)}</div><Field label="Vlastní odhad v minutách"><input className="detail-input" type="number" min="1" step="1" value={minutes} onChange={e=>setMinutes(e.target.value)}/></Field>{error&&<p role="alert" className="td-error">{error}</p>}</div></Dialog>;
}

