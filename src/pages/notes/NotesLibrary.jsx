import {useState} from "react";
import {Archive, CalendarClock, Grid2X2, List, MoreHorizontal, Pin, Plus, Search, Settings2, NotebookPen, LayoutTemplate, Folder, Link2, History, CheckSquare} from "lucide-react";
import {Button} from "../../components/ui/index.js";
import {Dialog, IconButton, Select} from "../../design/Controls.jsx";
import {NOTE_STATUSES} from "../../constants.js";
import {getNoteProjectIds} from "../../services/noteRelationsService.js";
import {relTime} from "../../utils.js";
import {Cover, NoteMark, noteCover} from "./Cover.jsx";
import {foldNote, plainNote, noteDay} from "./model.js";
import "./notes.css";

export default function NotesLibrary({notes,projects,onOpen,onCreate,onBlank,canEdit,prefs,savePrefs,onAction,notesLoadError,onRetry,orphanDrafts,onRestore,onDismiss,getChecklist,onChecklist}) {
  const [query,setQuery]=useState("");
  const [filter,setFilter]=useState("active");
  const [project,setProject]=useState("all");
  const [status,setStatus]=useState("all");
  const [tag,setTag]=useState("all");
  const [sort,setSort]=useState("updated");
  const [period,setPeriod]=useState("all");
  const [filters,setFilters]=useState(false);
  const [menu,setMenu]=useState(null);
  const [overview,setOverview]=useState(false);
  const filterCount=[project,status,tag,period].filter(value=>value!=="all").length;
  const allTags=[...new Set(notes.flatMap(n=>n.tags||[]))];
  const active=notes.filter(n=>!n.archived);
  const startToday=new Date();startToday.setHours(0,0,0,0);
  const startWeek=new Date(startToday);startWeek.setDate(startWeek.getDate()-6);
  const pending=active.flatMap(note=>(getChecklist?.(note)||[]).filter(item=>!item.checked).map(item=>({note,item})));
  const reviewCount=active.filter(n=>prefs.review[n.id]&&prefs.review[n.id]<=noteDay()).length;
  const rows=notes.filter(n=>(filter==="archive"?n.archived:!n.archived)&&
    (filter!=="review"||prefs.review[n.id])&&
    (project==="all"|| (project==="none"?!getNoteProjectIds(n).length:getNoteProjectIds(n).includes(project)))&&
    (status==="all"||n.status===status)&&(tag==="all"||(n.tags||[]).includes(tag))&&(period==="all"||n.updatedAt>=(period==="today"?startToday.getTime():startWeek.getTime()))&&
    foldNote([n.title,plainNote(n.content),...(n.tags||[]),...projects.filter(p=>getNoteProjectIds(n).includes(p.id)).map(p=>p.name)].join(" ")).includes(foldNote(query.trim()))
  ).sort((a,b)=>filter==="review"?prefs.review[a.id].localeCompare(prefs.review[b.id]):sort==="title"?(a.title||"").localeCompare(b.title||"","cs"):sort==="created"?b.createdAt-a.createdAt:b.updatedAt-a.updatedAt);
  const pinned=filter==="active"?rows.filter(n=>n.pinned):[];
  const remaining=filter==="active"?rows.filter(n=>!n.pinned):rows;
  const projectName=n=>projects.find(p=>p.id===n.primaryProjectId)?.name;
  const card=(n,featured=false)=>{
    const cover=noteCover(n,prefs);
    const info=NOTE_STATUSES[n.status]||NOTE_STATUSES.draft;
    return <article className={`nl-card ${featured?"nl-featured":""}`} key={n.id}>
      {featured&&<Cover color={cover.color}/>}
      <button type="button" role="button" className="nl-open" onClick={()=>onOpen(n.id)}>
        <div className="nl-card-title"><NoteMark note={n} cover={cover}/><strong title={n.title}>{n.title||"Bez názvu"}</strong></div>
        {!featured&&<p>{plainNote(n.content)||"Prázdná poznámka"}</p>}
        <div className="nl-card-meta"><span className="nl-status"><i style={{background:info.color}}/>{info.label}</span>{projectName(n)&&<span><Folder size={13}/>{projectName(n)}</span>}<small>{prefs.review[n.id]?`Revize ${prefs.review[n.id]}`:n.updatedAt?relTime(n.updatedAt):""}</small></div>
        {!featured&&n.tags?.length>0&&<div className="nl-tags">{n.tags.slice(0,3).map(t=><span key={t} title={t}>{t}</span>)}{n.tags.length>3&&<span>+{n.tags.length-3}</span>}</div>}
      </button>
      {canEdit&&<IconButton className="nl-menu-icon" label={`Možnosti · ${n.title||"Bez názvu"}`} icon={MoreHorizontal} onClick={()=>setMenu(n.id)}/>}
    </article>;
  };
  const menuNote=notes.find(n=>n.id===menu);
  const showMenuAction=(action)=>{setMenu(null);onAction(action,menuNote);};
  return <main className="nl-library">
    <header className="nl-heading"><h1>Poznámky <small>{active.length}</small></h1><div><IconButton label="Přehled poznámek" icon={CheckSquare} onClick={()=>setOverview(true)}/><IconButton label="Archiv" icon={Archive} aria-pressed={filter==="archive"} onClick={()=>setFilter(filter==="archive"?"active":"archive")}/>{canEdit&&<Button className="nl-templates" variant="secondary" onClick={onCreate} aria-label="Šablony" title="Šablony"><LayoutTemplate size={16}/><span>Šablony</span></Button>}{canEdit&&<Button className="nl-new" onClick={onBlank} aria-label="Nová poznámka" title="Nová poznámka"><Plus size={16}/><span>Nová<span> poznámka</span></span></Button>}</div></header>
    {notesLoadError&&<div className="nl-notice nl-error" role="alert"><strong>{notes.length?"Poznámky se nepodařilo obnovit — zobrazuji naposledy načtený seznam.":"Poznámky se nepodařilo načíst"}</strong><Button variant="secondary" onClick={onRetry}>Zkusit načíst znovu</Button></div>}
    {orphanDrafts.length>0&&<div className="nl-notice"><strong>Nalezen neuložený koncept ({orphanDrafts.length})</strong>{orphanDrafts.map(d=><div key={d.id}><span>{d.title||"Nepojmenovaný koncept"}</span><Button disabled={!canEdit} onClick={()=>onRestore(d)}>Obnovit koncept</Button><Button variant="secondary" onClick={()=>onDismiss(d)}>Zahodit</Button></div>)}</div>}
    <div className="nl-toolbar"><label className="nl-search"><Search size={17}/><input aria-label="Hledat v poznámkách" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Hledat…"/></label><Button variant="secondary" aria-expanded={filters} aria-pressed={filters||filterCount>0} aria-label="Filtry" onClick={()=>setFilters(!filters)}><Settings2 size={16}/> Filtry{filterCount>0&&" · "+filterCount}</Button><div className="nl-view"><IconButton label="Galerie" icon={Grid2X2} aria-pressed={prefs.layout==="grid"} onClick={()=>savePrefs({...prefs,layout:"grid"})}/><IconButton label="Seznam" icon={List} aria-pressed={prefs.layout==="list"} onClick={()=>savePrefs({...prefs,layout:"list"})}/></div></div>
    {filters&&<div className="nl-filters"><Select aria-label="Projekt" value={project} onChange={setProject} options={[{value:"all",label:"Všechny projekty"},{value:"none",label:"Bez projektu"},...projects.map(p=>({value:p.id,label:p.name}))]}/><Select aria-label="Stav" value={status} onChange={setStatus} options={[{value:"all",label:"Všechny stavy"},...Object.entries(NOTE_STATUSES).map(([value,s])=>({value,label:s.label}))]}/><Select aria-label="Štítek" value={tag} onChange={setTag} options={[{value:"all",label:"Všechny štítky"},...allTags.map(t=>({value:t,label:t}))]}/><Select aria-label="Datum úpravy" value={period} onChange={setPeriod} options={[{value:"all",label:"Kdykoli"},{value:"today",label:"Dnes"},{value:"week",label:"Posledních 7 dní"}]}/><Select aria-label="Řadit" value={sort} onChange={setSort} options={[{value:"updated",label:"Naposledy upravené"},{value:"created",label:"Nejnovější"},{value:"title",label:"Podle názvu"}]}/>{filterCount>0&&<Button variant="secondary" onClick={()=>{setProject("all");setTag("all");setStatus("all");setPeriod("all")}}>Zrušit filtry</Button>}</div>}
    {filter!=="active"&&<div className="nl-section-title"><h2>{filter==="archive"?"Archiv":"K revizi"}</h2><Button variant="secondary" onClick={()=>setFilter("active")}>Všechny poznámky</Button></div>}
    {pinned.length>0&&<><h2 className="nl-section-title"><Pin size={16}/> Připnuté <small>{pinned.length}</small></h2><div className="nl-pinned">{pinned.map(n=>card(n,true))}</div></>}
    {filter==="active"&&<div className="nl-section-title"><h2>{pinned.length?"Další poznámky":"Všechny poznámky"}</h2><button className="nl-link" onClick={()=>setFilter("review")}><CalendarClock size={15}/> K revizi {reviewCount||""}</button></div>}
    {remaining.length>0&&<div className={`nl-grid ${prefs.layout==="list"?"nl-list":""}`}>{remaining.map(n=>card(n))}</div>}
    {!rows.length&&!notesLoadError&&<div className="nl-empty"><NotebookPen size={34}/><strong>{query?"Nic nenalezeno":"Žádné poznámky"}</strong>{canEdit&&filter==="active"&&!query&&<Button onClick={onCreate}>Vytvořit poznámku</Button>}</div>}
    {menuNote&&<Dialog open title="Možnosti poznámky" onClose={()=>setMenu(null)}><div className="nl-dialog-actions"><strong>{menuNote.title||"Bez názvu"}</strong><Button variant="secondary" onClick={()=>showMenuAction("pin")}><Pin size={16}/>{menuNote.pinned?"Odepnout":"Připnout"}</Button><Button variant="secondary" onClick={()=>showMenuAction("archive")}><Archive size={16}/>{menuNote.archived?"Obnovit z archivu":"Archivovat"}</Button><Button variant="secondary" onClick={()=>showMenuAction("duplicate")}>Duplikovat</Button><Button variant="secondary" onClick={()=>showMenuAction("template")}>Uložit jako šablonu</Button><Button variant="danger" onClick={()=>showMenuAction("delete")}>Smazat</Button></div></Dialog>}
    {overview&&<Dialog open title="Přehled poznámek" onClose={()=>setOverview(false)}><div className="nl-dialog-actions"><Button variant="secondary" onClick={()=>{setFilter("review");setOverview(false);}}><CalendarClock size={17}/> K revizi · {reviewCount}</Button><h3><CheckSquare size={16}/> Otevřené kroky · {pending.length}</h3>{pending.map(({note,item})=><div className="nl-check-row" key={`${note.id}:${item.index}`}><input aria-label={`Dokončit ${item.text}`} type="checkbox" disabled={!canEdit||note.hasUnsavedContent} checked={false} onChange={()=>onChecklist?.(note,item)}/><button className="nl-link" onClick={()=>{setOverview(false);onOpen(note.id);}}><span>{item.text}<small>{note.title||"Bez názvu"}</small></span></button></div>)}<h3><History size={16}/> Nedávno otevřené</h3>{prefs.recent.map(id=>notes.find(n=>n.id===id&&!n.archived)).filter(Boolean).map(n=><button className="nl-link" key={n.id} onClick={()=>{setOverview(false);onOpen(n.id);}}><Link2 size={14}/>{n.title||"Bez názvu"}</button>)}</div></Dialog>}
  </main>;
}
