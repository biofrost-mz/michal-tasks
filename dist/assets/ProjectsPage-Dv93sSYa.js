import{O as Je,V as Ze,X as bt,G as i,y as o,I as re,L as _n,J as Kn,R as H,e as Ve,d as He,W as Gn,E as ct,c as Un,D as cn,M as dn,Y as qn}from"./index-DQFh0OH4.js";import{r as Xe,S as un,Q as Jn}from"./Skeleton-i5WcsOMS.js";import{E as Zn}from"./EmptyState-CGYjtJn8.js";const Qn=50;async function er(e,t=Qn){const{data:n,error:r}=await Je.from("project_chats").select("role, content, created_at").eq("project_id",e).order("created_at",{ascending:!0}).limit(t);if(r)throw r;return(n||[]).map(s=>({role:s.role,content:s.content,ts:new Date(s.created_at).getTime()}))}async function tr({projectId:e,workspaceId:t,userId:n,role:r,content:s}){const{error:a}=await Je.from("project_chats").insert({project_id:e,workspace_id:t,owner:n,role:r,content:s});if(a)throw a}async function nr(e){const{error:t}=await Je.from("project_chats").delete().eq("project_id",e);if(t)throw t}const pn=e=>`mt3:chat:${e}`,rr=["Co v tomto projektu hoří?","Co jsem tento týden nestihl?","Navrhni priority na zítřek"];function or(e){try{const t=localStorage.getItem(pn(e));return t?JSON.parse(t).messages??[]:[]}catch{return[]}}function at(e,t){const n=t.slice(-50);localStorage.setItem(pn(e),JSON.stringify({messages:n}))}function sr({project:e,tasks:t,notes:n,onClose:r}){const{isMobile:s,activeWorkspaceId:a,userId:c}=Ze(),l=bt(),[d,u]=i.useState(()=>or(e.id)),[p,f]=i.useState(()=>localStorage.getItem(`mt3:chat-model:${e.id}`)||"Gemini 3.5 Flash"),w=(m,k)=>{!a||!c||tr({projectId:e.id,workspaceId:a,userId:c,role:m,content:k}).catch(()=>{})},[h,E]=i.useState(""),[y,j]=i.useState(!1),D=i.useRef(null),N=i.useRef(null);i.useEffect(()=>{D.current?.scrollIntoView({behavior:"smooth"})},[d,y]),i.useEffect(()=>{s||N.current?.focus()},[s]),i.useEffect(()=>{let m=!1;return(async()=>{try{const k=await er(e.id);!m&&k.length&&(u(k),at(e.id,k))}catch{}})(),()=>{m=!0}},[e.id]);const S=async m=>{const k=(m??h).trim();if(!k||y)return;const A={role:"user",content:k,ts:Date.now()},$=[...d,A];u($),at(e.id,$),w("user",k),E(""),j(!0);try{const{data:R,error:V}=await Je.functions.invoke("gemini-project-chat",{body:{currentMessage:k,messages:d.map(({role:C,content:P})=>({role:C,content:P})),projectContext:{project:{name:e.name,description:e.description,status:e.status},tasks:t.map(C=>({title:C.title,status:C.status,priority:C.priority,dueDate:C.dueDate,subtasks:C.subtasks})),notes:n.map(C=>({title:C.title,content:C.content}))}}});if(V||!R?.reply){const C=R?.error||V?.message||"Neznámá chyba";C.includes("non-2xx")||C.includes("Unauthorized")||V?.status===401?l("Chyba přihlášení k AI službám. Odhlaste se a znovu přihlaste.","error"):C.toLowerCase().includes("rate limit")?l("Příliš mnoho zpráv — zkus to za hodinu.","error"):l(`Chat selhal: ${C}`,"error");return}R?.meta?.model&&(f(R.meta.model),localStorage.setItem(`mt3:chat-model:${e.id}`,R.meta.model));const _={role:"assistant",content:R.reply,ts:Date.now()},v=[...$,_];u(v),at(e.id,v),w("assistant",R.reply)}catch(R){(R?.message||String(R)).includes("non-2xx")?l("Chyba přihlášení k AI službám. Odhlaste se a znovu přihlaste.","error"):l("Chyba chatu — zkus to znovu","error")}finally{j(!1),s||N.current?.focus()}},I=m=>{m.key==="Enter"&&!m.shiftKey&&(m.preventDefault(),S())},T=()=>{u([]),at(e.id,[]),nr(e.id).catch(()=>{})},O=s?{position:"fixed",inset:0,zIndex:300,background:"var(--bg)",display:"flex",flexDirection:"column",paddingTop:"env(safe-area-inset-top, 0px)"}:{position:"fixed",top:0,right:0,bottom:0,width:360,zIndex:200,background:"var(--bg-2)",borderLeft:"1px solid var(--border)",display:"flex",flexDirection:"column",boxShadow:"-4px 0 24px rgba(0,0,0,.15)",animation:"slideRight .2s ease"};return o.jsxs(o.Fragment,{children:[!s&&o.jsx("div",{onClick:r,style:{position:"fixed",inset:0,zIndex:199,background:"rgba(0,0,0,.15)"}}),o.jsxs("div",{style:O,children:[o.jsxs("div",{style:{display:"flex",alignItems:"center",gap:8,padding:"14px 16px",borderBottom:"1px solid var(--border)",flexShrink:0},children:[s&&o.jsx("button",{onClick:r,style:{background:"none",border:"none",cursor:"pointer",padding:4,marginRight:2,display:"flex"},children:o.jsx(re,{name:"chevron-left",size:18,color:"var(--text-2)",strokeWidth:2})}),o.jsx("span",{style:{fontSize:14},children:"💬"}),o.jsxs("div",{style:{flex:1,minWidth:0},children:[o.jsxs("div",{style:{fontSize:13,fontWeight:700,color:"var(--text)",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"},children:["Chat — ",e.name]}),o.jsxs("div",{style:{fontSize:11,color:"var(--text-3)"},children:[p," · ",t.length," úkolů"]})]}),d.length>0&&o.jsx("button",{onClick:T,title:"Smazat historii",style:{background:"none",border:"none",cursor:"pointer",padding:4,display:"flex"},children:o.jsx(re,{name:"trash-2",size:14,color:"var(--text-3)",strokeWidth:2})}),!s&&o.jsx("button",{onClick:r,style:{background:"none",border:"none",cursor:"pointer",padding:4,display:"flex"},children:o.jsx(re,{name:"x",size:16,color:"var(--text-2)",strokeWidth:2})})]}),o.jsxs("div",{style:{flex:1,overflowY:"auto",padding:"12px 14px",display:"flex",flexDirection:"column",gap:10},children:[d.length===0&&o.jsxs("div",{className:"fi",style:{alignItems:"center",paddingTop:20},children:[o.jsx("div",{style:{fontSize:28,marginBottom:8,textAlign:"center"},children:"💬"}),o.jsx("div",{style:{fontSize:13,fontWeight:600,color:"var(--text)",marginBottom:4,textAlign:"center"},children:"Chat s projektem"}),o.jsx("div",{style:{fontSize:12,color:"var(--text-3)",marginBottom:20,textAlign:"center"},children:"Ptej se na cokoli ohledně tohoto projektu"}),o.jsx("div",{style:{display:"flex",flexDirection:"column",gap:6,width:"100%"},children:rr.map(m=>o.jsx("button",{onClick:()=>S(m),style:{padding:"8px 12px",borderRadius:8,fontSize:12.5,border:"1px solid var(--border)",background:"var(--input)",color:"var(--text-2)",cursor:"pointer",textAlign:"left",transition:"all .12s"},children:m},m))})]}),d.map((m,k)=>o.jsx("div",{style:{display:"flex",justifyContent:m.role==="user"?"flex-end":"flex-start"},children:o.jsx("div",{style:{maxWidth:s?"90%":"85%",padding:"8px 12px",borderRadius:m.role==="user"?"12px 12px 4px 12px":"12px 12px 12px 4px",background:m.role==="user"?"var(--accent)":"var(--input)",color:m.role==="user"?"#fff":"var(--text)",fontSize:13,lineHeight:1.5,whiteSpace:m.role==="user"?"pre-wrap":"normal",wordBreak:"break-word"},...m.role==="assistant"?{dangerouslySetInnerHTML:{__html:_n(Kn(m.content))}}:{children:m.content}})},`${m.ts}-${m.role}-${k}`)),y&&o.jsx("div",{style:{display:"flex",justifyContent:"flex-start"},children:o.jsx("div",{style:{padding:"8px 14px",borderRadius:"12px 12px 12px 4px",background:"var(--input)",color:"var(--text-3)",fontSize:18,letterSpacing:3},children:o.jsx("span",{style:{animation:"pulse 1.2s ease infinite"},children:"···"})})}),o.jsx("div",{ref:D})]}),o.jsxs("div",{style:{padding:"10px 12px calc(10px + var(--safe-area-inset-bottom, 0px))",borderTop:"1px solid var(--border)",display:"flex",gap:8,flexShrink:0,alignItems:"flex-end"},children:[o.jsx("textarea",{ref:N,value:h,onChange:m=>E(m.target.value),onKeyDown:I,placeholder:s?"Zpráva…":"Napiš zprávu… (Enter = odeslat)",rows:1,disabled:y,style:{flex:1,padding:"8px 12px",borderRadius:8,border:"1px solid var(--border)",background:"var(--input)",color:"var(--text)",fontSize:13,outline:"none",resize:"none",maxHeight:100,overflowY:"auto",lineHeight:1.5,opacity:y?.6:1}}),o.jsx("button",{onClick:()=>S(),disabled:!h.trim()||y,style:{width:s?42:36,height:s?42:36,borderRadius:10,border:"none",background:h.trim()&&!y?"var(--accent)":"var(--border)",color:"#fff",cursor:h.trim()&&!y?"pointer":"default",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,transition:"background .15s"},children:y?o.jsx("span",{style:{animation:"spin .7s linear infinite",fontSize:14},children:"◌"}):o.jsx(re,{name:"send",size:14,color:"#fff",strokeWidth:2.5})})]})]})]})}function ar(){for(var e=arguments.length,t=new Array(e),n=0;n<e;n++)t[n]=arguments[n];return i.useMemo(()=>r=>{t.forEach(s=>s(r))},t)}const xt=typeof window<"u"&&typeof window.document<"u"&&typeof window.document.createElement<"u";function Oe(e){const t=Object.prototype.toString.call(e);return t==="[object Window]"||t==="[object global]"}function Ot(e){return"nodeType"in e}function ie(e){var t,n;return e?Oe(e)?e:Ot(e)&&(t=(n=e.ownerDocument)==null?void 0:n.defaultView)!=null?t:window:window}function Pt(e){const{Document:t}=ie(e);return e instanceof t}function Qe(e){return Oe(e)?!1:e instanceof ie(e).HTMLElement}function fn(e){return e instanceof ie(e).SVGElement}function Pe(e){return e?Oe(e)?e.document:Ot(e)?Pt(e)?e:Qe(e)||fn(e)?e.ownerDocument:document:document:document}const be=xt?i.useLayoutEffect:i.useEffect;function yt(e){const t=i.useRef(e);return be(()=>{t.current=e}),i.useCallback(function(){for(var n=arguments.length,r=new Array(n),s=0;s<n;s++)r[s]=arguments[s];return t.current==null?void 0:t.current(...r)},[])}function ir(){const e=i.useRef(null),t=i.useCallback((r,s)=>{e.current=setInterval(r,s)},[]),n=i.useCallback(()=>{e.current!==null&&(clearInterval(e.current),e.current=null)},[]);return[t,n]}function Ue(e,t){t===void 0&&(t=[e]);const n=i.useRef(e);return be(()=>{n.current!==e&&(n.current=e)},t),n}function et(e,t){const n=i.useRef();return i.useMemo(()=>{const r=e(n.current);return n.current=r,r},[...t])}function pt(e){const t=yt(e),n=i.useRef(null),r=i.useCallback(s=>{s!==n.current&&t?.(s,n.current),n.current=s},[]);return[n,r]}function ft(e){const t=i.useRef();return i.useEffect(()=>{t.current=e},[e]),t.current}let Nt={};function tt(e,t){return i.useMemo(()=>{if(t)return t;const n=Nt[e]==null?0:Nt[e]+1;return Nt[e]=n,e+"-"+n},[e,t])}function hn(e){return function(t){for(var n=arguments.length,r=new Array(n>1?n-1:0),s=1;s<n;s++)r[s-1]=arguments[s];return r.reduce((a,c)=>{const l=Object.entries(c);for(const[d,u]of l){const p=a[d];p!=null&&(a[d]=p+e*u)}return a},{...t})}}const Me=hn(1),ht=hn(-1);function lr(e){return"clientX"in e&&"clientY"in e}function wt(e){if(!e)return!1;const{KeyboardEvent:t}=ie(e.target);return t&&e instanceof t}function cr(e){if(!e)return!1;const{TouchEvent:t}=ie(e.target);return t&&e instanceof t}function gt(e){if(cr(e)){if(e.touches&&e.touches.length){const{clientX:t,clientY:n}=e.touches[0];return{x:t,y:n}}else if(e.changedTouches&&e.changedTouches.length){const{clientX:t,clientY:n}=e.changedTouches[0];return{x:t,y:n}}}return lr(e)?{x:e.clientX,y:e.clientY}:null}const Te=Object.freeze({Translate:{toString(e){if(!e)return;const{x:t,y:n}=e;return"translate3d("+(t?Math.round(t):0)+"px, "+(n?Math.round(n):0)+"px, 0)"}},Scale:{toString(e){if(!e)return;const{scaleX:t,scaleY:n}=e;return"scaleX("+t+") scaleY("+n+")"}},Transform:{toString(e){if(e)return[Te.Translate.toString(e),Te.Scale.toString(e)].join(" ")}},Transition:{toString(e){let{property:t,duration:n,easing:r}=e;return t+" "+n+"ms "+r}}}),Gt="a,frame,iframe,input:not([type=hidden]):not(:disabled),select:not(:disabled),textarea:not(:disabled),button:not(:disabled),*[tabindex]";function dr(e){return e.matches(Gt)?e:e.querySelector(Gt)}const ur={display:"none"};function pr(e){let{id:t,value:n}=e;return H.createElement("div",{id:t,style:ur},n)}function fr(e){let{id:t,announcement:n,ariaLiveType:r="assertive"}=e;const s={position:"fixed",top:0,left:0,width:1,height:1,margin:-1,border:0,padding:0,overflow:"hidden",clip:"rect(0 0 0 0)",clipPath:"inset(100%)",whiteSpace:"nowrap"};return H.createElement("div",{id:t,style:s,role:"status","aria-live":r,"aria-atomic":!0},n)}function hr(){const[e,t]=i.useState("");return{announce:i.useCallback(r=>{r!=null&&t(r)},[]),announcement:e}}const gn=i.createContext(null);function gr(e){const t=i.useContext(gn);i.useEffect(()=>{if(!t)throw new Error("useDndMonitor must be used within a children of <DndContext>");return t(e)},[e,t])}function vr(){const[e]=i.useState(()=>new Set),t=i.useCallback(r=>(e.add(r),()=>e.delete(r)),[e]);return[i.useCallback(r=>{let{type:s,event:a}=r;e.forEach(c=>{var l;return(l=c[s])==null?void 0:l.call(c,a)})},[e]),t]}const mr={draggable:`
    To pick up a draggable item, press the space bar.
    While dragging, use the arrow keys to move the item.
    Press space again to drop the item in its new position, or press escape to cancel.
  `},br={onDragStart(e){let{active:t}=e;return"Picked up draggable item "+t.id+"."},onDragOver(e){let{active:t,over:n}=e;return n?"Draggable item "+t.id+" was moved over droppable area "+n.id+".":"Draggable item "+t.id+" is no longer over a droppable area."},onDragEnd(e){let{active:t,over:n}=e;return n?"Draggable item "+t.id+" was dropped over droppable area "+n.id:"Draggable item "+t.id+" was dropped."},onDragCancel(e){let{active:t}=e;return"Dragging was cancelled. Draggable item "+t.id+" was dropped."}};function xr(e){let{announcements:t=br,container:n,hiddenTextDescribedById:r,screenReaderInstructions:s=mr}=e;const{announce:a,announcement:c}=hr(),l=tt("DndLiveRegion"),[d,u]=i.useState(!1);if(i.useEffect(()=>{u(!0)},[]),gr(i.useMemo(()=>({onDragStart(f){let{active:w}=f;a(t.onDragStart({active:w}))},onDragMove(f){let{active:w,over:h}=f;t.onDragMove&&a(t.onDragMove({active:w,over:h}))},onDragOver(f){let{active:w,over:h}=f;a(t.onDragOver({active:w,over:h}))},onDragEnd(f){let{active:w,over:h}=f;a(t.onDragEnd({active:w,over:h}))},onDragCancel(f){let{active:w,over:h}=f;a(t.onDragCancel({active:w,over:h}))}}),[a,t])),!d)return null;const p=H.createElement(H.Fragment,null,H.createElement(pr,{id:r,value:s.draggable}),H.createElement(fr,{id:l,announcement:c}));return n?Xe.createPortal(p,n):p}var J;(function(e){e.DragStart="dragStart",e.DragMove="dragMove",e.DragEnd="dragEnd",e.DragCancel="dragCancel",e.DragOver="dragOver",e.RegisterDroppable="registerDroppable",e.SetDroppableDisabled="setDroppableDisabled",e.UnregisterDroppable="unregisterDroppable"})(J||(J={}));function vt(){}function Ut(e,t){return i.useMemo(()=>({sensor:e,options:t??{}}),[e,t])}function yr(){for(var e=arguments.length,t=new Array(e),n=0;n<e;n++)t[n]=arguments[n];return i.useMemo(()=>[...t].filter(r=>r!=null),[...t])}const xe=Object.freeze({x:0,y:0});function wr(e,t){return Math.sqrt(Math.pow(e.x-t.x,2)+Math.pow(e.y-t.y,2))}function jr(e,t){const n=gt(e);if(!n)return"0 0";const r={x:(n.x-t.left)/t.width*100,y:(n.y-t.top)/t.height*100};return r.x+"% "+r.y+"%"}function kr(e,t){let{data:{value:n}}=e,{data:{value:r}}=t;return n-r}function Cr(e,t){let{data:{value:n}}=e,{data:{value:r}}=t;return r-n}function Sr(e,t){if(!e||e.length===0)return null;const[n]=e;return n[t]}function qt(e,t,n){return t===void 0&&(t=e.left),n===void 0&&(n=e.top),{x:t+e.width*.5,y:n+e.height*.5}}const Nr=e=>{let{collisionRect:t,droppableRects:n,droppableContainers:r}=e;const s=qt(t,t.left,t.top),a=[];for(const c of r){const{id:l}=c,d=n.get(l);if(d){const u=wr(qt(d),s);a.push({id:l,data:{droppableContainer:c,value:u}})}}return a.sort(kr)};function Dr(e,t){const n=Math.max(t.top,e.top),r=Math.max(t.left,e.left),s=Math.min(t.left+t.width,e.left+e.width),a=Math.min(t.top+t.height,e.top+e.height),c=s-r,l=a-n;if(r<s&&n<a){const d=t.width*t.height,u=e.width*e.height,p=c*l,f=p/(d+u-p);return Number(f.toFixed(4))}return 0}const Rr=e=>{let{collisionRect:t,droppableRects:n,droppableContainers:r}=e;const s=[];for(const a of r){const{id:c}=a,l=n.get(c);if(l){const d=Dr(l,t);d>0&&s.push({id:c,data:{droppableContainer:a,value:d}})}}return s.sort(Cr)};function Er(e,t,n){return{...e,scaleX:t&&n?t.width/n.width:1,scaleY:t&&n?t.height/n.height:1}}function vn(e,t){return e&&t?{x:e.left-t.left,y:e.top-t.top}:xe}function Ir(e){return function(n){for(var r=arguments.length,s=new Array(r>1?r-1:0),a=1;a<r;a++)s[a-1]=arguments[a];return s.reduce((c,l)=>({...c,top:c.top+e*l.y,bottom:c.bottom+e*l.y,left:c.left+e*l.x,right:c.right+e*l.x}),{...n})}}const Tr=Ir(1);function mn(e){if(e.startsWith("matrix3d(")){const t=e.slice(9,-1).split(/, /);return{x:+t[12],y:+t[13],scaleX:+t[0],scaleY:+t[5]}}else if(e.startsWith("matrix(")){const t=e.slice(7,-1).split(/, /);return{x:+t[4],y:+t[5],scaleX:+t[0],scaleY:+t[3]}}return null}function zr(e,t,n){const r=mn(t);if(!r)return e;const{scaleX:s,scaleY:a,x:c,y:l}=r,d=e.left-c-(1-s)*parseFloat(n),u=e.top-l-(1-a)*parseFloat(n.slice(n.indexOf(" ")+1)),p=s?e.width/s:e.width,f=a?e.height/a:e.height;return{width:p,height:f,top:u,right:d+p,bottom:u+f,left:d}}const Ar={ignoreTransform:!1};function Le(e,t){t===void 0&&(t=Ar);let n=e.getBoundingClientRect();if(t.ignoreTransform){const{transform:u,transformOrigin:p}=ie(e).getComputedStyle(e);u&&(n=zr(n,u,p))}const{top:r,left:s,width:a,height:c,bottom:l,right:d}=n;return{top:r,left:s,width:a,height:c,bottom:l,right:d}}function Jt(e){return Le(e,{ignoreTransform:!0})}function Mr(e){const t=e.innerWidth,n=e.innerHeight;return{top:0,left:0,right:t,bottom:n,width:t,height:n}}function Or(e,t){return t===void 0&&(t=ie(e).getComputedStyle(e)),t.position==="fixed"}function Pr(e,t){t===void 0&&(t=ie(e).getComputedStyle(e));const n=/(auto|scroll|overlay)/;return["overflow","overflowX","overflowY"].some(s=>{const a=t[s];return typeof a=="string"?n.test(a):!1})}function Lt(e,t){const n=[];function r(s){if(t!=null&&n.length>=t||!s)return n;if(Pt(s)&&s.scrollingElement!=null&&!n.includes(s.scrollingElement))return n.push(s.scrollingElement),n;if(!Qe(s)||fn(s)||n.includes(s))return n;const a=ie(e).getComputedStyle(s);return s!==e&&Pr(s,a)&&n.push(s),Or(s,a)?n:r(s.parentNode)}return e?r(e):n}function bn(e){const[t]=Lt(e,1);return t??null}function Dt(e){return!xt||!e?null:Oe(e)?e:Ot(e)?Pt(e)||e===Pe(e).scrollingElement?window:Qe(e)?e:null:null}function xn(e){return Oe(e)?e.scrollX:e.scrollLeft}function yn(e){return Oe(e)?e.scrollY:e.scrollTop}function zt(e){return{x:xn(e),y:yn(e)}}var ee;(function(e){e[e.Forward=1]="Forward",e[e.Backward=-1]="Backward"})(ee||(ee={}));function wn(e){return!xt||!e?!1:e===document.scrollingElement}function jn(e){const t={x:0,y:0},n=wn(e)?{height:window.innerHeight,width:window.innerWidth}:{height:e.clientHeight,width:e.clientWidth},r={x:e.scrollWidth-n.width,y:e.scrollHeight-n.height},s=e.scrollTop<=t.y,a=e.scrollLeft<=t.x,c=e.scrollTop>=r.y,l=e.scrollLeft>=r.x;return{isTop:s,isLeft:a,isBottom:c,isRight:l,maxScroll:r,minScroll:t}}const Lr={x:.2,y:.2};function Br(e,t,n,r,s){let{top:a,left:c,right:l,bottom:d}=n;r===void 0&&(r=10),s===void 0&&(s=Lr);const{isTop:u,isBottom:p,isLeft:f,isRight:w}=jn(e),h={x:0,y:0},E={x:0,y:0},y={height:t.height*s.y,width:t.width*s.x};return!u&&a<=t.top+y.height?(h.y=ee.Backward,E.y=r*Math.abs((t.top+y.height-a)/y.height)):!p&&d>=t.bottom-y.height&&(h.y=ee.Forward,E.y=r*Math.abs((t.bottom-y.height-d)/y.height)),!w&&l>=t.right-y.width?(h.x=ee.Forward,E.x=r*Math.abs((t.right-y.width-l)/y.width)):!f&&c<=t.left+y.width&&(h.x=ee.Backward,E.x=r*Math.abs((t.left+y.width-c)/y.width)),{direction:h,speed:E}}function $r(e){if(e===document.scrollingElement){const{innerWidth:a,innerHeight:c}=window;return{top:0,left:0,right:a,bottom:c,width:a,height:c}}const{top:t,left:n,right:r,bottom:s}=e.getBoundingClientRect();return{top:t,left:n,right:r,bottom:s,width:e.clientWidth,height:e.clientHeight}}function kn(e){return e.reduce((t,n)=>Me(t,zt(n)),xe)}function Wr(e){return e.reduce((t,n)=>t+xn(n),0)}function Fr(e){return e.reduce((t,n)=>t+yn(n),0)}function Cn(e,t){if(t===void 0&&(t=Le),!e)return;const{top:n,left:r,bottom:s,right:a}=t(e);bn(e)&&(s<=0||a<=0||n>=window.innerHeight||r>=window.innerWidth)&&e.scrollIntoView({block:"center",inline:"center"})}const Yr=[["x",["left","right"],Wr],["y",["top","bottom"],Fr]];class Bt{constructor(t,n){this.rect=void 0,this.width=void 0,this.height=void 0,this.top=void 0,this.bottom=void 0,this.right=void 0,this.left=void 0;const r=Lt(n),s=kn(r);this.rect={...t},this.width=t.width,this.height=t.height;for(const[a,c,l]of Yr)for(const d of c)Object.defineProperty(this,d,{get:()=>{const u=l(r),p=s[a]-u;return this.rect[d]+p},enumerable:!0});Object.defineProperty(this,"rect",{enumerable:!1})}}class _e{constructor(t){this.target=void 0,this.listeners=[],this.removeAll=()=>{this.listeners.forEach(n=>{var r;return(r=this.target)==null?void 0:r.removeEventListener(...n)})},this.target=t}add(t,n,r){var s;(s=this.target)==null||s.addEventListener(t,n,r),this.listeners.push([t,n,r])}}function Vr(e){const{EventTarget:t}=ie(e);return e instanceof t?e:Pe(e)}function Rt(e,t){const n=Math.abs(e.x),r=Math.abs(e.y);return typeof t=="number"?Math.sqrt(n**2+r**2)>t:"x"in t&&"y"in t?n>t.x&&r>t.y:"x"in t?n>t.x:"y"in t?r>t.y:!1}var me;(function(e){e.Click="click",e.DragStart="dragstart",e.Keydown="keydown",e.ContextMenu="contextmenu",e.Resize="resize",e.SelectionChange="selectionchange",e.VisibilityChange="visibilitychange"})(me||(me={}));function Zt(e){e.preventDefault()}function Xr(e){e.stopPropagation()}var W;(function(e){e.Space="Space",e.Down="ArrowDown",e.Right="ArrowRight",e.Left="ArrowLeft",e.Up="ArrowUp",e.Esc="Escape",e.Enter="Enter",e.Tab="Tab"})(W||(W={}));const Sn={start:[W.Space,W.Enter],cancel:[W.Esc],end:[W.Space,W.Enter,W.Tab]},Hr=(e,t)=>{let{currentCoordinates:n}=t;switch(e.code){case W.Right:return{...n,x:n.x+25};case W.Left:return{...n,x:n.x-25};case W.Down:return{...n,y:n.y+25};case W.Up:return{...n,y:n.y-25}}};class Nn{constructor(t){this.props=void 0,this.autoScrollEnabled=!1,this.referenceCoordinates=void 0,this.listeners=void 0,this.windowListeners=void 0,this.props=t;const{event:{target:n}}=t;this.props=t,this.listeners=new _e(Pe(n)),this.windowListeners=new _e(ie(n)),this.handleKeyDown=this.handleKeyDown.bind(this),this.handleCancel=this.handleCancel.bind(this),this.attach()}attach(){this.handleStart(),this.windowListeners.add(me.Resize,this.handleCancel),this.windowListeners.add(me.VisibilityChange,this.handleCancel),setTimeout(()=>this.listeners.add(me.Keydown,this.handleKeyDown))}handleStart(){const{activeNode:t,onStart:n}=this.props,r=t.node.current;r&&Cn(r),n(xe)}handleKeyDown(t){if(wt(t)){const{active:n,context:r,options:s}=this.props,{keyboardCodes:a=Sn,coordinateGetter:c=Hr,scrollBehavior:l="smooth"}=s,{code:d}=t;if(a.end.includes(d)){this.handleEnd(t);return}if(a.cancel.includes(d)){this.handleCancel(t);return}const{collisionRect:u}=r.current,p=u?{x:u.left,y:u.top}:xe;this.referenceCoordinates||(this.referenceCoordinates=p);const f=c(t,{active:n,context:r.current,currentCoordinates:p});if(f){const w=ht(f,p),h={x:0,y:0},{scrollableAncestors:E}=r.current;for(const y of E){const j=t.code,{isTop:D,isRight:N,isLeft:S,isBottom:I,maxScroll:T,minScroll:O}=jn(y),m=$r(y),k={x:Math.min(j===W.Right?m.right-m.width/2:m.right,Math.max(j===W.Right?m.left:m.left+m.width/2,f.x)),y:Math.min(j===W.Down?m.bottom-m.height/2:m.bottom,Math.max(j===W.Down?m.top:m.top+m.height/2,f.y))},A=j===W.Right&&!N||j===W.Left&&!S,$=j===W.Down&&!I||j===W.Up&&!D;if(A&&k.x!==f.x){const R=y.scrollLeft+w.x,V=j===W.Right&&R<=T.x||j===W.Left&&R>=O.x;if(V&&!w.y){y.scrollTo({left:R,behavior:l});return}V?h.x=y.scrollLeft-R:h.x=j===W.Right?y.scrollLeft-T.x:y.scrollLeft-O.x,h.x&&y.scrollBy({left:-h.x,behavior:l});break}else if($&&k.y!==f.y){const R=y.scrollTop+w.y,V=j===W.Down&&R<=T.y||j===W.Up&&R>=O.y;if(V&&!w.x){y.scrollTo({top:R,behavior:l});return}V?h.y=y.scrollTop-R:h.y=j===W.Down?y.scrollTop-T.y:y.scrollTop-O.y,h.y&&y.scrollBy({top:-h.y,behavior:l});break}}this.handleMove(t,Me(ht(f,this.referenceCoordinates),h))}}}handleMove(t,n){const{onMove:r}=this.props;t.preventDefault(),r(n)}handleEnd(t){const{onEnd:n}=this.props;t.preventDefault(),this.detach(),n()}handleCancel(t){const{onCancel:n}=this.props;t.preventDefault(),this.detach(),n()}detach(){this.listeners.removeAll(),this.windowListeners.removeAll()}}Nn.activators=[{eventName:"onKeyDown",handler:(e,t,n)=>{let{keyboardCodes:r=Sn,onActivation:s}=t,{active:a}=n;const{code:c}=e.nativeEvent;if(r.start.includes(c)){const l=a.activatorNode.current;return l&&e.target!==l?!1:(e.preventDefault(),s?.({event:e.nativeEvent}),!0)}return!1}}];function Qt(e){return!!(e&&"distance"in e)}function en(e){return!!(e&&"delay"in e)}class $t{constructor(t,n,r){var s;r===void 0&&(r=Vr(t.event.target)),this.props=void 0,this.events=void 0,this.autoScrollEnabled=!0,this.document=void 0,this.activated=!1,this.initialCoordinates=void 0,this.timeoutId=null,this.listeners=void 0,this.documentListeners=void 0,this.windowListeners=void 0,this.props=t,this.events=n;const{event:a}=t,{target:c}=a;this.props=t,this.events=n,this.document=Pe(c),this.documentListeners=new _e(this.document),this.listeners=new _e(r),this.windowListeners=new _e(ie(c)),this.initialCoordinates=(s=gt(a))!=null?s:xe,this.handleStart=this.handleStart.bind(this),this.handleMove=this.handleMove.bind(this),this.handleEnd=this.handleEnd.bind(this),this.handleCancel=this.handleCancel.bind(this),this.handleKeydown=this.handleKeydown.bind(this),this.removeTextSelection=this.removeTextSelection.bind(this),this.attach()}attach(){const{events:t,props:{options:{activationConstraint:n,bypassActivationConstraint:r}}}=this;if(this.listeners.add(t.move.name,this.handleMove,{passive:!1}),this.listeners.add(t.end.name,this.handleEnd),t.cancel&&this.listeners.add(t.cancel.name,this.handleCancel),this.windowListeners.add(me.Resize,this.handleCancel),this.windowListeners.add(me.DragStart,Zt),this.windowListeners.add(me.VisibilityChange,this.handleCancel),this.windowListeners.add(me.ContextMenu,Zt),this.documentListeners.add(me.Keydown,this.handleKeydown),n){if(r!=null&&r({event:this.props.event,activeNode:this.props.activeNode,options:this.props.options}))return this.handleStart();if(en(n)){this.timeoutId=setTimeout(this.handleStart,n.delay),this.handlePending(n);return}if(Qt(n)){this.handlePending(n);return}}this.handleStart()}detach(){this.listeners.removeAll(),this.windowListeners.removeAll(),setTimeout(this.documentListeners.removeAll,50),this.timeoutId!==null&&(clearTimeout(this.timeoutId),this.timeoutId=null)}handlePending(t,n){const{active:r,onPending:s}=this.props;s(r,t,this.initialCoordinates,n)}handleStart(){const{initialCoordinates:t}=this,{onStart:n}=this.props;t&&(this.activated=!0,this.documentListeners.add(me.Click,Xr,{capture:!0}),this.removeTextSelection(),this.documentListeners.add(me.SelectionChange,this.removeTextSelection),n(t))}handleMove(t){var n;const{activated:r,initialCoordinates:s,props:a}=this,{onMove:c,options:{activationConstraint:l}}=a;if(!s)return;const d=(n=gt(t))!=null?n:xe,u=ht(s,d);if(!r&&l){if(Qt(l)){if(l.tolerance!=null&&Rt(u,l.tolerance))return this.handleCancel();if(Rt(u,l.distance))return this.handleStart()}if(en(l)&&Rt(u,l.tolerance))return this.handleCancel();this.handlePending(l,u);return}t.cancelable&&t.preventDefault(),c(d)}handleEnd(){const{onAbort:t,onEnd:n}=this.props;this.detach(),this.activated||t(this.props.active),n()}handleCancel(){const{onAbort:t,onCancel:n}=this.props;this.detach(),this.activated||t(this.props.active),n()}handleKeydown(t){t.code===W.Esc&&this.handleCancel()}removeTextSelection(){var t;(t=this.document.getSelection())==null||t.removeAllRanges()}}const _r={cancel:{name:"pointercancel"},move:{name:"pointermove"},end:{name:"pointerup"}};class Wt extends $t{constructor(t){const{event:n}=t,r=Pe(n.target);super(t,_r,r)}}Wt.activators=[{eventName:"onPointerDown",handler:(e,t)=>{let{nativeEvent:n}=e,{onActivation:r}=t;return!n.isPrimary||n.button!==0?!1:(r?.({event:n}),!0)}}];const Kr={move:{name:"mousemove"},end:{name:"mouseup"}};var At;(function(e){e[e.RightClick=2]="RightClick"})(At||(At={}));class Gr extends $t{constructor(t){super(t,Kr,Pe(t.event.target))}}Gr.activators=[{eventName:"onMouseDown",handler:(e,t)=>{let{nativeEvent:n}=e,{onActivation:r}=t;return n.button===At.RightClick?!1:(r?.({event:n}),!0)}}];const Et={cancel:{name:"touchcancel"},move:{name:"touchmove"},end:{name:"touchend"}};class Dn extends $t{constructor(t){super(t,Et)}static setup(){return window.addEventListener(Et.move.name,t,{capture:!1,passive:!1}),function(){window.removeEventListener(Et.move.name,t)};function t(){}}}Dn.activators=[{eventName:"onTouchStart",handler:(e,t)=>{let{nativeEvent:n}=e,{onActivation:r}=t;const{touches:s}=n;return s.length>1?!1:(r?.({event:n}),!0)}}];var Ke;(function(e){e[e.Pointer=0]="Pointer",e[e.DraggableRect=1]="DraggableRect"})(Ke||(Ke={}));var mt;(function(e){e[e.TreeOrder=0]="TreeOrder",e[e.ReversedTreeOrder=1]="ReversedTreeOrder"})(mt||(mt={}));function Ur(e){let{acceleration:t,activator:n=Ke.Pointer,canScroll:r,draggingRect:s,enabled:a,interval:c=5,order:l=mt.TreeOrder,pointerCoordinates:d,scrollableAncestors:u,scrollableAncestorRects:p,delta:f,threshold:w}=e;const h=Jr({delta:f,disabled:!a}),[E,y]=ir(),j=i.useRef({x:0,y:0}),D=i.useRef({x:0,y:0}),N=i.useMemo(()=>{switch(n){case Ke.Pointer:return d?{top:d.y,bottom:d.y,left:d.x,right:d.x}:null;case Ke.DraggableRect:return s}},[n,s,d]),S=i.useRef(null),I=i.useCallback(()=>{const O=S.current;if(!O)return;const m=j.current.x*D.current.x,k=j.current.y*D.current.y;O.scrollBy(m,k)},[]),T=i.useMemo(()=>l===mt.TreeOrder?[...u].reverse():u,[l,u]);i.useEffect(()=>{if(!a||!u.length||!N){y();return}for(const O of T){if(r?.(O)===!1)continue;const m=u.indexOf(O),k=p[m];if(!k)continue;const{direction:A,speed:$}=Br(O,k,N,t,w);for(const R of["x","y"])h[R][A[R]]||($[R]=0,A[R]=0);if($.x>0||$.y>0){y(),S.current=O,E(I,c),j.current=$,D.current=A;return}}j.current={x:0,y:0},D.current={x:0,y:0},y()},[t,I,r,y,a,c,JSON.stringify(N),JSON.stringify(h),E,u,T,p,JSON.stringify(w)])}const qr={x:{[ee.Backward]:!1,[ee.Forward]:!1},y:{[ee.Backward]:!1,[ee.Forward]:!1}};function Jr(e){let{delta:t,disabled:n}=e;const r=ft(t);return et(s=>{if(n||!r||!s)return qr;const a={x:Math.sign(t.x-r.x),y:Math.sign(t.y-r.y)};return{x:{[ee.Backward]:s.x[ee.Backward]||a.x===-1,[ee.Forward]:s.x[ee.Forward]||a.x===1},y:{[ee.Backward]:s.y[ee.Backward]||a.y===-1,[ee.Forward]:s.y[ee.Forward]||a.y===1}}},[n,t,r])}function Zr(e,t){const n=t!=null?e.get(t):void 0,r=n?n.node.current:null;return et(s=>{var a;return t==null?null:(a=r??s)!=null?a:null},[r,t])}function Qr(e,t){return i.useMemo(()=>e.reduce((n,r)=>{const{sensor:s}=r,a=s.activators.map(c=>({eventName:c.eventName,handler:t(c.handler,r)}));return[...n,...a]},[]),[e,t])}var qe;(function(e){e[e.Always=0]="Always",e[e.BeforeDragging=1]="BeforeDragging",e[e.WhileDragging=2]="WhileDragging"})(qe||(qe={}));var Mt;(function(e){e.Optimized="optimized"})(Mt||(Mt={}));const tn=new Map;function eo(e,t){let{dragging:n,dependencies:r,config:s}=t;const[a,c]=i.useState(null),{frequency:l,measure:d,strategy:u}=s,p=i.useRef(e),f=j(),w=Ue(f),h=i.useCallback(function(D){D===void 0&&(D=[]),!w.current&&c(N=>N===null?D:N.concat(D.filter(S=>!N.includes(S))))},[w]),E=i.useRef(null),y=et(D=>{if(f&&!n)return tn;if(!D||D===tn||p.current!==e||a!=null){const N=new Map;for(let S of e){if(!S)continue;if(a&&a.length>0&&!a.includes(S.id)&&S.rect.current){N.set(S.id,S.rect.current);continue}const I=S.node.current,T=I?new Bt(d(I),I):null;S.rect.current=T,T&&N.set(S.id,T)}return N}return D},[e,a,n,f,d]);return i.useEffect(()=>{p.current=e},[e]),i.useEffect(()=>{f||h()},[n,f]),i.useEffect(()=>{a&&a.length>0&&c(null)},[JSON.stringify(a)]),i.useEffect(()=>{f||typeof l!="number"||E.current!==null||(E.current=setTimeout(()=>{h(),E.current=null},l))},[l,f,h,...r]),{droppableRects:y,measureDroppableContainers:h,measuringScheduled:a!=null};function j(){switch(u){case qe.Always:return!1;case qe.BeforeDragging:return n;default:return!n}}}function Ft(e,t){return et(n=>e?n||(typeof t=="function"?t(e):e):null,[t,e])}function to(e,t){return Ft(e,t)}function no(e){let{callback:t,disabled:n}=e;const r=yt(t),s=i.useMemo(()=>{if(n||typeof window>"u"||typeof window.MutationObserver>"u")return;const{MutationObserver:a}=window;return new a(r)},[r,n]);return i.useEffect(()=>()=>s?.disconnect(),[s]),s}function jt(e){let{callback:t,disabled:n}=e;const r=yt(t),s=i.useMemo(()=>{if(n||typeof window>"u"||typeof window.ResizeObserver>"u")return;const{ResizeObserver:a}=window;return new a(r)},[n]);return i.useEffect(()=>()=>s?.disconnect(),[s]),s}function ro(e){return new Bt(Le(e),e)}function nn(e,t,n){t===void 0&&(t=ro);const[r,s]=i.useState(null);function a(){s(d=>{if(!e)return null;if(e.isConnected===!1){var u;return(u=d??n)!=null?u:null}const p=t(e);return JSON.stringify(d)===JSON.stringify(p)?d:p})}const c=no({callback(d){if(e)for(const u of d){const{type:p,target:f}=u;if(p==="childList"&&f instanceof HTMLElement&&f.contains(e)){a();break}}}}),l=jt({callback:a});return be(()=>{a(),e?(l?.observe(e),c?.observe(document.body,{childList:!0,subtree:!0})):(l?.disconnect(),c?.disconnect())},[e]),r}function oo(e){const t=Ft(e);return vn(e,t)}const rn=[];function so(e){const t=i.useRef(e),n=et(r=>e?r&&r!==rn&&e&&t.current&&e.parentNode===t.current.parentNode?r:Lt(e):rn,[e]);return i.useEffect(()=>{t.current=e},[e]),n}function ao(e){const[t,n]=i.useState(null),r=i.useRef(e),s=i.useCallback(a=>{const c=Dt(a.target);c&&n(l=>l?(l.set(c,zt(c)),new Map(l)):null)},[]);return i.useEffect(()=>{const a=r.current;if(e!==a){c(a);const l=e.map(d=>{const u=Dt(d);return u?(u.addEventListener("scroll",s,{passive:!0}),[u,zt(u)]):null}).filter(d=>d!=null);n(l.length?new Map(l):null),r.current=e}return()=>{c(e),c(a)};function c(l){l.forEach(d=>{const u=Dt(d);u?.removeEventListener("scroll",s)})}},[s,e]),i.useMemo(()=>e.length?t?Array.from(t.values()).reduce((a,c)=>Me(a,c),xe):kn(e):xe,[e,t])}function on(e,t){t===void 0&&(t=[]);const n=i.useRef(null);return i.useEffect(()=>{n.current=null},t),i.useEffect(()=>{const r=e!==xe;r&&!n.current&&(n.current=e),!r&&n.current&&(n.current=null)},[e]),n.current?ht(e,n.current):xe}function io(e){i.useEffect(()=>{if(!xt)return;const t=e.map(n=>{let{sensor:r}=n;return r.setup==null?void 0:r.setup()});return()=>{for(const n of t)n?.()}},e.map(t=>{let{sensor:n}=t;return n}))}function lo(e,t){return i.useMemo(()=>e.reduce((n,r)=>{let{eventName:s,handler:a}=r;return n[s]=c=>{a(c,t)},n},{}),[e,t])}function Rn(e){return i.useMemo(()=>e?Mr(e):null,[e])}const sn=[];function co(e,t){t===void 0&&(t=Le);const[n]=e,r=Rn(n?ie(n):null),[s,a]=i.useState(sn);function c(){a(()=>e.length?e.map(d=>wn(d)?r:new Bt(t(d),d)):sn)}const l=jt({callback:c});return be(()=>{l?.disconnect(),c(),e.forEach(d=>l?.observe(d))},[e]),s}function En(e){if(!e)return null;if(e.children.length>1)return e;const t=e.children[0];return Qe(t)?t:e}function uo(e){let{measure:t}=e;const[n,r]=i.useState(null),s=i.useCallback(u=>{for(const{target:p}of u)if(Qe(p)){r(f=>{const w=t(p);return f?{...f,width:w.width,height:w.height}:w});break}},[t]),a=jt({callback:s}),c=i.useCallback(u=>{const p=En(u);a?.disconnect(),p&&a?.observe(p),r(p?t(p):null)},[t,a]),[l,d]=pt(c);return i.useMemo(()=>({nodeRef:l,rect:n,setRef:d}),[n,l,d])}const po=[{sensor:Wt,options:{}},{sensor:Nn,options:{}}],fo={current:{}},dt={draggable:{measure:Jt},droppable:{measure:Jt,strategy:qe.WhileDragging,frequency:Mt.Optimized},dragOverlay:{measure:Le}};class Ge extends Map{get(t){var n;return t!=null&&(n=super.get(t))!=null?n:void 0}toArray(){return Array.from(this.values())}getEnabled(){return this.toArray().filter(t=>{let{disabled:n}=t;return!n})}getNodeFor(t){var n,r;return(n=(r=this.get(t))==null?void 0:r.node.current)!=null?n:void 0}}const ho={activatorEvent:null,active:null,activeNode:null,activeNodeRect:null,collisions:null,containerNodeRect:null,draggableNodes:new Map,droppableRects:new Map,droppableContainers:new Ge,over:null,dragOverlay:{nodeRef:{current:null},rect:null,setRef:vt},scrollableAncestors:[],scrollableAncestorRects:[],measuringConfiguration:dt,measureDroppableContainers:vt,windowRect:null,measuringScheduled:!1},In={activatorEvent:null,activators:[],active:null,activeNodeRect:null,ariaDescribedById:{draggable:""},dispatch:vt,draggableNodes:new Map,over:null,measureDroppableContainers:vt},nt=i.createContext(In),Tn=i.createContext(ho);function go(){return{draggable:{active:null,initialCoordinates:{x:0,y:0},nodes:new Map,translate:{x:0,y:0}},droppable:{containers:new Ge}}}function vo(e,t){switch(t.type){case J.DragStart:return{...e,draggable:{...e.draggable,initialCoordinates:t.initialCoordinates,active:t.active}};case J.DragMove:return e.draggable.active==null?e:{...e,draggable:{...e.draggable,translate:{x:t.coordinates.x-e.draggable.initialCoordinates.x,y:t.coordinates.y-e.draggable.initialCoordinates.y}}};case J.DragEnd:case J.DragCancel:return{...e,draggable:{...e.draggable,active:null,initialCoordinates:{x:0,y:0},translate:{x:0,y:0}}};case J.RegisterDroppable:{const{element:n}=t,{id:r}=n,s=new Ge(e.droppable.containers);return s.set(r,n),{...e,droppable:{...e.droppable,containers:s}}}case J.SetDroppableDisabled:{const{id:n,key:r,disabled:s}=t,a=e.droppable.containers.get(n);if(!a||r!==a.key)return e;const c=new Ge(e.droppable.containers);return c.set(n,{...a,disabled:s}),{...e,droppable:{...e.droppable,containers:c}}}case J.UnregisterDroppable:{const{id:n,key:r}=t,s=e.droppable.containers.get(n);if(!s||r!==s.key)return e;const a=new Ge(e.droppable.containers);return a.delete(n),{...e,droppable:{...e.droppable,containers:a}}}default:return e}}function mo(e){let{disabled:t}=e;const{active:n,activatorEvent:r,draggableNodes:s}=i.useContext(nt),a=ft(r),c=ft(n?.id);return i.useEffect(()=>{if(!t&&!r&&a&&c!=null){if(!wt(a)||document.activeElement===a.target)return;const l=s.get(c);if(!l)return;const{activatorNode:d,node:u}=l;if(!d.current&&!u.current)return;requestAnimationFrame(()=>{for(const p of[d.current,u.current]){if(!p)continue;const f=dr(p);if(f){f.focus();break}}})}},[r,t,s,c,a]),null}function zn(e,t){let{transform:n,...r}=t;return e!=null&&e.length?e.reduce((s,a)=>a({transform:s,...r}),n):n}function bo(e){return i.useMemo(()=>({draggable:{...dt.draggable,...e?.draggable},droppable:{...dt.droppable,...e?.droppable},dragOverlay:{...dt.dragOverlay,...e?.dragOverlay}}),[e?.draggable,e?.droppable,e?.dragOverlay])}function xo(e){let{activeNode:t,measure:n,initialRect:r,config:s=!0}=e;const a=i.useRef(!1),{x:c,y:l}=typeof s=="boolean"?{x:s,y:s}:s;be(()=>{if(!c&&!l||!t){a.current=!1;return}if(a.current||!r)return;const u=t?.node.current;if(!u||u.isConnected===!1)return;const p=n(u),f=vn(p,r);if(c||(f.x=0),l||(f.y=0),a.current=!0,Math.abs(f.x)>0||Math.abs(f.y)>0){const w=bn(u);w&&w.scrollBy({top:f.y,left:f.x})}},[t,c,l,r,n])}const kt=i.createContext({...xe,scaleX:1,scaleY:1});var Ie;(function(e){e[e.Uninitialized=0]="Uninitialized",e[e.Initializing=1]="Initializing",e[e.Initialized=2]="Initialized"})(Ie||(Ie={}));const yo=i.memo(function(t){var n,r,s,a;let{id:c,accessibility:l,autoScroll:d=!0,children:u,sensors:p=po,collisionDetection:f=Rr,measuring:w,modifiers:h,...E}=t;const y=i.useReducer(vo,void 0,go),[j,D]=y,[N,S]=vr(),[I,T]=i.useState(Ie.Uninitialized),O=I===Ie.Initialized,{draggable:{active:m,nodes:k,translate:A},droppable:{containers:$}}=j,R=m!=null?k.get(m):null,V=i.useRef({initial:null,translated:null}),_=i.useMemo(()=>{var oe;return m!=null?{id:m,data:(oe=R?.data)!=null?oe:fo,rect:V}:null},[m,R]),v=i.useRef(null),[C,P]=i.useState(null),[F,se]=i.useState(null),U=Ue(E,Object.values(E)),ce=tt("DndDescribedBy",c),ae=i.useMemo(()=>$.getEnabled(),[$]),K=bo(w),{droppableRects:Z,measureDroppableContainers:de,measuringScheduled:g}=eo(ae,{dragging:O,dependencies:[A.x,A.y],config:K.droppable}),b=Zr(k,m),z=i.useMemo(()=>F?gt(F):null,[F]),X=Hn(),q=to(b,K.draggable.measure);xo({activeNode:m!=null?k.get(m):null,config:X.layoutShiftCompensation,initialRect:q,measure:K.draggable.measure});const L=nn(b,K.draggable.measure,q),le=nn(b?b.parentElement:null),te=i.useRef({activatorEvent:null,active:null,activeNode:b,collisionRect:null,collisions:null,droppableRects:Z,draggableNodes:k,draggingNode:null,draggingNodeRect:null,droppableContainers:$,over:null,scrollableAncestors:[],scrollAdjustedTranslate:null}),G=$.getNodeFor((n=te.current.over)==null?void 0:n.id),B=uo({measure:K.dragOverlay.measure}),ye=(r=B.nodeRef.current)!=null?r:b,Se=O?(s=B.rect)!=null?s:L:null,rt=!!(B.nodeRef.current&&B.rect),Be=oo(rt?null:L),x=Rn(ye?ie(ye):null),M=so(O?G??b:null),Y=co(M),he=zn(h,{transform:{x:A.x-Be.x,y:A.y-Be.y,scaleX:1,scaleY:1},activatorEvent:F,active:_,activeNodeRect:L,containerNodeRect:le,draggingNodeRect:Se,over:te.current.over,overlayNodeRect:B.rect,scrollableAncestors:M,scrollableAncestorRects:Y,windowRect:x}),Q=z?Me(z,A):null,ge=ao(M),ot=on(ge),st=on(ge,[L]),we=Me(he,ot),ze=Se?Tr(Se,he):null,$e=_&&ze?f({active:_,collisionRect:ze,droppableRects:Z,droppableContainers:ae,pointerCoordinates:Q}):null,Xt=Sr($e,"id"),[Ne,Ht]=i.useState(null),Wn=rt?he:Me(he,st),Fn=Er(Wn,(a=Ne?.rect)!=null?a:null,L),Ct=i.useRef(null),_t=i.useCallback((oe,ue)=>{let{sensor:pe,options:De}=ue;if(v.current==null)return;const ve=k.get(v.current);if(!ve)return;const fe=oe.nativeEvent,je=new pe({active:v.current,activeNode:ve,event:fe,options:De,context:te,onAbort(ne){if(!k.get(ne))return;const{onDragAbort:ke}=U.current,Ce={id:ne};ke?.(Ce),N({type:"onDragAbort",event:Ce})},onPending(ne,Re,ke,Ce){if(!k.get(ne))return;const{onDragPending:Fe}=U.current,Ee={id:ne,constraint:Re,initialCoordinates:ke,offset:Ce};Fe?.(Ee),N({type:"onDragPending",event:Ee})},onStart(ne){const Re=v.current;if(Re==null)return;const ke=k.get(Re);if(!ke)return;const{onDragStart:Ce}=U.current,We={activatorEvent:fe,active:{id:Re,data:ke.data,rect:V}};Xe.unstable_batchedUpdates(()=>{Ce?.(We),T(Ie.Initializing),D({type:J.DragStart,initialCoordinates:ne,active:Re}),N({type:"onDragStart",event:We}),P(Ct.current),se(fe)})},onMove(ne){D({type:J.DragMove,coordinates:ne})},onEnd:Ae(J.DragEnd),onCancel:Ae(J.DragCancel)});Ct.current=je;function Ae(ne){return async function(){const{active:ke,collisions:Ce,over:We,scrollAdjustedTranslate:Fe}=te.current;let Ee=null;if(ke&&Fe){const{cancelDrop:Ye}=U.current;Ee={activatorEvent:fe,active:ke,collisions:Ce,delta:Fe,over:We},ne===J.DragEnd&&typeof Ye=="function"&&await Promise.resolve(Ye(Ee))&&(ne=J.DragCancel)}v.current=null,Xe.unstable_batchedUpdates(()=>{D({type:ne}),T(Ie.Uninitialized),Ht(null),P(null),se(null),Ct.current=null;const Ye=ne===J.DragEnd?"onDragEnd":"onDragCancel";if(Ee){const St=U.current[Ye];St?.(Ee),N({type:Ye,event:Ee})}})}}},[k]),Yn=i.useCallback((oe,ue)=>(pe,De)=>{const ve=pe.nativeEvent,fe=k.get(De);if(v.current!==null||!fe||ve.dndKit||ve.defaultPrevented)return;const je={active:fe};oe(pe,ue.options,je)===!0&&(ve.dndKit={capturedBy:ue.sensor},v.current=De,_t(pe,ue))},[k,_t]),Kt=Qr(p,Yn);io(p),be(()=>{L&&I===Ie.Initializing&&T(Ie.Initialized)},[L,I]),i.useEffect(()=>{const{onDragMove:oe}=U.current,{active:ue,activatorEvent:pe,collisions:De,over:ve}=te.current;if(!ue||!pe)return;const fe={active:ue,activatorEvent:pe,collisions:De,delta:{x:we.x,y:we.y},over:ve};Xe.unstable_batchedUpdates(()=>{oe?.(fe),N({type:"onDragMove",event:fe})})},[we.x,we.y]),i.useEffect(()=>{const{active:oe,activatorEvent:ue,collisions:pe,droppableContainers:De,scrollAdjustedTranslate:ve}=te.current;if(!oe||v.current==null||!ue||!ve)return;const{onDragOver:fe}=U.current,je=De.get(Xt),Ae=je&&je.rect.current?{id:je.id,rect:je.rect.current,data:je.data,disabled:je.disabled}:null,ne={active:oe,activatorEvent:ue,collisions:pe,delta:{x:ve.x,y:ve.y},over:Ae};Xe.unstable_batchedUpdates(()=>{Ht(Ae),fe?.(ne),N({type:"onDragOver",event:ne})})},[Xt]),be(()=>{te.current={activatorEvent:F,active:_,activeNode:b,collisionRect:ze,collisions:$e,droppableRects:Z,draggableNodes:k,draggingNode:ye,draggingNodeRect:Se,droppableContainers:$,over:Ne,scrollableAncestors:M,scrollAdjustedTranslate:we},V.current={initial:Se,translated:ze}},[_,b,$e,ze,k,ye,Se,Z,$,Ne,M,we]),Ur({...X,delta:A,draggingRect:ze,pointerCoordinates:Q,scrollableAncestors:M,scrollableAncestorRects:Y});const Vn=i.useMemo(()=>({active:_,activeNode:b,activeNodeRect:L,activatorEvent:F,collisions:$e,containerNodeRect:le,dragOverlay:B,draggableNodes:k,droppableContainers:$,droppableRects:Z,over:Ne,measureDroppableContainers:de,scrollableAncestors:M,scrollableAncestorRects:Y,measuringConfiguration:K,measuringScheduled:g,windowRect:x}),[_,b,L,F,$e,le,B,k,$,Z,Ne,de,M,Y,K,g,x]),Xn=i.useMemo(()=>({activatorEvent:F,activators:Kt,active:_,activeNodeRect:L,ariaDescribedById:{draggable:ce},dispatch:D,draggableNodes:k,over:Ne,measureDroppableContainers:de}),[F,Kt,_,L,D,ce,k,Ne,de]);return H.createElement(gn.Provider,{value:S},H.createElement(nt.Provider,{value:Xn},H.createElement(Tn.Provider,{value:Vn},H.createElement(kt.Provider,{value:Fn},u)),H.createElement(mo,{disabled:l?.restoreFocus===!1})),H.createElement(xr,{...l,hiddenTextDescribedById:ce}));function Hn(){const oe=C?.autoScrollEnabled===!1,ue=typeof d=="object"?d.enabled===!1:d===!1,pe=O&&!oe&&!ue;return typeof d=="object"?{...d,enabled:pe}:{enabled:pe}}}),wo=i.createContext(null),an="button",jo="Draggable";function ko(e){let{id:t,data:n,disabled:r=!1,attributes:s}=e;const a=tt(jo),{activators:c,activatorEvent:l,active:d,activeNodeRect:u,ariaDescribedById:p,draggableNodes:f,over:w}=i.useContext(nt),{role:h=an,roleDescription:E="draggable",tabIndex:y=0}=s??{},j=d?.id===t,D=i.useContext(j?kt:wo),[N,S]=pt(),[I,T]=pt(),O=lo(c,t),m=Ue(n);be(()=>(f.set(t,{id:t,key:a,node:N,activatorNode:I,data:m}),()=>{const A=f.get(t);A&&A.key===a&&f.delete(t)}),[f,t]);const k=i.useMemo(()=>({role:h,tabIndex:y,"aria-disabled":r,"aria-pressed":j&&h===an?!0:void 0,"aria-roledescription":E,"aria-describedby":p.draggable}),[r,h,y,j,E,p.draggable]);return{active:d,activatorEvent:l,activeNodeRect:u,attributes:k,isDragging:j,listeners:r?void 0:O,node:N,over:w,setNodeRef:S,setActivatorNodeRef:T,transform:D}}function An(){return i.useContext(Tn)}const Co="Droppable",So={timeout:25};function Mn(e){let{data:t,disabled:n=!1,id:r,resizeObserverConfig:s}=e;const a=tt(Co),{active:c,dispatch:l,over:d,measureDroppableContainers:u}=i.useContext(nt),p=i.useRef({disabled:n}),f=i.useRef(!1),w=i.useRef(null),h=i.useRef(null),{disabled:E,updateMeasurementsFor:y,timeout:j}={...So,...s},D=Ue(y??r),N=i.useCallback(()=>{if(!f.current){f.current=!0;return}h.current!=null&&clearTimeout(h.current),h.current=setTimeout(()=>{u(Array.isArray(D.current)?D.current:[D.current]),h.current=null},j)},[j]),S=jt({callback:N,disabled:E||!c}),I=i.useCallback((k,A)=>{S&&(A&&(S.unobserve(A),f.current=!1),k&&S.observe(k))},[S]),[T,O]=pt(I),m=Ue(t);return i.useEffect(()=>{!S||!T.current||(S.disconnect(),f.current=!1,S.observe(T.current))},[T,S]),i.useEffect(()=>(l({type:J.RegisterDroppable,element:{id:r,key:a,disabled:n,node:T,rect:w,data:m}}),()=>l({type:J.UnregisterDroppable,key:a,id:r})),[r]),i.useEffect(()=>{n!==p.current.disabled&&(l({type:J.SetDroppableDisabled,id:r,key:a,disabled:n}),p.current.disabled=n)},[r,a,n,l]),{active:c,rect:w,isOver:d?.id===r,node:T,over:d,setNodeRef:O}}function No(e){let{animation:t,children:n}=e;const[r,s]=i.useState(null),[a,c]=i.useState(null),l=ft(n);return!n&&!r&&l&&s(l),be(()=>{if(!a)return;const d=r?.key,u=r?.props.id;if(d==null||u==null){s(null);return}Promise.resolve(t(u,a)).then(()=>{s(null)})},[t,r,a]),H.createElement(H.Fragment,null,n,r?i.cloneElement(r,{ref:c}):null)}const Do={x:0,y:0,scaleX:1,scaleY:1};function Ro(e){let{children:t}=e;return H.createElement(nt.Provider,{value:In},H.createElement(kt.Provider,{value:Do},t))}const Eo={position:"fixed",touchAction:"none"},Io=e=>wt(e)?"transform 250ms ease":void 0,To=i.forwardRef((e,t)=>{let{as:n,activatorEvent:r,adjustScale:s,children:a,className:c,rect:l,style:d,transform:u,transition:p=Io}=e;if(!l)return null;const f=s?u:{...u,scaleX:1,scaleY:1},w={...Eo,width:l.width,height:l.height,top:l.top,left:l.left,transform:Te.Transform.toString(f),transformOrigin:s&&r?jr(r,l):void 0,transition:typeof p=="function"?p(r):p,...d};return H.createElement(n,{className:c,style:w,ref:t},a)}),zo=e=>t=>{let{active:n,dragOverlay:r}=t;const s={},{styles:a,className:c}=e;if(a!=null&&a.active)for(const[l,d]of Object.entries(a.active))d!==void 0&&(s[l]=n.node.style.getPropertyValue(l),n.node.style.setProperty(l,d));if(a!=null&&a.dragOverlay)for(const[l,d]of Object.entries(a.dragOverlay))d!==void 0&&r.node.style.setProperty(l,d);return c!=null&&c.active&&n.node.classList.add(c.active),c!=null&&c.dragOverlay&&r.node.classList.add(c.dragOverlay),function(){for(const[d,u]of Object.entries(s))n.node.style.setProperty(d,u);c!=null&&c.active&&n.node.classList.remove(c.active)}},Ao=e=>{let{transform:{initial:t,final:n}}=e;return[{transform:Te.Transform.toString(t)},{transform:Te.Transform.toString(n)}]},Mo={duration:250,easing:"ease",keyframes:Ao,sideEffects:zo({styles:{active:{opacity:"0"}}})};function Oo(e){let{config:t,draggableNodes:n,droppableContainers:r,measuringConfiguration:s}=e;return yt((a,c)=>{if(t===null)return;const l=n.get(a);if(!l)return;const d=l.node.current;if(!d)return;const u=En(c);if(!u)return;const{transform:p}=ie(c).getComputedStyle(c),f=mn(p);if(!f)return;const w=typeof t=="function"?t:Po(t);return Cn(d,s.draggable.measure),w({active:{id:a,data:l.data,node:d,rect:s.draggable.measure(d)},draggableNodes:n,dragOverlay:{node:c,rect:s.dragOverlay.measure(u)},droppableContainers:r,measuringConfiguration:s,transform:f})})}function Po(e){const{duration:t,easing:n,sideEffects:r,keyframes:s}={...Mo,...e};return a=>{let{active:c,dragOverlay:l,transform:d,...u}=a;if(!t)return;const p={x:l.rect.left-c.rect.left,y:l.rect.top-c.rect.top},f={scaleX:d.scaleX!==1?c.rect.width*d.scaleX/l.rect.width:1,scaleY:d.scaleY!==1?c.rect.height*d.scaleY/l.rect.height:1},w={x:d.x-p.x,y:d.y-p.y,...f},h=s({...u,active:c,dragOverlay:l,transform:{initial:d,final:w}}),[E]=h,y=h[h.length-1];if(JSON.stringify(E)===JSON.stringify(y))return;const j=r?.({active:c,dragOverlay:l,...u}),D=l.node.animate(h,{duration:t,easing:n,fill:"forwards"});return new Promise(N=>{D.onfinish=()=>{j?.(),N()}})}}let ln=0;function Lo(e){return i.useMemo(()=>{if(e!=null)return ln++,ln},[e])}const Bo=H.memo(e=>{let{adjustScale:t=!1,children:n,dropAnimation:r,style:s,transition:a,modifiers:c,wrapperElement:l="div",className:d,zIndex:u=999}=e;const{activatorEvent:p,active:f,activeNodeRect:w,containerNodeRect:h,draggableNodes:E,droppableContainers:y,dragOverlay:j,over:D,measuringConfiguration:N,scrollableAncestors:S,scrollableAncestorRects:I,windowRect:T}=An(),O=i.useContext(kt),m=Lo(f?.id),k=zn(c,{activatorEvent:p,active:f,activeNodeRect:w,containerNodeRect:h,draggingNodeRect:j.rect,over:D,overlayNodeRect:j.rect,scrollableAncestors:S,scrollableAncestorRects:I,transform:O,windowRect:T}),A=Ft(w),$=Oo({config:r,draggableNodes:E,droppableContainers:y,measuringConfiguration:N}),R=A?j.setRef:void 0;return H.createElement(Ro,null,H.createElement(No,{animation:$},f&&m?H.createElement(To,{key:m,id:f.id,ref:R,as:l,activatorEvent:p,adjustScale:t,className:d,transition:a,rect:A,style:{zIndex:u,...s},transform:k},n):null))});function Yt(e,t,n){const r=e.slice();return r.splice(n<0?r.length+n:n,0,r.splice(t,1)[0]),r}function $o(e,t){return e.reduce((n,r,s)=>{const a=t.get(r);return a&&(n[s]=a),n},Array(e.length))}function it(e){return e!==null&&e>=0}function Wo(e,t){if(e===t)return!0;if(e.length!==t.length)return!1;for(let n=0;n<e.length;n++)if(e[n]!==t[n])return!1;return!0}function Fo(e){return typeof e=="boolean"?{draggable:e,droppable:e}:e}const On=e=>{let{rects:t,activeIndex:n,overIndex:r,index:s}=e;const a=Yt(t,r,n),c=t[s],l=a[s];return!l||!c?null:{x:l.left-c.left,y:l.top-c.top,scaleX:l.width/c.width,scaleY:l.height/c.height}},lt={scaleX:1,scaleY:1},Yo=e=>{var t;let{activeIndex:n,activeNodeRect:r,index:s,rects:a,overIndex:c}=e;const l=(t=a[n])!=null?t:r;if(!l)return null;if(s===n){const u=a[c];return u?{x:0,y:n<c?u.top+u.height-(l.top+l.height):u.top-l.top,...lt}:null}const d=Vo(a,s,n);return s>n&&s<=c?{x:0,y:-l.height-d,...lt}:s<n&&s>=c?{x:0,y:l.height+d,...lt}:{x:0,y:0,...lt}};function Vo(e,t,n){const r=e[t],s=e[t-1],a=e[t+1];return r?n<t?s?r.top-(s.top+s.height):a?a.top-(r.top+r.height):0:a?a.top-(r.top+r.height):s?r.top-(s.top+s.height):0:0}const Pn="Sortable",Ln=H.createContext({activeIndex:-1,containerId:Pn,disableTransforms:!1,items:[],overIndex:-1,useDragOverlay:!1,sortedRects:[],strategy:On,disabled:{draggable:!1,droppable:!1}});function Xo(e){let{children:t,id:n,items:r,strategy:s=On,disabled:a=!1}=e;const{active:c,dragOverlay:l,droppableRects:d,over:u,measureDroppableContainers:p}=An(),f=tt(Pn,n),w=l.rect!==null,h=i.useMemo(()=>r.map(O=>typeof O=="object"&&"id"in O?O.id:O),[r]),E=c!=null,y=c?h.indexOf(c.id):-1,j=u?h.indexOf(u.id):-1,D=i.useRef(h),N=!Wo(h,D.current),S=j!==-1&&y===-1||N,I=Fo(a);be(()=>{N&&E&&p(h)},[N,h,E,p]),i.useEffect(()=>{D.current=h},[h]);const T=i.useMemo(()=>({activeIndex:y,containerId:f,disabled:I,disableTransforms:S,items:h,overIndex:j,useDragOverlay:w,sortedRects:$o(h,d),strategy:s}),[y,f,I.draggable,I.droppable,S,h,j,d,w,s]);return H.createElement(Ln.Provider,{value:T},t)}const Ho=e=>{let{id:t,items:n,activeIndex:r,overIndex:s}=e;return Yt(n,r,s).indexOf(t)},_o=e=>{let{containerId:t,isSorting:n,wasDragging:r,index:s,items:a,newIndex:c,previousItems:l,previousContainerId:d,transition:u}=e;return!u||!r||l!==a&&s===c?!1:n?!0:c!==s&&t===d},Ko={duration:200,easing:"ease"},Bn="transform",Go=Te.Transition.toString({property:Bn,duration:0,easing:"linear"}),Uo={roleDescription:"sortable"};function qo(e){let{disabled:t,index:n,node:r,rect:s}=e;const[a,c]=i.useState(null),l=i.useRef(n);return be(()=>{if(!t&&n!==l.current&&r.current){const d=s.current;if(d){const u=Le(r.current,{ignoreTransform:!0}),p={x:d.left-u.left,y:d.top-u.top,scaleX:d.width/u.width,scaleY:d.height/u.height};(p.x||p.y)&&c(p)}}n!==l.current&&(l.current=n)},[t,n,r,s]),i.useEffect(()=>{a&&c(null)},[a]),a}function Jo(e){let{animateLayoutChanges:t=_o,attributes:n,disabled:r,data:s,getNewIndex:a=Ho,id:c,strategy:l,resizeObserverConfig:d,transition:u=Ko}=e;const{items:p,containerId:f,activeIndex:w,disabled:h,disableTransforms:E,sortedRects:y,overIndex:j,useDragOverlay:D,strategy:N}=i.useContext(Ln),S=Zo(r,h),I=p.indexOf(c),T=i.useMemo(()=>({sortable:{containerId:f,index:I,items:p},...s}),[f,s,I,p]),O=i.useMemo(()=>p.slice(p.indexOf(c)),[p,c]),{rect:m,node:k,isOver:A,setNodeRef:$}=Mn({id:c,data:T,disabled:S.droppable,resizeObserverConfig:{updateMeasurementsFor:O,...d}}),{active:R,activatorEvent:V,activeNodeRect:_,attributes:v,setNodeRef:C,listeners:P,isDragging:F,over:se,setActivatorNodeRef:U,transform:ce}=ko({id:c,data:T,attributes:{...Uo,...n},disabled:S.draggable}),ae=ar($,C),K=!!R,Z=K&&!E&&it(w)&&it(j),de=!D&&F,g=de&&Z?ce:null,z=Z?g??(l??N)({rects:y,activeNodeRect:_,activeIndex:w,overIndex:j,index:I}):null,X=it(w)&&it(j)?a({id:c,items:p,activeIndex:w,overIndex:j}):I,q=R?.id,L=i.useRef({activeId:q,items:p,newIndex:X,containerId:f}),le=p!==L.current.items,te=t({active:R,containerId:f,isDragging:F,isSorting:K,id:c,index:I,items:p,newIndex:L.current.newIndex,previousItems:L.current.items,previousContainerId:L.current.containerId,transition:u,wasDragging:L.current.activeId!=null}),G=qo({disabled:!te,index:I,node:k,rect:m});return i.useEffect(()=>{K&&L.current.newIndex!==X&&(L.current.newIndex=X),f!==L.current.containerId&&(L.current.containerId=f),p!==L.current.items&&(L.current.items=p)},[K,X,f,p]),i.useEffect(()=>{if(q===L.current.activeId)return;if(q!=null&&L.current.activeId==null){L.current.activeId=q;return}const ye=setTimeout(()=>{L.current.activeId=q},50);return()=>clearTimeout(ye)},[q]),{active:R,activeIndex:w,attributes:v,data:T,rect:m,index:I,newIndex:X,items:p,isOver:A,isSorting:K,isDragging:F,listeners:P,node:k,overIndex:j,over:se,setNodeRef:ae,setActivatorNodeRef:U,setDroppableNodeRef:$,setDraggableNodeRef:C,transform:G??z,transition:B()};function B(){if(G||le&&L.current.newIndex===I)return Go;if(!(de&&!wt(V)||!u)&&(K||te))return Te.Transition.toString({...u,property:Bn})}}function Zo(e,t){var n,r;return typeof e=="boolean"?{draggable:e,droppable:!1}:{draggable:(n=e?.draggable)!=null?n:t.draggable,droppable:(r=e?.droppable)!=null?r:t.droppable}}W.Down,W.Right,W.Up,W.Left;const It=[{id:"todo",label:"To do",color:"var(--gray)",className:"todo"},{id:"doing",label:"Rozpracováno",color:"var(--blue)",className:"doing"},{id:"waiting",label:"Čekám",color:"var(--orange)",className:"wait"},{id:"done",label:"Hotovo",color:"var(--green)",className:"done"}];function $n(e){const t=cn(e.dueDate);if(!t)return null;const n=dn(),r=Math.round((t-n)/864e5);return r===0?"Dnes":r===1?"Zítra":r===-1?"Včera":r>1&&r<=7?`za ${r} d`:r<-1&&r>=-7?`před ${-r} d`:`${t.getDate()}.${t.getMonth()+1}.`}function Vt(e){const t=cn(e.dueDate);return!t||e.status==="done"?!1:t<dn()}function Tt({current:e,target:t,onClick:n,label:r}){return o.jsx("button",{className:e===t?`cur ${t==="waiting"?"wait":t}`:"",onClick:n,children:r})}function Qo({colId:e,color:t,isOver:n,children:r}){const{setNodeRef:s}=Mn({id:e});return o.jsx("div",{ref:s,className:`kcol${n?" drag-over":""}`,style:{"--col-color":t},children:r})}const ut={high:{color:"var(--prio-high)",label:"↑ Vysoká"},medium:{color:"var(--prio-med)",label:"→ Střední"},low:{color:"var(--prio-low)",label:"↓ Nízká"}};function es({t:e,tagsById:t}){const{setTaskDetail:n,updateTask:r}=Ze(),{attributes:s,listeners:a,setNodeRef:c,transform:l,transition:d,isDragging:u}=Jo({id:e.id}),p={transform:Te.Transform.toString(l),transition:d,opacity:u?.3:1,cursor:u?"grabbing":"grab",touchAction:"none"},f=e.priority?ut[e.priority]:null,w=(e.tagIds||[]).map(h=>t[h]).filter(Boolean);return o.jsxs("div",{ref:c,style:p,...s,...a,className:"kcard",onClick:()=>n(e.id),children:[o.jsx("div",{className:"kcard-t",children:e.title||"Bez názvu"}),o.jsxs("div",{className:"kcard-m",children:[f&&o.jsx("span",{className:"prio",style:{"--prio-color":f.color},children:f.label}),e.dueDate?o.jsx("span",{className:`due ${Vt(e)?"overdue":""}`,children:$n(e)}):null,w.map(h=>o.jsxs("span",{className:"tag",style:h.color?{"--tag-color":h.color,borderColor:`${h.color}55`,color:h.color}:void 0,children:[h.color&&o.jsx("span",{style:{display:"inline-block",width:5,height:5,borderRadius:"50%",background:h.color,marginRight:3,flexShrink:0}}),h.name]},h.id))]}),Array.isArray(e.subtasks)&&e.subtasks.length>0?o.jsxs("div",{className:"kcard-sub",children:["≡ ",e.subtasks.length," podúkoly"]}):null,o.jsxs("div",{className:"kcard-quick",onClick:h=>h.stopPropagation(),children:[o.jsx(Tt,{current:e.status,target:"todo",label:"To do",onClick:()=>r(e.id,{status:"todo"})}),o.jsx(Tt,{current:e.status,target:e.status==="waiting"?"waiting":"doing",label:e.status==="waiting"?"Čekám":"Doing",onClick:()=>r(e.id,{status:e.status==="doing"?"waiting":"doing"})}),o.jsx(Tt,{current:e.status,target:"done",label:"Hotovo",onClick:()=>r(e.id,{status:"done"})})]})]})}function ss(){const{projects:e,tasks:t,tags:n,notes:r,loaded:s,selProject:a,setPage:c,addTask:l,updateTask:d,reorderTasks:u,updateProject:p,deleteProject:f,addNote:w,openNote:h,canEditContent:E}=Ze(),y=bt(),j=Gn(),[D,N]=i.useState(!1),[S,I]=i.useState(""),[T,O]=i.useState(""),[m,k]=i.useState(null),[A,$]=i.useState(""),[R,V]=i.useState(""),[_,v]=i.useState(null),[C,P]=i.useState(""),[F,se]=i.useState(!1),[U,ce]=i.useState(!1),[ae,K]=i.useState(null),[Z,de]=i.useState(null),g=yr(Ut(Wt,{activationConstraint:{distance:5}}),Ut(Dn,{activationConstraint:{delay:200,tolerance:8}})),b=e.find(x=>x.id===a),z=i.useMemo(()=>b?t.filter(x=>x.projectId===b.id):[],[t,b]),X=i.useMemo(()=>Object.fromEntries((n||[]).map(x=>[x.id,x])),[n]),q=i.useMemo(()=>{const x={};return It.forEach(M=>{x[M.id]=z.filter(Y=>Y.status===M.id).sort((Y,he)=>(Y.position||0)-(he.position||0))}),x},[z]),L=i.useCallback(({active:x})=>{K(x.id)},[]),le=i.useCallback(({over:x})=>{de(M=>{const Y=x?.id??null;return M===Y?M:Y})},[]),te=i.useCallback(({active:x,over:M})=>{if(K(null),de(null),!M||x.id===M.id)return;const Y=z.find(ge=>ge.id===x.id);if(!Y)return;const he=It.find(ge=>ge.id===M.id);if(he){Y.status!==he.id&&d(Y.id,{status:he.id});return}const Q=z.find(ge=>ge.id===M.id);if(Q)if(Y.status===Q.status){const ge=q[Y.status]??[],ot=ge.findIndex(we=>we.id===x.id),st=ge.findIndex(we=>we.id===M.id);ot!==st&&u(Yt(ge,ot,st))}else d(Y.id,{status:Q.status})},[z,q,d,u]),G=ae?z.find(x=>x.id===ae)??null:null;if(!b)return o.jsx("div",{className:"content",children:o.jsx("div",{className:"ph-title",children:"Projekt nenalezen"})});const B=r.filter(x=>x.primaryProjectId===b.id),ye=z.filter(x=>x.status==="done").length,Se=z.length?Math.round(ye/z.length*100):0,rt=()=>{p(b.id,{name:S.trim()||b.name,description:T.trim(),color:m}),N(!1),y("Projekt uložen","success")},Be=(x="todo",M=A)=>{const Y=M.trim();Y&&(l({title:Y,status:x,projectId:b.id}),$(""),P(""),v(null))};return o.jsxs("div",{className:"content",children:[o.jsxs("div",{className:"ph",children:[o.jsxs("div",{children:[o.jsx("div",{className:"ph-eyebrow",style:{cursor:"pointer"},onClick:()=>c("projects"),children:"← Projekty"}),o.jsxs("h1",{className:"ph-title",style:{display:"flex",alignItems:"center",gap:20},children:[o.jsx("span",{style:{width:16,height:16,borderRadius:4,background:ct(b.id),display:"inline-block"}}),b.name,o.jsx("span",{style:{fontFamily:"var(--mono)",fontSize:11,color:ct(b.id),padding:"5px 14px",border:`1px solid ${ct(b.id)}`,borderRadius:"var(--r-pill)",textTransform:"uppercase",letterSpacing:"0.12em",fontWeight:500},children:Ve[b.status]?.label||b.status})]}),o.jsxs("div",{className:"ph-sub",children:[o.jsxs("span",{children:[z.length," úkolů"]}),o.jsx("span",{className:"dot"}),o.jsxs("span",{children:[Se,"% hotových"]}),o.jsx("span",{className:"dot"}),o.jsx("span",{children:"poslední úprava: dnes"})]})]}),o.jsxs("div",{className:"row",children:[o.jsx("button",{className:"btn",onClick:()=>{N(!0),I(b.name||""),O(b.description||""),k(b.color||null)},children:"Upravit"}),o.jsx("button",{className:"btn",onClick:()=>ce(!0),style:{borderColor:"var(--accent)",color:"var(--accent)"},children:"💬 Chat"}),o.jsxs("button",{className:"btn",onClick:()=>{const x=b.status==="archived",M=x?"active":"archived";p(b.id,{status:M}),y(x?"Projekt byl obnoven":"Projekt byl archivován","success"),c("projects")},style:{display:"inline-flex",alignItems:"center",gap:6},children:[o.jsx(re,{name:b.status==="archived"?"refresh-cw":"archive",size:13,color:"currentColor",strokeWidth:1.8}),b.status==="archived"?"Obnovit":"Archivovat"]}),o.jsx("button",{className:"btn danger",onClick:async()=>{await j("Opravdu smazat projekt? Úkoly přejdou do Inboxu.")&&(await f(b.id),c("projects"))},children:"Smazat"})]})]}),D?o.jsxs("div",{className:"quickadd",style:{borderStyle:"solid",marginBottom:12,flexDirection:"column",alignItems:"stretch",gap:12,padding:"16px 20px"},children:[o.jsxs("div",{style:{display:"flex",gap:10,width:"100%",alignItems:"center"},children:[o.jsx("span",{className:"quickadd-plus",children:"✎"}),o.jsx("input",{value:S,onChange:x=>I(x.target.value.slice(0,80)),placeholder:"Název projektu",maxLength:80,style:{flex:1}}),o.jsx("input",{value:T,onChange:x=>O(x.target.value.slice(0,300)),placeholder:"Popis projektu",maxLength:300,style:{flex:2}})]}),o.jsxs("div",{style:{display:"flex",alignItems:"center",justifyContent:"space-between",flexWrap:"wrap",gap:12},children:[o.jsxs("div",{style:{display:"flex",alignItems:"center",gap:8},children:[o.jsx("span",{style:{fontSize:13,color:"var(--text-3)",fontWeight:500},children:"Barva projektu:"}),o.jsx("div",{style:{display:"flex",gap:6},children:He.map(x=>o.jsx("span",{onClick:()=>k(x),style:{width:22,height:22,borderRadius:"50%",background:x,cursor:"pointer",display:"inline-block",border:m===x?"2px solid #ffffff":"2px solid transparent",boxShadow:m===x?"0 0 0 2px var(--accent)":"none",transition:"transform 0.15s ease"},onMouseEnter:M=>M.currentTarget.style.transform="scale(1.15)",onMouseLeave:M=>M.currentTarget.style.transform="scale(1)"},x))})]}),o.jsxs("div",{style:{display:"flex",gap:8},children:[o.jsx("button",{className:"btn primary",onClick:rt,children:"Uložit"}),o.jsx("button",{className:"btn",onClick:()=>N(!1),children:"Zrušit"})]})]})]}):null,E&&o.jsx("div",{style:{marginBottom:18},children:o.jsx(Jn,{defaultProjectId:b.id})}),o.jsxs("div",{className:"quickadd",style:{borderColor:"var(--border-soft)",background:"var(--bg-2)"},children:[o.jsx("span",{className:"quickadd-plus",style:{background:"var(--accent-soft)",color:"var(--accent)"},children:o.jsx(re,{name:"file-text",size:13,color:"currentColor",strokeWidth:1.8})}),o.jsx("input",{placeholder:`Nová poznámka k projektu ${b.name}…`,value:R,onChange:x=>V(x.target.value),onKeyDown:x=>{if(x.key==="Enter"){const M=R.trim();if(M){const Y=w({title:M,primaryProjectId:b.id});h(Y.id),V("")}}}}),o.jsx("span",{className:"quickadd-kbd",children:"Enter"})]}),s?o.jsxs(yo,{sensors:g,collisionDetection:Nr,onDragStart:L,onDragOver:le,onDragEnd:te,children:[o.jsx("div",{className:"kanban",children:It.map(x=>{const M=q[x.id]??[],Y=x.id==="done"&&!F?M.slice(0,5):M,he=Z===x.id;return o.jsxs(Qo,{colId:x.id,color:x.color,isOver:he,children:[o.jsxs("div",{className:"kcol-head",children:[o.jsx("span",{className:"kcol-name",children:x.label}),o.jsx("span",{className:"kcol-count",children:M.length}),o.jsx("span",{className:"kcol-add",onClick:()=>{v(x.id),P("")},children:o.jsx(re,{name:"plus",size:12,color:"currentColor",strokeWidth:2})})]}),o.jsx(Xo,{items:Y.map(Q=>Q.id),strategy:Yo,children:Y.map(Q=>o.jsx(es,{t:Q,tagsById:X},Q.id))}),x.id==="done"&&M.length>5?o.jsx("button",{className:"btn",style:{width:"100%",marginTop:6},onClick:()=>se(Q=>!Q),children:F?"Skrýt dokončené":`+ ${M.length-5} dalších`}):null,M.length>0&&_!==x.id?o.jsxs("button",{className:"btn",style:{width:"100%",marginTop:8,borderStyle:"dashed",borderColor:"var(--border-soft)",background:"transparent",color:"var(--text-3)",fontSize:12.5,display:"flex",alignItems:"center",justifyContent:"center",gap:6},onClick:()=>{v(x.id),P("")},children:[o.jsx(re,{name:"plus",size:12,color:"currentColor",strokeWidth:2}),"Přidat úkol"]}):null,_===x.id?o.jsx("div",{style:{marginTop:6},children:o.jsx("input",{autoFocus:!0,value:C,onChange:Q=>P(Q.target.value),onKeyDown:Q=>{Q.key==="Enter"&&Be(x.id,C),Q.key==="Escape"&&(v(null),P(""))},onBlur:()=>Be(x.id,C),placeholder:"Název úkolu… (Enter)",className:"detail-input",style:{width:"100%"}})}):null,M.length===0&&_!==x.id?o.jsx("div",{className:"kcard",style:{borderStyle:"dashed",textAlign:"center",color:"var(--text-3)",padding:"18px"},onClick:()=>{v(x.id),P("")},children:"+ Přidat úkol"}):null]},x.id)})}),o.jsx(Bo,{children:G?o.jsxs("div",{className:"kcard",style:{opacity:.92,cursor:"grabbing",boxShadow:"0 20px 48px rgba(0, 0, 0, 0.45)",pointerEvents:"none",transform:"rotate(3deg) scale(1.05)",transformOrigin:"center center",transition:"transform 0.15s ease"},children:[o.jsx("div",{className:"kcard-t",children:G.title||"Bez názvu"}),o.jsxs("div",{className:"kcard-m",children:[G.priority&&ut[G.priority]&&o.jsx("span",{className:"prio",style:{"--prio-color":ut[G.priority].color},children:ut[G.priority].label}),G.dueDate?o.jsx("span",{className:`due ${Vt(G)?"overdue":""}`,children:$n(G)}):null,(G.tagIds||[]).map(x=>X[x]).filter(Boolean).map(x=>o.jsx("span",{className:"tag",style:x.color?{"--tag-color":x.color,borderColor:`${x.color}55`,color:x.color}:void 0,children:x.name},x.id))]})]}):null})]}):o.jsx("div",{style:{display:"flex",flexDirection:"column",gap:8,marginTop:16},children:[...Array(4)].map((x,M)=>o.jsx(un,{},M))}),o.jsxs("div",{style:{marginTop:32,borderTop:"1px solid var(--border)",paddingTop:24},children:[o.jsx("div",{style:{display:"flex",alignItems:"center",gap:8,marginBottom:12},children:o.jsx("span",{style:{fontSize:15,fontWeight:700},children:"Poznámky projektu"})}),o.jsx(Un,{projectId:b.id})]}),U?o.jsx(sr,{project:b,tasks:z,notes:B,onClose:()=>ce(!1)}):null]})}function as(){const{projects:e,tasks:t,addProject:n,openProject:r,updateProject:s,isMobile:a,loaded:c}=Ze(),l=bt(),[d,u]=i.useState("active"),[p,f]=i.useState(!1),[w,h]=i.useState(!1),[E,y]=i.useState(""),[j,D]=i.useState(""),[N,S]=i.useState("active"),[I,T]=i.useState(null),O=i.useRef(null),[m,k]=i.useState("none"),[A,$]=i.useState("newest"),[R,V]=i.useState(!1),[_,v]=i.useState(!1),C=i.useRef(null),P=i.useRef(null);i.useEffect(()=>{const g=b=>{C.current&&!C.current.contains(b.target)&&V(!1),P.current&&!P.current.contains(b.target)&&v(!1)};return document.addEventListener("mousedown",g),()=>document.removeEventListener("mousedown",g)},[]);const F={none:"Bez seskupení",status:"Stavu"},se={newest:"Nejnovější",progress:"Progresu",alphabetical:"Abecedy",tasksCount:"Počtu úkolů"},U=i.useMemo(()=>{let g=[...e];return d!=="all"&&(g=g.filter(b=>b.status===d)),A==="alphabetical"?g.sort((b,z)=>b.name.localeCompare(z.name)):A==="tasksCount"?g.sort((b,z)=>{const X=t.filter(L=>L.projectId===b.id).length;return t.filter(L=>L.projectId===z.id).length-X}):A==="progress"?g.sort((b,z)=>{const X=t.filter(B=>B.projectId===b.id),q=X.filter(B=>B.status==="done").length,L=X.length?q/X.length:0,le=t.filter(B=>B.projectId===z.id),te=le.filter(B=>B.status==="done").length;return(le.length?te/le.length:0)-L}):g.sort((b,z)=>(z.createdAt||0)-(b.createdAt||0)),g},[e,d,A,t]),ce=i.useMemo(()=>{if(m!=="status")return null;const g={active:{label:"Aktivní",items:[]},idea:{label:"Nápady",items:[]},done:{label:"Hotové",items:[]},archived:{label:"Archiv",items:[]}};return U.forEach(b=>{g[b.status]&&g[b.status].items.push(b)}),Object.entries(g).filter(([,b])=>b.items.length>0)},[U,m]),ae={all:e.length,active:e.filter(g=>g.status==="active").length,idea:e.filter(g=>g.status==="idea").length,done:e.filter(g=>g.status==="done").length,archived:e.filter(g=>g.status==="archived").length},K=()=>{E.trim()&&(n({name:E.trim(),description:j.trim(),status:N,color:I}),y(""),D(""),S("active"),T(null),f(!1),l("Projekt vytvořen","success"))},Z=()=>{f(!0);const g=He[Math.floor(Math.random()*He.length)];T(g),setTimeout(()=>O.current?.focus(),40)},de=(g,b=0)=>{const z=t.filter(B=>B.projectId===g.id),X=z.filter(B=>B.status==="done").length,q=z.filter(B=>B.status==="doing").length,L=z.filter(B=>B.status==="waiting").length,le=z.filter(B=>B.status==="todo").length,te=z.length?Math.round(X/z.length*100):0,G=z.filter(B=>Vt(B)).length;return o.jsxs("div",{className:"pcard list-item-enter",style:{"--proj-color":ct(g.id),"--item-index":Math.min(b,7)},onClick:()=>r(g.id),children:[o.jsxs("div",{className:"pcard-top",children:[o.jsxs("span",{className:"pcard-stat",children:[Ve[g.status]?.label||g.status,G?` · ⚠ ${G}`:""]}),o.jsxs("div",{style:{display:"flex",alignItems:"center",gap:8},children:[o.jsx("button",{onClick:B=>{B.stopPropagation();const ye=g.status==="archived"?"active":"archived";s(g.id,{status:ye}),l(g.status==="archived"?"Projekt byl obnoven":"Projekt byl archivován","success")},title:g.status==="archived"?"Obnovit z archivu":"Archivovat projekt",style:{background:"transparent",border:"none",cursor:"pointer",padding:"4px",borderRadius:"50%",display:"inline-flex",alignItems:"center",justifyContent:"center",color:"var(--text-3)",transition:"color 0.2s, background 0.2s"},onMouseEnter:B=>{B.currentTarget.style.color="var(--accent)",B.currentTarget.style.background="var(--bg-3)"},onMouseLeave:B=>{B.currentTarget.style.color="var(--text-3)",B.currentTarget.style.background="transparent"},children:o.jsx(re,{name:g.status==="archived"?"refresh-cw":"archive",size:13,color:"currentColor",strokeWidth:1.8})}),o.jsx("span",{style:{color:"var(--text-3)"},children:"›"})]})]}),o.jsx("div",{className:"pcard-name",children:g.name}),o.jsxs("div",{className:"pcard-sub",children:[z.length," úkolů · ",X," hotových"]}),o.jsxs("div",{className:"pcard-counts",children:[le>0?o.jsxs("span",{className:"pcc todo",children:["○ ",o.jsx("span",{className:"pcc-v",children:le})]}):null,q>0?o.jsxs("span",{className:"pcc doing",children:["◐ ",o.jsx("span",{className:"pcc-v",children:q})]}):null,L>0?o.jsxs("span",{className:"pcc wait",children:["◑ ",o.jsx("span",{className:"pcc-v",children:L})]}):null,X>0?o.jsxs("span",{className:"pcc done",children:["● ",o.jsx("span",{className:"pcc-v",children:X})]}):null]}),o.jsx("div",{className:"pcard-bar",children:o.jsx("div",{className:"pcard-fill",style:{width:`${te}%`}})}),o.jsxs("div",{className:"pcard-foot",children:[o.jsx("span",{style:{fontFamily:"var(--mono)",fontSize:11,color:"var(--text-3)"},children:"progres"}),o.jsxs("span",{className:"pcard-pct",children:[te,"%"]})]})]},g.id)};return o.jsxs("div",{className:"content",children:[o.jsxs("div",{className:"ph",children:[o.jsxs("div",{children:[o.jsxs("div",{className:"ph-eyebrow",children:[e.length," projektů · ",ae.active," aktivních"]}),o.jsx("h1",{className:"ph-title",children:"Projekty"}),o.jsx("div",{className:"ph-sub",children:o.jsx("span",{children:"poslední úprava: dnes"})})]}),o.jsxs("div",{style:{display:"flex",gap:10,flexWrap:"wrap"},children:[o.jsxs("button",{className:"btn",style:{borderColor:"var(--accent)",color:"var(--accent)",display:"inline-flex",alignItems:"center",gap:6,background:"rgba(139, 92, 246, 0.06)"},onClick:()=>h(!0),children:[o.jsx(re,{name:"sparkles",size:13,color:"currentColor",strokeWidth:2}),"AI Generátor"]}),o.jsxs("button",{className:"btn primary",onClick:Z,children:[o.jsx(re,{name:"plus",size:13,color:"currentColor",strokeWidth:2})," Nový projekt"]})]})]}),o.jsxs("div",{className:"chips",style:{marginBottom:22},children:[[{id:"all",label:"Vše"},{id:"active",label:"Aktivní"},{id:"idea",label:"Nápady"},{id:"done",label:"Hotové"},{id:"archived",label:"Archiv"}].map(g=>o.jsxs("span",{className:`chip ${d===g.id?"active":""}`,onClick:()=>u(g.id),children:[g.label," ",o.jsx("span",{className:"chip-count",children:ae[g.id]})]},g.id)),!a&&o.jsxs(o.Fragment,{children:[o.jsx("span",{className:"chips-sep"}),o.jsxs("span",{style:{position:"relative"},ref:C,children:[o.jsxs("span",{className:`chip ${m!=="none"?"active":""}`,onClick:()=>V(!R),children:["Seskupit: ",F[m]," ▾"]}),R&&o.jsx("div",{className:"pop",style:{position:"absolute",top:"calc(100% + 6px)",left:0,background:"var(--bg-2)",border:"1px solid var(--border)",borderRadius:12,boxShadow:"var(--shadow)",zIndex:200,minWidth:180,padding:"6px"},children:Object.entries(F).map(([g,b])=>o.jsx("button",{onClick:()=>{k(g),V(!1)},style:{width:"100%",display:"flex",alignItems:"center",padding:"8px 12px",borderRadius:8,border:"none",background:m===g?"var(--accent-soft)":"transparent",color:m===g?"var(--accent)":"var(--text-2)",fontSize:13,fontWeight:m===g?600:400,cursor:"pointer",textAlign:"left"},onMouseEnter:z=>{m!==g&&(z.currentTarget.style.background="var(--card-h)")},onMouseLeave:z=>{m!==g&&(z.currentTarget.style.background="transparent")},children:b},g))})]}),o.jsxs("span",{style:{position:"relative"},ref:P,children:[o.jsxs("span",{className:`chip ${A!=="newest"?"active":""}`,onClick:()=>v(!_),children:["Řadit: ",se[A]," ▾"]}),_&&o.jsx("div",{className:"pop",style:{position:"absolute",top:"calc(100% + 6px)",left:0,background:"var(--bg-2)",border:"1px solid var(--border)",borderRadius:12,boxShadow:"var(--shadow)",zIndex:200,minWidth:180,padding:"6px"},children:Object.entries(se).map(([g,b])=>o.jsx("button",{onClick:()=>{$(g),v(!1)},style:{width:"100%",display:"flex",alignItems:"center",padding:"8px 12px",borderRadius:8,border:"none",background:A===g?"var(--accent-soft)":"transparent",color:A===g?"var(--accent)":"var(--text-2)",fontSize:13,fontWeight:A===g?600:400,cursor:"pointer",textAlign:"left"},onMouseEnter:z=>{A!==g&&(z.currentTarget.style.background="var(--card-h)")},onMouseLeave:z=>{A!==g&&(z.currentTarget.style.background="transparent")},children:b},g))})]})]})]}),p?o.jsxs("div",{className:"quickadd",style:{borderStyle:"solid",marginBottom:16,flexDirection:"column",alignItems:"stretch",gap:12,padding:"16px 20px"},children:[o.jsxs("div",{style:{display:"flex",gap:10,width:"100%",alignItems:"center"},children:[o.jsx("span",{className:"quickadd-plus",children:"+"}),o.jsx("input",{ref:O,value:E,onChange:g=>y(g.target.value),placeholder:"Název projektu…",style:{flex:1}}),o.jsx("input",{value:j,onChange:g=>D(g.target.value),placeholder:"Popis (volitelně)…",style:{flex:2}}),o.jsx("select",{value:N,onChange:g=>S(g.target.value),style:{background:"var(--surface)",color:"var(--text-2)",border:"1px solid var(--border-soft)",borderRadius:8,padding:"8px 10px",fontSize:12.5},children:Object.entries(Ve).map(([g,b])=>o.jsx("option",{value:g,children:b.label},g))})]}),o.jsxs("div",{style:{display:"flex",alignItems:"center",justifyContent:"space-between",flexWrap:"wrap",gap:12},children:[o.jsxs("div",{style:{display:"flex",alignItems:"center",gap:8},children:[o.jsx("span",{style:{fontSize:13,color:"var(--text-3)",fontWeight:500},children:"Barva projektu:"}),o.jsx("div",{style:{display:"flex",gap:6},children:He.map(g=>o.jsx("span",{onClick:()=>T(g),style:{width:22,height:22,borderRadius:"50%",background:g,cursor:"pointer",display:"inline-block",border:I===g?"2px solid #ffffff":"2px solid transparent",boxShadow:I===g?"0 0 0 2px var(--accent)":"none",transition:"transform 0.15s ease"},onMouseEnter:b=>b.currentTarget.style.transform="scale(1.15)",onMouseLeave:b=>b.currentTarget.style.transform="scale(1)"},g))})]}),o.jsxs("div",{style:{display:"flex",gap:8},children:[o.jsx("button",{className:"btn primary",onClick:K,children:"Vytvořit"}),o.jsx("button",{className:"btn",onClick:()=>{f(!1),T(null)},children:"Zrušit"})]})]})]}):null,c?m==="status"?o.jsxs("div",{children:[ce.map(([g,b])=>o.jsxs("div",{style:{marginBottom:32},children:[o.jsxs("div",{style:{display:"flex",alignItems:"center",gap:10,marginBottom:16},children:[o.jsx("span",{style:{width:10,height:10,borderRadius:"50%",background:Ve[g]?.color||"var(--text-3)"}}),o.jsxs("h2",{style:{fontSize:16,fontWeight:700,margin:0,color:"var(--text)"},children:[b.label," ",o.jsxs("span",{style:{fontSize:13,fontWeight:500,color:"var(--text-3)",marginLeft:6},children:["(",b.items.length,")"]})]})]}),o.jsx("div",{className:"pgrid",children:b.items.map((z,X)=>de(z,X))})]},g)),p?null:o.jsx("div",{className:"pgrid",style:{marginTop:12},children:o.jsxs("div",{className:"pcard",style:{borderStyle:"dashed",borderColor:"var(--border)",borderLeftColor:"var(--border)",display:"flex",alignItems:"center",justifyContent:"center",flexDirection:"column",color:"var(--text-3)",minHeight:180,width:"100%"},onClick:Z,children:[o.jsx(re,{name:"plus",size:14,color:"currentColor",strokeWidth:2}),o.jsx("span",{style:{marginTop:8,fontFamily:"var(--font-ui)",fontSize:17,fontWeight:600},children:"Nový projekt"})]})})]}):o.jsxs("div",{className:"pgrid",children:[U.map((g,b)=>de(g,b)),p?null:o.jsxs("div",{className:"pcard",style:{borderStyle:"dashed",borderColor:"var(--border)",borderLeftColor:"var(--border)",display:"flex",alignItems:"center",justifyContent:"center",flexDirection:"column",color:"var(--text-3)",minHeight:220},onClick:Z,children:[o.jsx(re,{name:"plus",size:14,color:"currentColor",strokeWidth:2}),o.jsx("span",{style:{marginTop:8,fontFamily:"var(--font-ui)",fontSize:19,fontWeight:600},children:"Nový projekt"})]})]}):o.jsx("div",{style:{display:"flex",flexDirection:"column",gap:10},children:[...Array(4)].map((g,b)=>o.jsx(un,{},b))}),c&&!U.length&&!p?o.jsx(Zn,{type:"projects",title:d==="all"?"Zatím žádné projekty":`Žádné projekty ve stavu „${Ve[d]?.label??d}"`,description:d==="all"?"Vytvoř svůj první projekt a začni organizovat úkoly.":"V této kategorii nejsou žádné projekty.",action:d==="all"?Z:void 0,actionLabel:"Nový projekt"}):null,w&&o.jsx(ts,{onClose:()=>h(!1)})]})}function ts({onClose:e}){const{tags:t,addProject:n,addTask:r,addTag:s,openProject:a}=Ze(),c=bt(),[l,d]=i.useState("prompt"),[u,p]=i.useState(""),[f,w]=i.useState("Analýza záměru a plánování..."),[h,E]=i.useState(""),[y,j]=i.useState(""),[D,N]=i.useState("#3b82f6"),[S,I]=i.useState([]),[T,O]=i.useState({}),[m,k]=i.useState("Gemini 2.5 Pro");i.useEffect(()=>{if(l!=="loading")return;const v=["Analyzuji váš kreativní záměr...","Sestavuji agilní fáze a milníky...","Doplňuji detailní chronologické podúkoly...","Přiřazuji optimální priority a štítky...","Dokončuji finální úpravy vašeho plánu..."];let C=0;w(v[0]);const P=setInterval(()=>{C=(C+1)%v.length,w(v[C])},2500);return()=>clearInterval(P)},[l]);const A=async()=>{if(u.trim()){d("loading");try{const{data:v,error:C}=await Je.functions.invoke("ai-project-planner",{body:{userPrompt:u,availableTags:t.map(F=>F.name)}});if(C||!v?.result)throw new Error(C?.message||v?.error||"Generování selhalo");const P=v.result;E(P.projectName||""),j(P.projectDescription||""),N(P.projectColor||"#3b82f6"),I((P.tasks||[]).map((F,se)=>({...F,id:`gen-task-${se}`,selected:!0}))),k(v.meta?.model||"Gemini 2.5 Pro"),d("preview")}catch(v){console.error(v),c(v.message||"Generování projektu selhalo","error"),d("prompt")}}},$=v=>{I(C=>C.map(P=>P.id===v?{...P,selected:!P.selected}:P))},R=v=>{O(C=>({...C,[v]:!C[v]}))},V=()=>{try{const v=n({name:h.trim()||"Bez názvu",description:y.trim(),status:"active",color:D});for(const C of S){if(!C.selected)continue;const P=[];if(Array.isArray(C.tags))for(const se of C.tags){const U=se.trim().toLowerCase();if(!U)continue;const ce=t.find(ae=>ae.name.toLowerCase()===U);if(ce)P.push(ce.id);else{const ae=["#3b82f6","#10b981","#f59e0b","#8b5cf6","#ef4444","#06b6d4","#ec4899"],K=ae[Math.floor(Math.random()*ae.length)],Z=s({name:U,color:K});P.push(Z.id)}}const F=(C.subtasks||[]).map(se=>({id:qn(),text:se,done:!1}));r({title:C.title,description:C.description,status:"todo",priority:C.priority,projectId:v.id,tagIds:P,subtasks:F})}c("Projekt a úkoly úspěšně vytvořeny s AI!","success"),a(v.id),e()}catch(v){console.error(v),c("Nepodařilo se uložit projekt","error")}},_=[{label:"🚀 Spuštění e-shopu",prompt:"Spustit nový moderní e-shop s udržitelnou módou. Zahrnout přípravu marketingu, nastavení logistiky, testování webu a spuštění."},{label:"🤝 Onboarding zaměstnance",prompt:"Vytvořit hladký onboarding plán pro nového seniorního vývojáře. Od prvního dne (hardware, účty), přes seznámení s kódem, až po samostatný úkol."},{label:"🎪 Plánování eventu",prompt:"Naplánovat firemní letní teambuilding pro 50 lidí na téma sport a grilování. Zahrnout výběr lokace, rozpočet, catering, pozvánky a program."},{label:"🎯 Marketingová kampaň",prompt:"Marketingová kampaň na sociálních sítích pro uvedení nové výběrové kávy. Cílem je zvýšit povědomí o značce, vytvořit vizuály a spustit PPC reklamy."},{label:"📱 Vývoj mobilní aplikace",prompt:"Vytvořit MVP mobilní aplikace pro sledování osobních návyků. Od wireframů, přes vývoj v React Native, integraci databáze, až po testování."}];return o.jsxs("div",{className:"ai-modal-overlay",onClick:e,children:[o.jsx("style",{dangerouslySetInnerHTML:{__html:`
        .ai-modal-overlay {
          position: fixed;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          background: rgba(15, 18, 25, 0.65);
          backdrop-filter: blur(12px);
          -webkit-backdrop-filter: blur(12px);
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 1000;
          padding: 20px;
          animation: fadeIn 0.3s ease-out;
        }

        .ai-modal-container {
          background: var(--bg-2);
          border: 1px solid var(--border);
          box-shadow: var(--shadow);
          border-radius: 20px;
          width: 100%;
          max-width: 900px;
          max-height: 90vh;
          display: flex;
          flex-direction: column;
          overflow: hidden;
          color: var(--text);
          animation: slideUp 0.35s cubic-bezier(0.16, 1, 0.3, 1);
        }

        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }

        @keyframes slideUp {
          from { transform: translateY(20px) scale(0.97); opacity: 0; }
          to { transform: translateY(0) scale(1); opacity: 1; }
        }

        .ai-modal-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 20px 24px;
          border-bottom: 1px solid var(--border-soft);
        }

        .ai-modal-title {
          font-size: 1.25rem;
          font-weight: 700;
          background: linear-gradient(135deg, #a78bfa, #f472b6);
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
          display: flex;
          align-items: center;
          gap: 8px;
        }

        .ai-modal-close {
          background: transparent;
          border: none;
          color: var(--text-3);
          cursor: pointer;
          padding: 6px;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          transition: all 0.2s;
        }

        .ai-modal-close:hover {
          background: var(--bg-3);
          color: var(--text);
        }

        .ai-modal-body {
          padding: 24px;
          overflow-y: auto;
          flex: 1;
        }

        /* Scrollbar styling */
        .ai-modal-body::-webkit-scrollbar {
          width: 6px;
        }
        .ai-modal-body::-webkit-scrollbar-track {
          background: transparent;
        }
        .ai-modal-body::-webkit-scrollbar-thumb {
          background: var(--border);
          border-radius: 3px;
        }

        /* Prompt View Styles */
        .ai-prompt-heading {
          font-size: 1.5rem;
          font-weight: 800;
          margin-bottom: 8px;
          color: var(--text);
        }

        .ai-prompt-sub {
          color: var(--text-2);
          font-size: 0.925rem;
          margin-bottom: 24px;
          line-height: 1.5;
        }

        .ai-textarea {
          width: 100%;
          min-height: 120px;
          background: var(--bg-1);
          border: 1px solid var(--border-soft);
          border-radius: 12px;
          padding: 16px;
          color: var(--text);
          font-family: inherit;
          font-size: 0.95rem;
          line-height: 1.5;
          resize: vertical;
          transition: all 0.2s;
          outline: none;
          margin-bottom: 20px;
        }

        .ai-textarea:focus {
          border-color: var(--accent);
          box-shadow: 0 0 0 3px var(--accent-soft);
          background: var(--bg-1);
        }

        .ai-presets-title {
          font-size: 0.825rem;
          font-weight: 600;
          text-transform: uppercase;
          letter-spacing: 0.05em;
          color: var(--text-3);
          margin-bottom: 12px;
        }

        .ai-presets-grid {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          margin-bottom: 32px;
        }

        .ai-preset-chip {
          background: var(--bg-3);
          border: 1px solid var(--border-soft);
          border-radius: 20px;
          padding: 8px 14px;
          font-size: 0.85rem;
          color: var(--text-2);
          cursor: pointer;
          transition: all 0.2s;
          display: flex;
          align-items: center;
          gap: 6px;
        }

        .ai-preset-chip:hover {
          background: var(--accent-soft);
          border-color: var(--accent);
          color: var(--accent);
          transform: translateY(-1px);
        }

        .ai-btn-generate {
          background: linear-gradient(135deg, #7c3aed, #db2777);
          border: none;
          color: white;
          padding: 14px 28px;
          border-radius: 12px;
          font-size: 1rem;
          font-weight: 600;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 10px;
          width: 100%;
          box-shadow: 0 8px 24px rgba(124, 58, 237, 0.25);
          transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1);
        }

        .ai-btn-generate:hover {
          transform: translateY(-2px);
          box-shadow: 0 12px 28px rgba(124, 58, 237, 0.4);
        }

        .ai-btn-generate:active {
          transform: translateY(0);
        }

        /* Loading View Styles */
        .ai-loading-container {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: 60px 0;
        }

        .ai-loading-spinner {
          width: 64px;
          height: 64px;
          border: 4px solid var(--border-soft);
          border-left-color: var(--accent);
          border-top-color: #ec4899;
          border-radius: 50%;
          animation: spin 1s linear infinite;
          margin-bottom: 32px;
        }

        @keyframes spin {
          to { transform: rotate(360deg); }
        }

        .ai-loading-text {
          font-size: 1.15rem;
          font-weight: 600;
          color: var(--text);
          margin-bottom: 12px;
          text-align: center;
          height: 24px;
          animation: pulse 1.5s infinite;
        }

        @keyframes pulse {
          0%, 100% { opacity: 0.6; }
          50% { opacity: 1; }
        }

        .ai-loading-hint {
          font-size: 0.85rem;
          color: var(--text-3);
          text-align: center;
        }

        /* Preview View Styles */
        .ai-preview-grid {
          display: grid;
          grid-template-columns: 1fr;
          gap: 24px;
        }

        @media (min-width: 768px) {
          .ai-preview-grid {
            grid-template-columns: 280px 1fr;
          }
        }

        .ai-preview-sidebar {
          border-bottom: 1px solid var(--border-soft);
          padding-bottom: 20px;
        }

        @media (min-width: 768px) {
          .ai-preview-sidebar {
            border-bottom: none;
            border-right: 1px solid var(--border-soft);
            padding-bottom: 0;
            padding-right: 24px;
          }
        }

        .ai-preview-main {
          display: flex;
          flex-direction: column;
          gap: 16px;
        }

        .ai-input-group {
          margin-bottom: 20px;
        }

        .ai-label {
          display: block;
          font-size: 0.825rem;
          font-weight: 600;
          text-transform: uppercase;
          letter-spacing: 0.05em;
          color: var(--text-2);
          margin-bottom: 8px;
        }

        .ai-input {
          width: 100%;
          background: var(--bg-1);
          border: 1px solid var(--border-soft);
          border-radius: 8px;
          padding: 10px 14px;
          color: var(--text);
          font-size: 0.925rem;
          outline: none;
          transition: all 0.2s;
        }

        .ai-input:focus {
          border-color: var(--accent);
        }

        .ai-color-picker {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          margin-top: 8px;
        }

        .ai-color-dot {
          width: 24px;
          height: 24px;
          border-radius: 50%;
          cursor: pointer;
          transition: transform 0.15s ease;
          border: 2px solid transparent;
        }

        .ai-color-dot:hover {
          transform: scale(1.15);
        }

        .ai-color-dot.active {
          border-color: var(--text);
          box-shadow: 0 0 0 2px var(--accent);
        }

        .ai-preview-card {
          background: var(--bg-3);
          border: 1px solid var(--border-soft);
          border-radius: 12px;
          padding: 16px;
          transition: all 0.2s;
        }

        .ai-preview-card:hover {
          background: var(--bg-1);
          border-color: var(--border);
        }

        .ai-preview-card-header {
          display: flex;
          align-items: flex-start;
          gap: 12px;
        }

        .ai-preview-card-checkbox {
          margin-top: 4px;
          width: 16px;
          height: 16px;
          accent-color: var(--accent);
          cursor: pointer;
        }

        .ai-preview-card-info {
          flex: 1;
        }

        .ai-preview-card-title {
          font-size: 0.975rem;
          font-weight: 600;
          color: var(--text);
          margin-bottom: 4px;
        }

        .ai-preview-card-desc {
          font-size: 0.85rem;
          color: var(--text-2);
          line-height: 1.4;
          margin-bottom: 12px;
        }

        .ai-preview-card-meta {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          align-items: center;
        }

        .ai-badge {
          font-size: 0.75rem;
          padding: 3px 8px;
          border-radius: 6px;
          font-weight: 500;
        }

        .ai-badge.prio-high {
          background: rgba(239, 68, 68, 0.12);
          color: #f87171;
          border: 1px solid rgba(239, 68, 68, 0.2);
        }

        .ai-badge.prio-medium {
          background: rgba(245, 158, 11, 0.12);
          color: #fbbf24;
          border: 1px solid rgba(245, 158, 11, 0.2);
        }

        .ai-badge.prio-low {
          background: rgba(16, 185, 129, 0.12);
          color: #34d399;
          border: 1px solid rgba(16, 185, 129, 0.2);
        }

        .ai-badge.time {
          background: var(--bg-2);
          color: var(--text-2);
          border: 1px solid var(--border-soft);
        }

        .ai-badge.tag {
          background: var(--accent-soft);
          color: var(--accent);
          border: 1px solid var(--accent);
        }

        .ai-subtasks-toggle {
          background: transparent;
          border: none;
          color: var(--text-2);
          font-size: 0.8rem;
          font-weight: 500;
          cursor: pointer;
          padding: 0;
          display: inline-flex;
          align-items: center;
          gap: 4px;
          margin-top: 12px;
        }

        .ai-subtasks-toggle:hover {
          color: var(--text);
        }

        .ai-preview-subtasks-list {
          margin-top: 8px;
          padding-left: 16px;
          border-left: 1px solid var(--border-soft);
          display: flex;
          flex-direction: column;
          gap: 6px;
        }

        .ai-preview-subtask-item {
          font-size: 0.825rem;
          color: var(--text-2);
          display: flex;
          align-items: center;
          gap: 8px;
        }

        .ai-preview-subtask-bullet {
          width: 4px;
          height: 4px;
          background: var(--accent);
          border-radius: 50%;
        }

        .ai-modal-footer {
          display: flex;
          align-items: center;
          justify-content: flex-end;
          gap: 12px;
          padding: 20px 24px;
          border-top: 1px solid var(--border-soft);
        }

        .ai-btn-secondary {
          background: var(--bg-3);
          border: 1px solid var(--border-soft);
          color: var(--text-2);
          padding: 10px 18px;
          border-radius: 8px;
          font-size: 0.9rem;
          font-weight: 500;
          cursor: pointer;
          transition: all 0.2s;
        }

        .ai-btn-secondary:hover {
          background: var(--bg-1);
          color: var(--text);
        }

        .ai-btn-primary {
          background: linear-gradient(135deg, #8b5cf6, #ec4899);
          border: none;
          color: white;
          padding: 10px 20px;
          border-radius: 8px;
          font-size: 0.9rem;
          font-weight: 600;
          cursor: pointer;
          box-shadow: 0 4px 12px rgba(139, 92, 246, 0.15);
          transition: all 0.2s;
          display: flex;
          align-items: center;
          gap: 8px;
        }

        .ai-btn-primary:hover {
          transform: translateY(-1px);
          box-shadow: 0 6px 16px rgba(139, 92, 246, 0.3);
        }
      `}}),o.jsxs("div",{className:"ai-modal-container",onClick:v=>v.stopPropagation(),children:[o.jsxs("div",{className:"ai-modal-header",children:[o.jsxs("div",{className:"ai-modal-title",children:[o.jsx(re,{name:"sparkles",size:18,color:"currentColor",strokeWidth:2.5}),o.jsx("span",{children:"AI Projektový Plánovač"})]}),o.jsx("button",{className:"ai-modal-close",onClick:e,children:o.jsx(re,{name:"x",size:16,color:"currentColor",strokeWidth:2.5})})]}),o.jsxs("div",{className:"ai-modal-body",children:[l==="prompt"&&o.jsxs("div",{children:[o.jsx("h2",{className:"ai-prompt-heading",children:"Navrhněte nový projekt s AI"}),o.jsx("p",{className:"ai-prompt-sub",children:"Napište jakýkoliv záměr a umělá inteligence Zentero navrhne kompletní strukturovaný projekt, barvu, akční úkoly s prioritami, časovými odhady a chronologickými podúkoly."}),o.jsx("textarea",{className:"ai-textarea",placeholder:"Např.: Přestěhovat firmu do nových kanceláří do konce měsíce...",value:u,onChange:v=>p(v.target.value)}),o.jsx("div",{className:"ai-presets-title",children:"Nebo začněte z rychlé šablony:"}),o.jsx("div",{className:"ai-presets-grid",children:_.map((v,C)=>o.jsx("button",{className:"ai-preset-chip",onClick:()=>p(v.prompt),children:v.label},C))}),o.jsxs("button",{className:"ai-btn-generate",onClick:A,disabled:!u.trim(),style:{opacity:u.trim()?1:.6,cursor:u.trim()?"pointer":"not-allowed"},children:[o.jsx(re,{name:"sparkles",size:16,color:"currentColor",strokeWidth:2}),o.jsx("span",{children:"Generovat projekt s AI"})]})]}),l==="loading"&&o.jsxs("div",{className:"ai-loading-container",children:[o.jsx("div",{className:"ai-loading-spinner"}),o.jsx("div",{className:"ai-loading-text",children:f}),o.jsx("div",{className:"ai-loading-hint",children:"Tento proces obvykle trvá 5 až 10 sekund."})]}),l==="preview"&&o.jsxs("div",{className:"ai-preview-grid",children:[o.jsxs("div",{className:"ai-preview-sidebar",children:[o.jsx("h3",{style:{fontSize:15,fontWeight:700,marginBottom:16,color:"var(--text)"},children:"Nastavení projektu"}),o.jsxs("div",{className:"ai-input-group",children:[o.jsx("label",{className:"ai-label",children:"Název projektu"}),o.jsx("input",{className:"ai-input",value:h,onChange:v=>E(v.target.value.slice(0,80)),maxLength:80})]}),o.jsxs("div",{className:"ai-input-group",children:[o.jsx("label",{className:"ai-label",children:"Popis projektu"}),o.jsx("textarea",{className:"ai-input",style:{minHeight:80,resize:"none"},value:y,onChange:v=>j(v.target.value)})]}),o.jsxs("div",{className:"ai-input-group",children:[o.jsx("label",{className:"ai-label",children:"Zvolit barvu"}),o.jsx("div",{className:"ai-color-picker",children:He.map(v=>o.jsx("span",{className:`ai-color-dot ${D===v?"active":""}`,style:{background:v},onClick:()=>N(v)},v))})]})]}),o.jsxs("div",{className:"ai-preview-main",children:[o.jsxs("div",{style:{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:4},children:[o.jsxs("h3",{style:{fontSize:15,fontWeight:700,color:"var(--text)",margin:0},children:["Navržený plán úkolů (",S.filter(v=>v.selected).length,")"]}),o.jsxs("span",{style:{fontSize:12,color:"var(--text-3)"},children:["Generováno pomocí ",m]})]}),o.jsx("div",{style:{display:"flex",flexDirection:"column",gap:12,maxHeight:"50vh",overflowY:"auto",paddingRight:"4px"},children:S.map(v=>{const C=!!T[v.id];return o.jsxs("div",{className:"ai-preview-card",style:{opacity:v.selected?1:.5},children:[o.jsxs("div",{className:"ai-preview-card-header",children:[o.jsx("input",{type:"checkbox",className:"ai-preview-card-checkbox",checked:v.selected,onChange:()=>$(v.id)}),o.jsxs("div",{className:"ai-preview-card-info",onClick:()=>$(v.id),style:{cursor:"pointer"},children:[o.jsx("div",{className:"ai-preview-card-title",children:v.title}),o.jsx("div",{className:"ai-preview-card-desc",children:v.description}),o.jsxs("div",{className:"ai-preview-card-meta",children:[o.jsx("span",{className:`ai-badge prio-${v.priority}`,children:v.priority==="high"?"↑ Vysoká":v.priority==="medium"?"→ Střední":"↓ Nízká"}),o.jsxs("span",{className:"ai-badge time",children:["⏱ ",v.timeEstimate]}),(v.tags||[]).map((P,F)=>o.jsxs("span",{className:"ai-badge tag",children:["#",P]},F))]})]})]}),v.subtasks&&v.subtasks.length>0&&o.jsxs("div",{children:[o.jsxs("button",{className:"ai-subtasks-toggle",onClick:P=>{P.stopPropagation(),R(v.id)},children:[o.jsx("span",{children:C?"Skrýt podúkoly":`Zobrazit podúkoly (${v.subtasks.length})`}),o.jsx("span",{children:C?"▴":"▾"})]}),C&&o.jsx("div",{className:"ai-preview-subtasks-list",children:v.subtasks.map((P,F)=>o.jsxs("div",{className:"ai-preview-subtask-item",children:[o.jsx("div",{className:"ai-preview-subtask-bullet"}),o.jsx("span",{children:P})]},F))})]})]},v.id)})})]})]})]}),o.jsx("div",{className:"ai-modal-footer",children:l==="preview"?o.jsxs(o.Fragment,{children:[o.jsx("button",{className:"ai-btn-secondary",onClick:()=>d("prompt"),children:"Zpět / Znovu"}),o.jsxs("button",{className:"ai-btn-primary",onClick:V,children:[o.jsx(re,{name:"check",size:15,color:"currentColor",strokeWidth:2.5}),o.jsx("span",{children:"Vytvořit projekt s AI"})]})]}):o.jsx("button",{className:"ai-btn-secondary",onClick:e,disabled:l==="loading",children:"Zavřít"})})]})]})}export{ss as ProjectDetailPage,as as default};
