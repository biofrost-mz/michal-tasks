import {lazy,Suspense,useRef,useState} from "react";
import {Bold,Italic,Type,Heading1,Heading2,List,ListOrdered,Quote,Undo2,Strikethrough,Plus,Pencil,Trash2,CheckSquare} from "lucide-react";
import {Button} from "../../components/ui/index.js";
import {Dialog,Field,IconButton} from "../../design/Controls.jsx";
import {NOTE_TEMPLATES} from "../../constants.js";
import {uuid4} from "../../utils.js";
import {cleanTemplateHtml} from "./model.js";
import {Cover,NoteMark} from "./Cover.jsx";
const NoteBlockEditor=lazy(()=>import("../../components/notes/NoteBlockEditor.jsx"));
export function FormattingToolbar({editorRef}) {
  const controls=[ [Type,"Běžný text","formatBlock","p"],[Bold,"Tučně","bold"],[Italic,"Kurzíva","italic"],[Strikethrough,"Přeškrtnout","strikeThrough"],[Heading1,"Hlavní nadpis","formatBlock","h1"],[Heading2,"Nadpis","formatBlock","h2"],[List,"Odrážky","insertUnorderedList"],[ListOrdered,"Číslovaný seznam","insertOrderedList"],[Quote,"Citace","formatBlock","blockquote"],[CheckSquare,"Kontrolní bod","insertHTML",'<div data-type="todo"><input type="checkbox"><span>Úkol</span></div>'],[Undo2,"Zpět","undo"] ];
  return <div className="nl-format" role="toolbar" aria-label="Formátování textu">{controls.map(([_Icon,label,command,value])=><button type="button" title={label} aria-label={label} key={label} onMouseDown={e=>e.preventDefault()} onClick={()=>editorRef.current?.format?.(command,value)}><_Icon size={16}/></button>)}</div>;
}
export default function TemplateDialog({blank=false,prefs,savePrefs,onClose,onSelect,source,convert,canEdit}) {
  const [picked,setPicked]=useState(()=>blank?NOTE_TEMPLATES.find(t=>t.id==="blank"):null);
  const [custom,setCustom]=useState(source?{id:uuid4(),label:source.title||"Vlastní šablona",title:source.title||"",content:cleanTemplateHtml(source.content),html:true}:null);
  const [outline,setOutline]=useState(false);
  const [templateTab,setTemplateTab]=useState("all");
  const editorRef=useRef(null);
  const templates=templateTab==="mine"?prefs.templates:[...NOTE_TEMPLATES,...prefs.templates];
  const pickedColor=Math.max(0,NOTE_TEMPLATES.findIndex(t=>t.id===picked?.id))%6;
  const save=()=>{
    const content=cleanTemplateHtml(editorRef.current?.getContent()||custom.content,outline);
    const template={...custom,label:custom.label.trim(),content,html:true};
    if(!template.label)return;
    if(savePrefs({...prefs,templates:[...prefs.templates.filter(t=>t.id!==template.id),template]})){setCustom(null);setPicked(null);if(source)onClose();}
  };
  const edit=(tpl)=>setCustom({...tpl,id:tpl.html?tpl.id:uuid4(),label:tpl.label,title:tpl.title,content:tpl.html?tpl.content:convert(tpl.content),html:true});
  return <Dialog open title={custom?"Vlastní šablona":picked?.id==="blank"?"Nová poznámka":picked?"Použít šablonu":"Šablony poznámek"} onClose={onClose} footer={custom?<><Button variant="secondary" onClick={()=>source?onClose():setCustom(null)}>Zrušit</Button><Button disabled={!custom.label.trim()} onClick={save}>Uložit šablonu</Button></>:picked?<><Button variant="secondary" onClick={()=>setPicked(null)}>Zpět</Button><Button disabled={!canEdit} onClick={()=>onSelect({...picked,content:cleanTemplateHtml(editorRef.current?.getContent()??(picked.html?picked.content:convert(picked.content))),html:true})}>Vytvořit poznámku</Button></>:<Button variant="secondary" onClick={onClose}>Zavřít</Button>}>
    {custom?<div className="nl-template-edit"><Field label="Název šablony"><input className="detail-input" value={custom.label} onChange={e=>setCustom({...custom,label:e.target.value})}/></Field><Field label="Výchozí název poznámky"><input className="detail-input" value={custom.title} onChange={e=>setCustom({...custom,title:e.target.value})}/></Field>{source&&<label className="nl-checkbox"><input type="checkbox" checked={outline} onChange={e=>setOutline(e.target.checked)}/> Pouze osnova nadpisů</label>}<FormattingToolbar editorRef={editorRef}/><Suspense fallback={<p>Načítám editor…</p>}><NoteBlockEditor ref={editorRef} noteId={custom.id} content={custom.content} onContentChange={content=>setCustom(prev=>({...prev,content}))}/></Suspense></div>:picked?<div className="nl-template-edit"><div className="nl-template-hero"><Cover color={pickedColor}/><NoteMark cover={{icon:picked.id,color:pickedColor}}/><strong>{picked.label}</strong></div><Field label="Název"><input className="detail-input" value={picked.title} onChange={e=>setPicked({...picked,title:e.target.value})}/></Field><FormattingToolbar editorRef={editorRef}/><Suspense fallback={<p>Načítám editor…</p>}><NoteBlockEditor ref={editorRef} noteId={picked.id} content={picked.html?picked.content:convert(picked.content)} onContentChange={content=>setPicked(prev=>({...prev,content,html:true}))}/></Suspense><Button variant="secondary" onClick={()=>edit(picked)}><Pencil size={15}/> Přizpůsobit a uložit jako vlastní</Button></div>:<><div className="nl-template-tabs" role="tablist" aria-label="Šablony poznámek"><button type="button" role="tab" aria-selected={templateTab==="all"} onClick={()=>setTemplateTab("all")}>Všechny</button><button type="button" role="tab" aria-selected={templateTab==="mine"} onClick={()=>setTemplateTab("mine")}>Vlastní · {prefs.templates.length}</button></div><div className="nl-template-grid">{templates.map((tpl,index)=><article key={tpl.id}><button className="nl-template-card" onClick={()=>setPicked(tpl)}><NoteMark cover={{color:index%6,icon:tpl.id}}/><strong>{tpl.label}</strong><small>{tpl.desc||"Vlastní šablona"}</small></button>{tpl.html&&<div className="nl-template-buttons"><IconButton label={`Upravit ${tpl.label}`} icon={Pencil} onClick={()=>edit(tpl)}/><IconButton label={`Smazat ${tpl.label}`} icon={Trash2} onClick={()=>savePrefs({...prefs,templates:prefs.templates.filter(t=>t.id!==tpl.id)})}/></div>}</article>)}<Button variant="secondary" onClick={()=>setCustom({id:uuid4(),label:"",title:"",content:"",html:true})}><Plus size={16}/> Vlastní šablona</Button></div></>}
  </Dialog>;
}
