import { useState } from "react";
import { Plus, Star, History, Layers, Check, Trash2, Pencil, Settings2, ArrowRight } from "lucide-react";
import { Dialog, Field, Select, IconButton, SegmentedControl } from "../../design/Controls.jsx";
import { Button } from "../../components/ui/index.js";
import { fold, shortcut } from "./model.js";
import { uuid4 } from "../../utils.js";
import "./quick.css";

export default function QuickPanel({ value, onChange, onClose, input, setInput, onSubmit, archived, active, prefs, savePrefs, canEdit, saving, error }) {
  const [tab, setTab] = useState(value || "new");
  const [packDraft, setPackDraft] = useState(null);
  const [selectedPack, setSelectedPack] = useState(null);
  const [selected, setSelected] = useState([]);
  const [busy, setBusy] = useState(false);
  const activeNames = new Set(active.map(item => fold(item.text)));
  const history = [...new Map(archived.map(item => [fold(item.text), shortcut(item)])).values()];
  const add = async (items) => {
    if (busy || !canEdit) return;
    setBusy(true);
    try { if (await onSubmit(items)) onClose(); } finally { setBusy(false); }
  };
  const favorite = (item) => {
    const existing = prefs.favorites.some(f => fold(f.text) === fold(item.text));
    savePrefs({ ...prefs, favorites: existing ? prefs.favorites.filter(f => fold(f.text) !== fold(item.text)) : [...prefs.favorites, shortcut(item)] });
  };
  const savePack = () => {
    const items = packDraft.text.split(/\r?\n/).map(text => text.trim()).filter(Boolean).map(text => ({text}));
    if (!packDraft.name.trim() || !items.length) return;
    const pack = { id: packDraft.id || uuid4(), name: packDraft.name.trim(), items };
    if (savePrefs({ ...prefs, packs: [...prefs.packs.filter(p => p.id !== pack.id), pack] })) setPackDraft(null);
  };
  const rows = (items) => items.map(item => <div className="qq-shortcut" key={fold(item.text)}><span><strong>{item.text}</strong>{item.description && <small>{item.description}</small>}</span><IconButton label={prefs.favorites.some(f => fold(f.text) === fold(item.text)) ? "Odebrat z oblíbených" : "Přidat do oblíbených"} icon={Star} aria-pressed={prefs.favorites.some(f => fold(f.text) === fold(item.text))} onClick={() => favorite(item)} /><IconButton label={`Přidat ${item.text}`} icon={Plus} disabled={busy || !canEdit || activeNames.has(fold(item.text))} onClick={() => add([item])} /></div>);
  const options = [{value:"new",label:"Zápis"},{value:"favorites",label:"Oblíbené"},{value:"history",label:"Historie"},{value:"packs",label:"Sady"}];
  return <Dialog open title="Rychlé přidání" onClose={onClose} footer={<Button variant="secondary" onClick={onClose}>Zavřít</Button>}>
    <div className="qq-panel">
      <SegmentedControl label="Rychlé přidání" value={tab} options={options} onChange={setTab}/>
      {tab === "new" && <><Field label="Co potřebuješ udělat?"><textarea className="detail-input" rows={5} disabled={saving} value={input} onChange={e=>setInput(e.target.value)} placeholder="Každá položka na nový řádek" /></Field><Button disabled={!canEdit || !input.trim() || busy || saving} loading={saving} onClick={async()=>{if(await onChange())onClose();}}>Přidat položky <ArrowRight size={16}/></Button></>}
      {tab === "favorites" && (prefs.favorites.length ? rows(prefs.favorites) : <div className="qq-panel-empty"><Star/><strong>Oblíbené zkratky</strong><small>Přidej často používanou položku z historie nebo nabídky u položky.</small></div>)}
      {tab === "history" && (history.length ? rows(history) : <div className="qq-panel-empty"><History/><strong>Historie je prázdná</strong></div>)}
      {tab === "packs" && <>{packDraft ? <><Field label="Název sady"><input className="detail-input" value={packDraft.name} onChange={e=>setPackDraft({...packDraft,name:e.target.value})}/></Field><Field label="Položky sady"><textarea className="detail-input" rows={6} value={packDraft.text} onChange={e=>setPackDraft({...packDraft,text:e.target.value})}/></Field><div className="qq-actions"><Button variant="secondary" onClick={()=>setPackDraft(null)}>Zrušit</Button><Button disabled={!packDraft.name.trim()||!packDraft.text.trim()} onClick={savePack}>Uložit sadu</Button></div></> : selectedPack ? <><strong>{selectedPack.name}</strong>{selectedPack.items.map((item,index)=><label className="qq-shortcut" key={index}><input type="checkbox" checked={selected.includes(index)} disabled={activeNames.has(fold(item.text))} onChange={e=>setSelected(e.target.checked?[...selected,index]:selected.filter(i=>i!==index))}/><span>{item.text}</span>{activeNames.has(fold(item.text))&&<small>Už v seznamu</small>}</label>)}<div className="qq-actions"><Button variant="secondary" onClick={()=>setSelectedPack(null)}>Zpět</Button><Button disabled={!selected.length||busy||!canEdit} onClick={()=>add(selected.map(i=>selectedPack.items[i]))}>Přidat vybrané · {selected.length}</Button></div></> : <>{prefs.packs.map(pack=><div className="qq-shortcut" key={pack.id}><Layers size={19}/><span><strong>{pack.name}</strong><small>{pack.items.length} položek</small></span><IconButton label="Upravit sadu" icon={Pencil} onClick={()=>setPackDraft({id:pack.id,name:pack.name,text:pack.items.map(i=>i.text).join("\n")})}/><IconButton label="Smazat sadu" icon={Trash2} onClick={()=>savePrefs({...prefs,packs:prefs.packs.filter(p=>p.id!==pack.id)})}/><IconButton label="Použít sadu" icon={Check} onClick={()=>{setSelectedPack(pack);setSelected(pack.items.map((_,i)=>i).filter(i=>!activeNames.has(fold(pack.items[i].text))));}}/></div>)}<Button variant="secondary" onClick={()=>setPackDraft({name:"",text:""})}><Plus size={16}/> Nová sada</Button></>}</>}
      {error && <p className="qq-danger" role="alert">{error}</p>}
      <div className="qq-settings"><Settings2 size={16}/><Field label="Tah prstem doprava"><Select value={prefs.rightSwipe} onChange={rightSwipe=>savePrefs({...prefs,rightSwipe})} options={[{value:"off",label:"Vypnuto"},{value:"menu",label:"Zobrazit nabídku"},{value:"tomorrow",label:"Posunout na zítra"}]}/></Field></div>
    </div>
  </Dialog>;
}
