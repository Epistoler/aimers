/* AIMERS declarative Lesson Engine v1. No generated JavaScript, HTML, URLs or eval. */
(function(root){
"use strict";
const VERSION=1, PHASES=["Engage","Explore","Explain","Elaborate","Evaluate"];
const SUBJECT=root.AimersSubjectTools;
if(!SUBJECT)throw Error("Load subject-tools.js before engine.js.");
const TYPES=["text","choice","numeric","reveal","order","equation","graph","timeline","scene",...SUBJECT.types];
const MASS={H:1,He:4,Li:7,Be:9,B:11,C:12,N:14,O:16,F:19,Ne:20,Na:23,Mg:24,Al:27,Si:28,P:31,S:32,Cl:35.5,Ar:40,K:39,Ca:40,Cr:52,Mn:55,Fe:56,Co:59,Ni:59,Cu:63.5,Zn:65,Br:80,Ag:108,Sn:119,I:127,Ba:137,Au:197,Hg:201,Pb:207};
function parseFormula(f){
 if(typeof f!=="string"||!f||f.length>80)throw Error("Invalid chemical formula.");
 let i=0;
 function group(depth){
  if(depth>6)throw Error("Formula nesting too deep.");
  const counts={};
  while(i<f.length&&f[i]!==")"){
   let part;
   if(f[i]==="("){i++;part=group(depth+1);if(f[i]!==")")throw Error("Unclosed group.");i++;}
   else {const m=/^[A-Z][a-z]?/.exec(f.slice(i));if(!m||!Object.prototype.hasOwnProperty.call(MASS,m[0]))throw Error("Unsupported element in "+f);i+=m[0].length;part={[m[0]]:1};}
   const n=/^\d+/.exec(f.slice(i));let k=1;if(n){i+=n[0].length;k=Number(n[0]);if(k<1||k>100||/^0/.test(n[0]))throw Error("Invalid subscript.");}
   for(const e of Object.keys(part)){counts[e]=(counts[e]||0)+part[e]*k;if(counts[e]>1000)throw Error("Too many atoms in formula.");}
  }
  if(!Object.keys(counts).length)throw Error("Empty formula group.");return counts;
 }
 const result=group(0);if(i!==f.length)throw Error("Unexpected closing group.");return result;
}
function equationState(left,right,co){
 if(!Array.isArray(co)||co.length!==left.length+right.length)throw Error("Coefficient count does not match the equation.");
 const a={},b={};const add=(target,form,n)=>{for(const [e,k] of Object.entries(parseFormula(form)))target[e]=(target[e]||0)+n*k;};
 [...left,...right].forEach((f,i)=>{if(!Number.isInteger(co[i])||co[i]<1||co[i]>20)throw Error("Invalid coefficient.");add(i<left.length?a:b,f,co[i])});
 const elements=[...new Set([...Object.keys(a),...Object.keys(b)])];const mass=o=>Object.entries(o).reduce((n,[e,k])=>n+MASS[e]*k,0);
 const gcd=(a,b)=>b?gcd(b,a%b):a;const balanced=elements.every(e=>(a[e]||0)===(b[e]||0));
 return {left:a,right:b,elements,massLeft:mass(a),massRight:mass(b),balanced,simplest:balanced&&co.reduce(gcd,0)===1};
}
function validate(doc){
 const errors=[],bad=(p,m)=>errors.push(p+": "+m),obj=x=>x!==null&&typeof x==="object"&&!Array.isArray(x),str=(x,n=500)=>typeof x==="string"&&x.trim().length>0&&x.length<=n,finite=(x,min=-100000,max=100000)=>typeof x==="number"&&Number.isFinite(x)&&x>=min&&x<=max,integer=(x,min,max)=>Number.isInteger(x)&&x>=min&&x<=max,arr=(x,min,max)=>Array.isArray(x)&&x.length>=min&&x.length<=max,id=x=>typeof x==="string"&&/^[a-z][a-z0-9_]{0,39}$/.test(x),color=x=>typeof x==="string"&&/^(#[0-9a-f]{3}([0-9a-f]{3})?|none)$/i.test(x);
 const textList=(x,min,max)=>arr(x,min,max)&&x.every(v=>str(v,300))&&new Set(x).size===x.length;
 const bounds=x=>arr(x,2,2)&&x.every(v=>finite(v,-10000,10000))&&x[0]<x[1];
 const slider=x=>obj(x)&&finite(x.min,-100,100)&&finite(x.max,-100,100)&&x.min<x.max&&finite(x.step,.001,100)&&x.step<=x.max-x.min&&str(x.label,80);
 const validNumeric=(v,vars)=>finite(v)||obj(v)&&vars.has(v.var)&&(v.scale===undefined||finite(v.scale,-1000,1000))&&(v.offset===undefined||finite(v.offset,-100000,100000));
 function condition(c,vars){return obj(c)&&vars.has(c.var)&&["eq","gte","lte"].includes(c.op)&&finite(c.value)}
 function component(c,p){
  if(!obj(c)||!TYPES.includes(c.type)){bad(p,"Unknown component type.");return}
  if(c.required!==undefined&&typeof c.required!=="boolean")bad(p,"required must be boolean.");
  if(c.label!==undefined&&!str(c.label,150))bad(p,"Invalid label.");
  if(c.required&&["text","graph","timeline"].includes(c.type))bad(p,"This component cannot be a completion gate.");
  if(SUBJECT.types.includes(c.type)){SUBJECT.validate(c).forEach(m=>bad(p,m));return}
  switch(c.type){
  case "text":if(!str(c.text,1600))bad(p,"Text required.");break;
  case "choice":if(!str(c.question,500)||!textList(c.options,2,6)||!integer(c.answer,0,(c.options?.length||0)-1)||!str(c.feedback,600))bad(p,"Question, unique options, zero-based answer and feedback required.");break;
  case "numeric":if(!str(c.question,500)||!finite(c.answer,-1e9,1e9)||!finite(c.tolerance,0,1e6)||!str(c.feedback,600)||(c.unit!==undefined&&!str(c.unit,40)))bad(p,"Invalid numeric question.");break;
  case "reveal":if(!str(c.prompt,300)||!str(c.text,1600))bad(p,"Prompt and reveal text required.");break;
  case "order":if(!str(c.question,500)||!textList(c.items,3,10)||!str(c.feedback,600))bad(p,"Supply unique items in correct order.");break;
  case "equation":
   if(!arr(c.reactants,1,5)||!arr(c.products,1,5)){bad(p,"Equation needs both sides.");break}
   try{[...c.reactants,...c.products].forEach(parseFormula);if(!arr(c.solution,c.reactants.length+c.products.length,c.reactants.length+c.products.length)||!equationState(c.reactants,c.products,c.solution).simplest)bad(p,"Supply a balanced simplest integer solution.");if(c.initial!==undefined&&(!arr(c.initial,c.solution.length,c.solution.length)||!c.initial.every(x=>integer(x,1,20))))bad(p,"Invalid initial coefficients.");if(equationState(c.reactants,c.products,c.initial||[...c.reactants,...c.products].map(()=>1)).simplest)bad(p,"Initial coefficients must require work.");}catch(e){bad(p,e.message)}
   if(c.views!==undefined&&(!arr(c.views,1,2)||!c.views.every(x=>["atoms","mass"].includes(x))||new Set(c.views).size!==c.views.length))bad(p,"views must be atoms and/or mass.");
   break;
  case "graph":
   if(!bounds(c.xRange)||!bounds(c.yRange)||!arr(c.series,1,4)){bad(p,"Graph needs x/y ranges and series.");break}
   c.series.forEach((s,j)=>{if(!obj(s)||!str(s.label,80)||!color(s.color)||(!Array.isArray(s.coefficients)&&!Array.isArray(s.points))||(s.coefficients!==undefined&&s.points!==undefined)){bad(p+".series["+j+"]","Use polynomial coefficients OR points.");return}if(s.coefficients!==undefined&&(!arr(s.coefficients,1,6)||!s.coefficients.every(x=>finite(x,-1000,1000))))bad(p,"Invalid polynomial.");if(s.points!==undefined&&(!arr(s.points,2,100)||!s.points.every(x=>arr(x,2,2)&&x.every(v=>finite(v,-100000,100000)))))bad(p,"Invalid graph points.");});
   if(c.control!==undefined&&(!slider(c.control)||!integer(c.control.series,0,c.series.length-1)||!Array.isArray(c.series[c.control.series]?.coefficients)||!integer(c.control.coefficient,0,(c.series[c.control.series]?.coefficients?.length||0)-1)||c.series[c.control.series].coefficients[c.control.coefficient]<c.control.min||c.series[c.control.series].coefficients[c.control.coefficient]>c.control.max))bad(p,"Invalid graph coefficient slider.");
   break;
  case "timeline":if(!arr(c.events,2,20)||!c.events.every(e=>obj(e)&&str(e.date,80)&&str(e.title,150)&&str(e.detail,500)))bad(p,"Timeline needs ordered date/title/detail events.");break;
  case "scene":{
   if(c.characters!==undefined&&(!arr(c.characters,1,12)||c.characters.some(x=>!obj(x)||SUBJECT.validate({...x,type:"character",required:false}).length)))bad(p,"Invalid embedded scene characters.");
   if(!arr(c.shapes,1,60)){bad(p,"Scene needs 1–60 shapes.");break}
   const vars=new Set();
   if(c.variables!==undefined&&(!obj(c.variables)||Object.keys(c.variables).length>20))bad(p,"Invalid scene variables.");
   else for(const [k,v] of Object.entries(c.variables||{})){if(!id(k)||!finite(v))bad(p,"Invalid scene variable.");else vars.add(k);}
   const shapeTypes=["circle","rect","line","path","text","arrow"];
   const attrs={circle:["cx","cy","r"],rect:["x","y","width","height"],line:["x1","y1","x2","y2"],arrow:["x1","y1","x2","y2"],text:["x","y"],path:[]};
   c.shapes.forEach((s,j)=>{let q=p+".shapes["+j+"]";if(!obj(s)||!shapeTypes.includes(s.shape)){bad(q,"Unknown shape.");return}for(const k of attrs[s.shape])if(!validNumeric(s[k],vars))bad(q,"Invalid "+k);if(s.shape==="path"&&(!str(s.d,3000)||!/^[MmLlHhVvCcSsQqTtAaZz0-9eE.,+\s-]+$/.test(s.d)))bad(q,"Invalid SVG path.");if(s.shape==="text"&&!str(s.text,200))bad(q,"Text missing.");for(const k of ["fill","stroke"])if(s[k]!==undefined&&!color(s[k]))bad(q,"Invalid color.");for(const k of ["opacity","strokeWidth","fontSize","rotation"])if(s[k]!==undefined&&!validNumeric(s[k],vars))bad(q,"Invalid "+k);if(s.visibleWhen!==undefined&&!condition(s.visibleWhen,vars))bad(q,"Invalid visibility condition.");if(s.motion!==undefined&&(!obj(s.motion)||!finite(s.motion.dx,-600,600)||!finite(s.motion.dy,-340,340)||!finite(s.motion.ms,100,20000)))bad(q,"Invalid motion.");});
   if(c.controls!==undefined&&(!arr(c.controls,1,12)||!c.controls.every(x=>obj(x)&&vars.has(x.var)&&str(x.label,80)&&(x.kind==="slider"&&slider(x)||x.kind==="button"&&["set","add"].includes(x.action)&&finite(x.value,-10000,10000))&&(x.enabledWhen===undefined||condition(x.enabledWhen,vars)))))bad(p,"Invalid scene controls.");
   if(Array.isArray(c.controls))for(const k of c.controls){if(k?.kind==="slider"&&vars.has(k.var)&&slider(k)&&(c.variables[k.var]<k.min||c.variables[k.var]>k.max))bad(p,"Scene slider initial value must be within its bounds.");}
   if(c.completeWhen!==undefined&&!condition(c.completeWhen,vars))bad(p,"Invalid completion condition.");
   if(c.required&&(!c.completeWhen||!Array.isArray(c.controls)||!c.controls.length))bad(p,"Required scene needs controls and a completion condition.");
   if(c.required&&condition(c.completeWhen,vars)){const k=c.completeWhen,v=c.variables[k.var];if(k.op==="eq"?v===k.value:k.op==="gte"?v>=k.value:v<=k.value)bad(p,"Completion condition must not already be met.");}break;
  }}
 }
 if(!obj(doc)){return ["Lesson must be a JSON object."]}
 let size;try{size=JSON.stringify(doc).length}catch{return ["Lesson is not serializable."]}if(size>500000)return ["Lesson exceeds 500 KB."];
 if(doc.version!==VERSION)bad("version","Expected 1.");if(!str(doc.title,150))bad("title","Required.");if(!str(doc.concept,120))bad("concept","Required (max 120 characters).");
 if(!arr(doc.slides,1,80)){bad("slides","Expected 1–80 slides.");return errors;}
 let last=-1;const seen=new Set();
 doc.slides.forEach((s,i)=>{const p="slides["+i+"]";if(!obj(s)){bad(p,"Expected object.");return}const phase=PHASES.indexOf(s.phase);if(phase<0||phase<last)bad(p,"Use ordered 5E phases.");else{last=phase;seen.add(phase)}if(!str(s.title,170))bad(p,"Title required.");if(s.body!==undefined&&(typeof s.body!=="string"||s.body.length>900||s.body.trim().split(/\s+/).length>80))bad(p,"Body maximum 80 words.");if(!arr(s.components,0,12))bad(p,"Maximum 12 components.");else s.components.forEach((c,j)=>component(c,p+".components["+j+"]"));});
 if(seen.size!==5)bad("slides","Include all five 5E phases.");if(Array.isArray(doc.slides[0]?.components)&&!doc.slides[0].components.some(c=>c?.type==="choice"||c?.type==="numeric"))bad("slides[0]","Begin with a prediction question.");
 if(!doc.slides.some(s=>s?.phase==="Evaluate"&&Array.isArray(s.components)&&s.components.some(c=>["choice","numeric","order","equation"].includes(c?.type)&&c.required!==false)))bad("slides","Evaluate needs a gated assessment.");
 return errors.slice(0,100);
}
function compile(doc,options={}){
 const errors=validate(doc);if(errors.length)throw Error(errors.join("\n"));
 const esc=s=>String(s??"").replace(/[&<>"']/g,x=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[x]));
 const payload=JSON.stringify(doc).replace(/[<>&\u2028\u2029]/g,c=>"\\u"+c.charCodeAt(0).toString(16).padStart(4,"0"));
 const css=STYLE+SUBJECT.css, start=Number.isInteger(options.startSlide)?Math.max(0,Math.min(doc.slides.length-1,options.startSlide)):0;
 const slides=doc.slides.map((s,i)=>'<section class="slide'+(i===start?' on':'')+'" data-i="'+i+'"><div class="phase">'+esc(s.phase)+'</div><h1>'+esc(s.title)+'</h1><p class="body">'+esc(s.body||"")+'</p><div class="components"></div></section>').join("");
 return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data:; connect-src \'none\'; form-action \'none\'; base-uri \'none\'"><title>'+esc(doc.title)+'</title><style>'+css+'</style></head><body><canvas id="ambient" aria-hidden="true"></canvas><div id="progress"><i></i></div><main>'+slides+'</main><footer><button id="back">Back</button><span id="counter" role="status"></span><button id="next">Next</button><button id="sound" aria-pressed="false">Sound off</button><button id="music" aria-pressed="false">Music off</button></footer><div id="result" role="status" hidden></div><script type="application/json" id="aimers-lesson-data">'+payload+'</script><script>const MASS='+JSON.stringify(MASS)+';const START_SLIDE='+start+';'+parseFormula.toString()+';'+equationState.toString()+';const SUBJECT=('+SUBJECT.factory.toString()+')();('+runtime.toString()+')();</script></body></html>';
}
// Chat widgets are validated by the very same component contract as lessons.
// The synthetic 5E wrapper is internal and never shown to the student.
function widgetDocument(component){
 const q={type:"choice",question:"Internal validation",options:["A","B"],answer:0,feedback:"Internal",required:true};
 return {version:VERSION,title:"Interactive explanation",concept:"AI demonstration",slides:PHASES.map((phase,i)=>({phase,title:i===2?"Interactive explanation":"Internal",components:i===2?[{...component,required:false}]:i===0||i===4?[q]:[]}))};
}
function validateWidget(component){
 if(!component||typeof component!=="object"||Array.isArray(component))return ["Component must be an object."];
 let raw;try{raw=JSON.stringify(component)}catch{return ["Invalid component."]}
 if(raw.length>45000)return ["Visual exceeds 45 KB."];
 return validate(widgetDocument(component));
}
function compileWidget(component){
 const errs=validateWidget(component);if(errs.length)throw Error(errs.join(" · "));
 // Render only the chosen slide, suppress lesson UI and tracking. CSP remains in force.
 const html=compile(widgetDocument(component),{startSlide:2});
 return html.replace("</style>","#ambient,#progress,footer,#result,.phase,.slide h1,.slide .body{display:none!important}main{min-height:0;padding:14px 10px}.slide{gap:0}.components{width:100%}body{font-size:16px}.slide:not([data-i='2']){display:none!important}</style>").replace("</body>",'<script>(function(){function size(){parent.postMessage({type:"aimers:widget_size",height:Math.ceil(document.querySelector("main").getBoundingClientRect().height)+8},"*")}if(typeof ResizeObserver==="function")new ResizeObserver(size).observe(document.querySelector("main"));addEventListener("load",size);size()})();</script></body>');
}

function extract(html){
 if(typeof html!=="string")return null;
 const m=/<script type="application\/json" id="aimers-lesson-data">([\s\S]*?)<\/script>/i.exec(html);
 if(!m)return null;
 const doc=JSON.parse(m[1]);const errors=validate(doc);if(errors.length)throw Error(errors.join("\n"));return doc;
}
const STYLE=':root{color-scheme:dark;--bg:#0a0d12;--ink:#ece7dc;--mut:#a2a9b5;--line:#454953;--amber:#f2b35c;--teal:#6fd0c0;--coral:#ef7d6b;--good:#8fd49b}*{box-sizing:border-box}html,body{margin:0;min-height:100%;background:var(--bg);color:var(--ink)}body{font:300 17px/1.45 Georgia,serif}#ambient{position:fixed;inset:0;width:100%;height:100%;pointer-events:none;opacity:.55}#progress{position:fixed;top:0;left:0;right:0;height:3px;z-index:4;background:#24262b}#progress i{display:block;height:100%;background:var(--amber);transition:width .3s}main{position:relative;display:grid;place-items:center;min-height:calc(100dvh - 84px);padding:30px 16px 18px}.slide{display:none;flex-direction:column;align-items:center;text-align:center;gap:16px;max-width:880px;width:100%}.slide.on{display:flex;animation:rise .35s ease both}.phase{font:500 .75rem ui-monospace,monospace;letter-spacing:.18em;text-transform:uppercase;color:var(--mut)}h1{margin:0;max-width:30ch;font-size:clamp(1.75rem,5vw,3.4rem);font-weight:400;line-height:1.16;text-wrap:balance}.body{max-width:55ch;color:var(--mut);margin:0;white-space:pre-line}.body:empty{display:none}.components{display:grid;gap:16px;width:min(780px,100%)}.component{display:flex;flex-direction:column;align-items:center;gap:10px;min-width:0}.component p{margin:0;max-width:62ch;white-space:pre-line}.label{font:500 .78rem ui-monospace,monospace;color:var(--mut);letter-spacing:.08em}button,input{font:inherit;color:inherit}button{background:transparent;border:1px solid var(--line);border-radius:24px;min-height:44px;padding:8px 16px;cursor:pointer}button:hover:not(:disabled){border-color:var(--amber)}button:disabled{opacity:.6;cursor:default}:focus-visible{outline:2px solid var(--amber);outline-offset:3px}input[type=number]{max-width:160px;border:1px solid var(--line);background:transparent;border-radius:8px;padding:8px}input[type=range]{accent-color:var(--amber);max-width:240px;width:100%}.options,.eq,.controls{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:9px}.right{border-color:var(--good);color:var(--good)}.wrong{border-color:var(--coral);color:var(--coral)}.feedback{color:var(--amber)}.species{display:inline-flex;align-items:center;gap:6px;font:400 clamp(1rem,3.3vw,1.55rem) ui-monospace,monospace}.species button{min-width:36px;min-height:36px;padding:4px}.coeff{color:var(--amber)}.labviews{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:14px;width:100%}.atoms{border-collapse:collapse;font:400 .82rem ui-monospace,monospace}.atoms th,.atoms td{padding:4px 8px}.dot{display:inline-block;width:9px;height:9px;border-radius:50%;margin:2px;vertical-align:middle}.labsvg,.graph,.scene{width:min(100%,600px);height:auto;overflow:hidden}.labsvg{width:min(320px,100%)}.timeline{display:grid;gap:10px;max-width:570px;width:100%;text-align:left}.timeline details{border-left:2px solid var(--teal);padding:8px 12px}.timeline summary{cursor:pointer;color:var(--amber)}.timeline p{color:var(--mut);margin-top:6px}.orderlist{text-align:left;color:var(--teal);margin:0}footer{position:relative;display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:8px;padding:8px 12px 16px}footer #counter{font:12px ui-monospace,monospace;color:var(--mut)}footer #next{border-color:var(--amber);color:var(--amber)}footer #sound,footer #music{font-size:12px;min-height:36px}#result{position:relative;padding:12px;text-align:center;color:var(--good)}[hidden]{display:none!important}@keyframes rise{from{opacity:0;transform:translateY(9px)}to{opacity:1;transform:none}}@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}';
function runtime(){
 "use strict";
 const doc=JSON.parse(document.getElementById("aimers-lesson-data").textContent),slides=[...document.querySelectorAll("section.slide")],NS="http://www.w3.org/2000/svg",reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
 const $=id=>document.getElementById(id), el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n}, svg=(tag,attrs={})=>{const n=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));return n};
 const btn=(text,fn)=>{const n=el("button","",text);n.type="button";n.addEventListener("click",fn);return n};
 const gates=doc.slides.map(()=>new Map()),scores=new Map();let current=START_SLIDE,finished=false,sound=false,music=false,audio=null,pad=null;
 function context(){if(!audio)audio=new (window.AudioContext||window.webkitAudioContext)();if(audio.state==="suspended")audio.resume().catch(()=>{});return audio}
 function tone(ok){if(!sound)return;try{const a=context(),o=a.createOscillator(),g=a.createGain();o.type="sine";o.frequency.value=ok?660:190;g.gain.setValueAtTime(.055,a.currentTime);g.gain.exponentialRampToValueAtTime(.0001,a.currentTime+.25);o.connect(g);g.connect(a.destination);o.start();o.stop(a.currentTime+.26)}catch{}}
 function stopPad(){if(!pad)return;for(const o of pad.osc)try{o.stop()}catch{}pad.gain.disconnect();pad=null;}
 function startPad(){if(!music||pad||document.hidden)return;try{const a=context(),gain=a.createGain();gain.gain.value=.018;gain.connect(a.destination);const osc=[146.83,220,293.66].map(f=>{const o=a.createOscillator();o.type="sine";o.frequency.value=f;o.connect(gain);o.start();return o});pad={osc,gain}}catch{}}
 $("sound").onclick=()=>{sound=!sound;$("sound").textContent=sound?"Sound on":"Sound off";$("sound").setAttribute("aria-pressed",String(sound));tone(true)};
 $("music").onclick=()=>{music=!music;$("music").textContent=music?"Music on":"Music off";$("music").setAttribute("aria-pressed",String(music));if(music)startPad();else stopPad()};
 document.addEventListener("visibilitychange",()=>document.hidden?stopPad():startPad());addEventListener("pagehide",stopPad);
 const canvas=$("ambient"),cx=canvas.getContext("2d");let w=0,h=0,frame=0;
 const dots=Array.from({length:32},(_,i)=>({x:((i*137)%997)/997,y:((i*79)%991)/991,r:1+(i%3)*.35}));
 function paint(t){if(!cx)return;cx.clearRect(0,0,w,h);const g=cx.createRadialGradient(w*.5,h*.5,0,w*.5,h*.5,Math.max(w,h)*.7);g.addColorStop(0,"rgba(242,179,92,.08)");g.addColorStop(1,"rgba(0,0,0,0)");cx.fillStyle=g;cx.fillRect(0,0,w,h);cx.fillStyle="#f2dcb0";for(const p of dots){cx.globalAlpha=.18+.12*Math.sin(t/1900+p.x*10);cx.beginPath();cx.arc(p.x*w,(p.y*h-(reduced?0:t*.006)%h+h)%h,p.r,0,Math.PI*2);cx.fill()}cx.globalAlpha=1;if(!reduced&&!document.hidden)frame=requestAnimationFrame(paint)}
 function resize(){cancelAnimationFrame(frame);const d=Math.min(devicePixelRatio||1,2);w=innerWidth;h=innerHeight;canvas.width=w*d;canvas.height=h*d;if(cx){cx.setTransform(d,0,0,d,0,0);paint(0)}}addEventListener("resize",resize);document.addEventListener("visibilitychange",()=>{cancelAnimationFrame(frame);if(!document.hidden)paint(0)});resize();
 function sync(){slides.forEach((s,i)=>s.classList.toggle("on",i===current));$("counter").textContent=(current+1)+" / "+slides.length;$("progress").firstElementChild.style.width=(100*(current+1)/slides.length)+"%";$("back").disabled=current===0;$("next").disabled=finished||[...gates[current].values()].some(x=>!x);$("next").textContent=current===slides.length-1?"Finish":"Next";if(!finished)$("result").hidden=true}
 function next(){if($("next").disabled)return;if(current<slides.length-1){current++;sync();scrollTo(0,0)}else{finished=true;const a=[...scores.values()];$("result").textContent=a.length?"Exit ticket: "+a.filter(Boolean).length+" / "+a.length+" correct. "+(a.every(Boolean)?"Objective demonstrated.":"Review the missed concepts."):"Lesson completed."; $("result").hidden=false;$("next").disabled=true;window.aimers?.done();tone(true)}}
 function back(){if(current>0){finished=false;current--;sync();scrollTo(0,0)}}
 $("next").onclick=next;$("back").onclick=back;
 addEventListener("keydown",e=>{if(e.target.closest?.("input,textarea,select,button,summary"))return;if(e.key==="ArrowRight"||e.key==="PageDown"){e.preventDefault();next()}else if(e.key==="ArrowLeft"||e.key==="PageUp"){e.preventDefault();back()}});
 function isRequired(c){return c.required!==undefined?c.required:["choice","numeric","order","equation"].includes(c.type)}
 function mount(c,host,i,j){
  const key=i+":"+j,required=isRequired(c);if(required)gates[i].set(key,false);let reported=false;
  function complete(){if(required)gates[i].set(key,true);sync()}
  function report(ok){if(reported)return;reported=true;tone(ok);if(doc.slides[i].phase==="Evaluate")scores.set(key,ok);window.aimers?.answer(ok,doc.concept)}
  const root=el("div","component");host.append(root);if(c.label)root.append(el("div","label",c.label));
  const p=t=>root.append(el("p","",t)),feedback=t=>{const n=el("p","feedback",t);n.hidden=true;root.append(n);return n};
  const opts=()=>{const n=el("div","options");root.append(n);return n};
  if(SUBJECT.types.includes(c.type)){SUBJECT.mount(c,root,complete,report);return}
  if(c.type==="text"){p(c.text);return}
  if(c.type==="choice"){p(c.question);const o=opts(),bs=c.options.map((v,k)=>btn(v,()=>{const ok=k===c.answer;bs.forEach((b,n)=>{b.disabled=true;if(n===c.answer)b.classList.add("right");else if(n===k)b.classList.add("wrong")});f.hidden=false;report(ok);complete()}));o.append(...bs);const f=feedback(c.feedback);return}
  if(c.type==="numeric"){p(c.question);const o=opts(),input=el("input");input.type="number";input.step="any";input.setAttribute("aria-label","Numerical answer");o.append(input);if(c.unit)o.append(el("span","",c.unit));const b=btn("Check",()=>{if(input.value.trim()===""||!Number.isFinite(input.valueAsNumber))return;const ok=Math.abs(input.valueAsNumber-c.answer)<=c.tolerance;input.disabled=b.disabled=true;f.textContent=(ok?"Correct. ":"Answer: "+c.answer+" "+(c.unit||"")+". ")+c.feedback;f.hidden=false;report(ok);complete()});o.append(b);const f=feedback("");return}
  if(c.type==="reveal"){const b=btn(c.prompt,()=>{b.disabled=true;f.hidden=false;tone(true);complete()});root.append(b);const f=feedback(c.text);return}
  if(c.type==="order"){p(c.question);const o=opts(),list=el("ol","orderlist");root.append(list);let seq=0,clean=true;const ids=c.items.map((_,k)=>k).sort((a,b)=>((a*17+5)%11)-((b*17+5)%11));if(ids.every((k,n)=>k===n))ids.push(ids.shift());ids.forEach(k=>{const b=btn(c.items[k],()=>{if(k!==seq){clean=false;b.classList.add("wrong");tone(false);return}b.classList.remove("wrong");b.classList.add("right");b.disabled=true;list.append(el("li","",c.items[k]));seq++;if(seq===c.items.length){f.hidden=false;report(clean);complete()}});o.append(b)});const f=feedback(c.feedback);return}
  if(c.type==="equation"){mountEquation(c,root,complete,report);return}
  if(c.type==="graph"){mountGraph(c,root);return}
  if(c.type==="timeline"){const tl=el("div","timeline");c.events.forEach(ev=>{const d=el("details"),s=el("summary","",ev.date+" · "+ev.title);d.append(s,el("p","",ev.detail));tl.append(d)});root.append(tl);return}
  if(c.type==="scene"){mountScene(c,root,complete);return}
 }
 function mountEquation(c,root,complete,report){
  const co=(c.initial||[...c.reactants,...c.products].map(()=>1)).slice(),eq=el("div","eq"),views=el("div","labviews"),vals=[],buttons=[],status=el("p","feedback"),forms=[...c.reactants,...c.products];
  const lab=svg("svg",{viewBox:"0 0 360 180",class:"labsvg",role:"img","aria-label":"Mass balance using approximate atomic masses"});
  const beam=svg("g"),a=svg("text",{x:48,y:24,"text-anchor":"middle",fill:"#6fd0c0","font-size":13}),b=svg("text",{x:312,y:24,"text-anchor":"middle",fill:"#ef7d6b","font-size":13});
  beam.append(svg("path",{d:"M48 48H312M48 48L10 96H86ZM312 48L274 96H350Z",fill:"none",stroke:"#ece7dc","stroke-width":2}),a,b);
  lab.append(svg("path",{d:"M180 52L156 155H204ZM124 156H236",fill:"none",stroke:"#8b93a1","stroke-width":2}),beam,svg("circle",{cx:180,cy:48,r:5,fill:"#f2b35c"}));
  const table=el("table","atoms");const colors=["#6fd0c0","#ef7d6b","#f2b35c","#9db4ff","#8fd49b","#c79bff"];
  forms.forEach((f,k)=>{if(k)eq.append(el("span","",k===c.reactants.length?"→":"+"));const sp=el("span","species"),minus=btn("−",()=>{co[k]=Math.max(1,co[k]-1);update()}),plus=btn("+",()=>{co[k]=Math.min(20,co[k]+1);update()}),v=el("span","coeff",co[k]),formula=el("span","",f.replace(/\d/g,x=>"₀₁₂₃₄₅₆₇₈₉"[Number(x)]));minus.setAttribute("aria-label","Decrease "+f);plus.setAttribute("aria-label","Increase "+f);vals.push(v);buttons.push([minus,plus]);sp.append(minus,v,plus,formula);eq.append(sp)});
  root.append(eq,views,status);const mode=c.views||["atoms","mass"];if(mode.includes("mass"))views.append(lab);if(mode.includes("atoms"))views.append(table);
  let won=false;
  function update(){const r=equationState(c.reactants,c.products,co);vals.forEach((v,k)=>{v.textContent=co[k];buttons[k][0].disabled=won||co[k]===1;buttons[k][1].disabled=won||co[k]===20});a.textContent=r.massLeft+" u";b.textContent=r.massRight+" u";beam.setAttribute("transform","rotate("+Math.max(-14,Math.min(14,40*(r.massRight-r.massLeft)/Math.max(r.massLeft,r.massRight)))+" 180 48)");table.replaceChildren();const head=el("tr");["Element","Before","After","Match"].forEach(t=>head.append(el("th","",t)));table.append(head);r.elements.forEach((e,k)=>{const tr=el("tr");tr.append(el("th","",e));for(const n of [r.left[e]||0,r.right[e]||0]){const td=el("td");for(let j=0;j<Math.min(n,14);j++){const dot=el("span","dot");dot.style.background=colors[k%colors.length];td.append(dot)}td.append(document.createTextNode(" "+n));tr.append(td)}tr.append(el("td","",r.left[e]===r.right[e]?"✓":"✗"));table.append(tr)});status.textContent=r.simplest?"Balanced. Every atom is conserved.":r.balanced?"Balanced, but use the smallest whole numbers.":"Change only the coefficients. Count every atom.";if(r.simplest&&!won){won=true;buttons.flat().forEach(b=>b.disabled=true);report(true);complete()}}
  update();
 }
 function mountGraph(c,root){
  const W=600,H=340,p=38,[xmin,xmax]=c.xRange,[ymin,ymax]=c.yRange,series=JSON.parse(JSON.stringify(c.series)),g=svg("svg",{viewBox:"0 0 600 340",class:"graph",role:"img","aria-label":c.label||"Interactive graph"});
  const X=x=>p+(x-xmin)/(xmax-xmin)*(W-2*p),Y=y=>H-p-(y-ymin)/(ymax-ymin)*(H-2*p);
  root.append(g);const legend=el("div","controls");series.forEach(s=>{const t=el("span","",s.label);t.style.color=s.color;legend.append(t)});root.append(legend);
  function draw(){g.replaceChildren();const defs=svg("defs"),clip=svg("clipPath",{id:"clip"+Math.random().toString(36).slice(2)});clip.append(svg("rect",{x:p,y:p,width:W-2*p,height:H-2*p}));defs.append(clip);g.append(defs);for(let n=0;n<=5;n++){const x=xmin+(xmax-xmin)*n/5,y=ymin+(ymax-ymin)*n/5;g.append(svg("path",{d:"M"+X(x)+" "+p+"V"+(H-p)+"M"+p+" "+Y(y)+"H"+(W-p),stroke:"#353942","stroke-width":1}));const tx=svg("text",{x:X(x),y:H-p+18,fill:"#a2a9b5","text-anchor":"middle","font-size":11}),ty=svg("text",{x:p-6,y:Y(y)+4,fill:"#a2a9b5","text-anchor":"end","font-size":11});tx.textContent=Number(x.toPrecision(3));ty.textContent=Number(y.toPrecision(3));g.append(tx,ty)}if(xmin<=0&&xmax>=0)g.append(svg("line",{x1:X(0),x2:X(0),y1:p,y2:H-p,stroke:"#ece7dc"}));if(ymin<=0&&ymax>=0)g.append(svg("line",{x1:p,x2:W-p,y1:Y(0),y2:Y(0),stroke:"#ece7dc"}));const group=svg("g",{"clip-path":"url(#"+clip.id+")"});series.forEach(s=>{const pts=s.points||Array.from({length:161},(_,i)=>{const x=xmin+(xmax-xmin)*i/160;return [x,s.coefficients.reduce((n,k,j)=>n+k*x**j,0)]});group.append(svg("polyline",{points:pts.map(([x,y])=>X(x)+","+Math.max(-1e6,Math.min(1e6,Y(y)))).join(" "),fill:"none",stroke:s.color,"stroke-width":2.5}));});g.append(group)}
  if(c.control){const t=c.control,wrap=el("label","controls"),v=el("span","",t.label),n=el("input");n.type="range";n.min=t.min;n.max=t.max;n.step=t.step;n.value=series[t.series].coefficients[t.coefficient];const read=()=>{series[t.series].coefficients[t.coefficient]=Number(n.value);v.textContent=t.label+": "+n.value;draw()};n.oninput=read;wrap.append(v,n);root.append(wrap);read()}else draw();
 }
 function mountScene(c,root,complete){
  const vars=Object.assign(Object.create(null),c.variables||{}),scene=svg("svg",{viewBox:"0 0 600 340",class:"scene",role:"img","aria-label":c.label||"Interactive scene"}),controls=el("div","controls"),nodes=[],controlNodes=[];
  const get=v=>typeof v==="number"?v:Math.max(-100000,Math.min(100000,(vars[v.var]||0)*(v.scale??1)+(v.offset??0)));
  const cond=k=>!k|| (k.op==="eq"?Math.abs(vars[k.var]-k.value)<1e-8:k.op==="gte"?vars[k.var]>=k.value:vars[k.var]<=k.value);
  c.shapes.forEach(s=>{const g=svg("g"),node=svg(s.shape==="arrow"?"line":s.shape);g.append(node);let tip=null;if(s.shape==="arrow"){tip=svg("path",{fill:s.stroke||"#ece7dc"});g.append(tip)}if(s.shape==="text")node.textContent=s.text;scene.append(g);nodes.push({s,g,node,tip})});
  const figures=(c.characters||[]).map((a,i)=>SUBJECT.drawCharacter(scene,a,{x:600*(i+1)/((c.characters||[]).length+1),y:250,scale:1}));
  root.append(scene,controls);let completed=false;
  const attrs={circle:["cx","cy","r"],rect:["x","y","width","height"],line:["x1","y1","x2","y2"],arrow:["x1","y1","x2","y2"],text:["x","y"],path:[]};
  function update(animate){if(animate)figures.forEach(f=>f.animate());nodes.forEach(({s,g,node,tip})=>{g.style.display=cond(s.visibleWhen)?"":"none";for(const k of attrs[s.shape])node.setAttribute(k,String(get(s[k])));if(s.shape==="path")node.setAttribute("d",s.d);node.setAttribute("fill",s.fill??(s.shape==="text"?"#ece7dc":"none"));node.setAttribute("stroke",s.stroke??(s.shape==="text"?"none":"#ece7dc"));node.setAttribute("stroke-width",s.strokeWidth===undefined?"2":String(Math.max(0,get(s.strokeWidth))));node.setAttribute("opacity",s.opacity===undefined?"1":String(Math.max(0,Math.min(1,get(s.opacity)))));if(s.shape==="text")node.setAttribute("font-size",s.fontSize===undefined?"17":String(Math.max(1,get(s.fontSize))));if(s.rotation!==undefined)g.setAttribute("transform","rotate("+get(s.rotation)+" 300 170)");if(tip){const x=get(s.x2),y=get(s.y2),a=Math.atan2(y-get(s.y1),x-get(s.x1)),l=12;tip.setAttribute("d","M"+x+" "+y+"L"+(x-l*Math.cos(a-.45))+" "+(y-l*Math.sin(a-.45))+"L"+(x-l*Math.cos(a+.45))+" "+(y-l*Math.sin(a+.45))+"Z")}if(animate&&s.motion&&!reduced&&g.style.display!=="none"&&typeof g.animate==="function"){g.getAnimations?.().forEach(a=>a.cancel());g.animate([{transform:"translate(0px,0px)"},{transform:"translate("+s.motion.dx+"px,"+s.motion.dy+"px)"}],{duration:s.motion.ms,easing:"ease-in-out",direction:"alternate",iterations:2})}});controlNodes.forEach(({node,k,label})=>{node.disabled=!cond(k.enabledWhen);if(k.kind==="slider"){node.value=vars[k.var];label.textContent=k.label+": "+node.value}});if(c.completeWhen&&cond(c.completeWhen)&&!completed){completed=true;complete();tone(true)}}
  for(const k of c.controls||[]){if(k.kind==="slider"){const l=el("label","controls"),v=el("span","",k.label),n=el("input");n.type="range";n.min=k.min;n.max=k.max;n.step=k.step;n.value=vars[k.var];const read=()=>{vars[k.var]=Number(n.value);v.textContent=k.label+": "+n.value;update(false)};n.oninput=read;l.append(v,n);controls.append(l);controlNodes.push({node:n,k,label:v});read()}else {const b=btn(k.label,()=>{vars[k.var]=Math.max(-100000,Math.min(100000,k.action==="set"?k.value:vars[k.var]+k.value));update(true)});controlNodes.push({node:b,k});controls.append(b)}}
  update(false);
 }
 doc.slides.forEach((s,i)=>s.components.forEach((c,j)=>mount(c,slides[i].querySelector(".components"),i,j)));sync();
}
root.AimersLessonEngine=Object.freeze({VERSION,PHASES,TYPES,validate,compile,extract,validateWidget,compileWidget,parseFormula,equationState});
})(typeof globalThis!=="undefined"?globalThis:window);
