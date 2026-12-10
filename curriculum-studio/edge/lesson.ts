export const fail=(msg:string,status=400)=>{throw Object.assign(new Error(msg),{status})};
const norm=(s:string)=>s.replace(/\s+/g," ").trim();
export const str=(s:any,n=1500)=>typeof s==="string"&&s.trim().length>0&&s.length<=n;
const PHASES=["Engage","Explore","Explain","Elaborate","Evaluate"];
export function parse(raw:string){return JSON.parse(raw.trim().replace(/^\x60{3}(?:json)?\s*/i,"").replace(/\s*\x60{3}$/,""))}
export function checkPlan(p:any,source:string){
 if(!Array.isArray(p?.nodes)||!p.nodes.length||p.nodes.length>150)fail("Invalid or oversized node plan; split the source into smaller units.");
 const titles=new Set<string>(),src=norm(source);
 for(const n of p.nodes){
  if(!str(n.title,150)||!str(n.objective,400)||!str(n.anchor,1800)||n.anchor.length<30||!src.includes(norm(n.anchor)))fail("Every node needs a valid source quotation and objective.");
  const title=n.title.toLowerCase().trim();if(titles.has(title))fail("Duplicate learning node.");titles.add(title);
 }
 return p.nodes;
}
export function checkLesson(d:any){
 if(!Array.isArray(d?.slides)||d.slides.length<5||d.slides.length>30)fail("Lesson requires 5–30 slides.");
 let previous=-1,interactive=0,evaluate=0;const seen=new Set<string>();
 for(const s of d.slides){
  const i=PHASES.indexOf(s.phase);if(i<0||i<previous)fail("Invalid 5E order.");previous=i;seen.add(s.phase);
  if(!str(s.title,170)||!str(s.body,900)||s.body.split(/\s+/).length>80)fail("Each slide needs concise teaching text.");
  if(!["explain","choice","reveal","order"].includes(s.kind))fail("Unsupported component.");
  if(s.kind!=="explain")interactive++;
  if(s.kind==="choice"){
   if(!Array.isArray(s.options)||s.options.length<2||s.options.length>5||!s.options.every((v:any)=>str(v,200))||!Number.isInteger(s.answer)||s.answer<0||s.answer>=s.options.length||!str(s.feedback,500))fail("Invalid choice.");
   if(s.phase==="Evaluate")evaluate++;
  }
  if(s.kind==="order"&&(!Array.isArray(s.items)||s.items.length<3||s.items.length>8||!s.items.every((v:any)=>str(v,200))||new Set(s.items).size!==s.items.length||!str(s.feedback,500)))fail("Invalid ordering exercise.");
  if(s.kind==="reveal"&&!str(s.reveal,900))fail("Missing observation.");
 }
 if(seen.size!==5||interactive<Math.ceil(d.slides.length/2)||evaluate<2||d.slides[0].kind!=="choice")fail("Require all five phases, prediction opening, half interactive, and two evaluation questions.");
 return d;
}
const esc=(x:any)=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!));
export function render(node:any,d:any){
 const slides=d.slides.map((s:any,i:number)=>{
  let interaction="";
  if(s.kind==="choice")interaction='<div class="options">'+s.options.map((v:string,j:number)=>'<button data-choice="'+j+'" data-correct="'+(j===s.answer)+'">'+esc(v)+'</button>').join("")+'</div><p class="feedback" hidden>'+esc(s.feedback)+'</p>';
  if(s.kind==="reveal")interaction='<button data-reveal>Observe</button><p class="feedback" hidden>'+esc(s.reveal)+'</p>';
  if(s.kind==="order"){const items=s.items.map((v:string,j:number)=>({v,j}));for(let j=items.length-1;j>0;j--){const k=(j*7+3)% (j+1);[items[j],items[k]]=[items[k],items[j]]}if(items.every((x:any,j:number)=>x.j===j))items.push(items.shift());interaction='<p class="muted">Tap in the correct order.</p><div class="options">'+items.map((x:any)=>'<button data-order="'+x.j+'">'+esc(x.v)+'</button>').join("")+'</div><ol class="ordered"></ol><button data-reset>Try again</button><p class="feedback" hidden>'+esc(s.feedback)+'</p>'}
  return '<section class="slide'+(i===0?' on':'')+'" data-kind="'+s.kind+'" data-phase="'+esc(s.phase)+'"><div class="phase">'+esc(s.phase)+'</div><h1>'+esc(s.title)+'</h1><p>'+esc(s.body)+'</p>'+interaction+'</section>';
 }).join("");
 return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data:; connect-src \'none\'; form-action \'none\'; base-uri \'none\'"><title>'+esc(node.title)+'</title><style>'+
 'html{color-scheme:dark}*{box-sizing:border-box}body{margin:0;background:radial-gradient(ellipse at center,#151821,#0a0d12 65%);color:#ece7dc;font:300 18px/1.5 Georgia,serif;min-height:100dvh}main{min-height:86dvh;display:grid;place-items:center;padding:24px 16px} .slide{display:none;max-width:760px;text-align:center;flex-direction:column;align-items:center;gap:18px;width:100%}.slide.on{display:flex;animation:rise .35s ease both}h1{font-size:clamp(1.65rem,5vw,3.4rem);font-weight:400;line-height:1.18;margin:0;text-wrap:balance}p{max-width:52ch;margin:0;color:#c4c7cf}.phase,.muted,#counter{font:13px system-ui,sans-serif;color:#a8adb8;letter-spacing:.1em;text-transform:uppercase}.options{display:flex;flex-wrap:wrap;justify-content:center;gap:12px}button{min-height:44px;border:1px solid #626776;border-radius:24px;color:#ece7dc;background:transparent;padding:10px 18px;font:inherit;cursor:pointer}button:focus-visible{outline:2px solid #f2b35c;outline-offset:3px}button:disabled{opacity:.55;cursor:default}.correct{color:#8fd49b;border-color:#8fd49b}.wrong{color:#ef7d6b;border-color:#ef7d6b}.feedback{color:#f2b35c}.ordered{color:#6fd0c0}nav{display:flex;justify-content:center;align-items:center;gap:14px;padding:8px 16px}#progress{height:3px;background:#f2b35c;transition:width .3s}.end{color:#8fd49b}[hidden]{display:none!important}@keyframes rise{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}</style></head><body><div id="progress"></div><main>'+slides+'</main><nav><button id="back">Back</button><span id="counter"></span><button id="next">Next</button><button id="sound" aria-label="Toggle sound">Sound off</button></nav><script>'+
 '(function(){const all=[...document.querySelectorAll("section.slide")], concept='+JSON.stringify(node.title).replace(/</g,"\\u003c")+', completed=new Set(), attempts=new Map();let i=0,sound=false,ctx;const $=id=>document.getElementById(id);function tone(ok){if(!sound)return;try{ctx=ctx||new AudioContext();ctx.resume();let o=ctx.createOscillator(),g=ctx.createGain();o.frequency.value=ok?660:240;g.gain.setValueAtTime(.05,ctx.currentTime);g.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+.16);o.connect(g);g.connect(ctx.destination);o.start();o.stop(ctx.currentTime+.17)}catch{}}function answer(ok){tone(ok);window.aimers&&window.aimers.answer(ok,concept);if(all[i].dataset.phase==="Evaluate")attempts.set(i,ok)}function sync(){all.forEach((s,j)=>s.classList.toggle("on",i===j));$("counter").textContent=(i+1)+" / "+all.length;$("progress").style.width=(100*(i+1)/all.length)+"%";$("back").disabled=i===0;$("next").disabled=all[i].dataset.kind!=="explain"&&!completed.has(i);$("next").textContent=i===all.length-1?"Finish":"Next"}function next(){if($("next").disabled)return;if(i<all.length-1){i++;sync()}else{let a=[...attempts.values()];$("counter").textContent="Score "+a.filter(Boolean).length+" / "+a.length;window.aimers&&window.aimers.done();$("next").disabled=true}}function back(){if(i>0){i--;sync()}}all.forEach((s,j)=>{let seq=0;s.querySelectorAll("[data-choice]").forEach(b=>b.onclick=()=>{if(completed.has(j))return;let ok=b.dataset.correct==="true";b.classList.add(ok?"correct":"wrong");s.querySelectorAll("[data-correct=true]").forEach(x=>x.classList.add("correct"));s.querySelectorAll("[data-choice]").forEach(x=>x.disabled=true);s.querySelector(".feedback").hidden=false;answer(ok);completed.add(j);sync()});let r=s.querySelector("[data-reveal]");if(r)r.onclick=()=>{r.disabled=true;s.querySelector(".feedback").hidden=false;completed.add(j);tone(true);sync()};s.querySelectorAll("[data-order]").forEach(b=>b.onclick=()=>{if(completed.has(j))return;let ok=Number(b.dataset.order)===seq;answer(ok);if(!ok){b.classList.add("wrong");return}b.classList.remove("wrong");b.classList.add("correct");b.disabled=true;let li=document.createElement("li");li.textContent=b.textContent;s.querySelector(".ordered").append(li);seq++;if(seq===s.querySelectorAll("[data-order]").length){completed.add(j);s.querySelector(".feedback").hidden=false;sync()}});let reset=s.querySelector("[data-reset]");if(reset)reset.onclick=()=>{seq=0;completed.delete(j);s.querySelector(".ordered").textContent="";s.querySelector(".feedback").hidden=true;s.querySelectorAll("[data-order]").forEach(b=>{b.disabled=false;b.classList.remove("correct","wrong")});sync()}});$("next").onclick=next;$("back").onclick=back;$("sound").onclick=()=>{sound=!sound;$("sound").textContent=sound?"Sound on":"Sound off";tone(true)};addEventListener("keydown",e=>{if(e.key==="ArrowRight"){e.preventDefault();next()}else if(e.key==="ArrowLeft"){e.preventDefault();back()}});sync()})();<\/script></body></html>';
}
