/* Teacher-side authoring studio. AI returns only Lesson Engine JSON. */
(function(root){
"use strict";
async function mount({S,view,need,toast,esc,go,confirmBox,addConcepts,injectBridge,chapterId,partId}){
 const E=root.AimersLessonEngine,C=root.AimersLessonCatalog;
 if(!E||!C)throw Error("Lesson Engine assets failed to load.");
 if(S.me?.role!=="teacher"||S.studentMode)throw Error("Teacher access required.");
 view('<p class="mut">Loading Lesson Authoring Studio…</p>');
 const chapters=need(await S.sb.from("chapters").select("id,subject_id,title,number").order("number"));
 const subjects=need(await S.sb.from("subjects").select("id,name").order("position"));
 let existing=null,doc=C.demo(),selected=chapterId||chapters[0]?.id||"",slideIndex=0,componentIndex=0,dirty=false,busy=false,reviewDialog=null;const undo=[];
 if(partId){existing=need(await S.sb.from("parts").select("id,chapter_id,title,html,status").eq("id",partId).single());selected=existing.chapter_id;doc=E.extract(existing.html);if(!doc)throw Error("This lesson was not authored in Lesson Engine.");}
 const page=view('<p class="small"><a href="#/lessons">← Lessons</a></p><h1>Lesson Authoring Studio</h1><p class="mut">Compose cinematic lessons from reusable tools. The engine, not AI, writes the HTML and runs the interactions.</p>'+
 '<div class="card"><div class="row"><button id="le-demo">Reference chemistry lesson</button><button id="le-blank">New 5E lesson</button><button id="le-import">Import JSON</button><input id="le-file" type="file" accept=".json,application/json" hidden><button id="le-export">Export JSON</button><button id="le-html">Export standalone HTML</button></div><div class="row"><div class="grow"><label>Chapter<select id="le-chapter">'+subjects.map(s=>'<optgroup label="'+esc(s.name)+'">'+chapters.filter(c=>c.subject_id===s.id).map(c=>'<option value="'+esc(c.id)+'" '+(c.id===selected?'selected':'')+'>'+esc(c.title)+'</option>').join("")+'</optgroup>').join("")+'</select></label></div><div class="grow"><label>Lesson title<input id="le-title"></label></div><div class="grow"><label>Concept<input id="le-concept"></label></div></div><button id="le-save" class="pri">'+(existing?.status==="draft"?"Update draft":"Save as new draft")+'</button> <span class="mut small">Nothing is automatically published.</span></div>'+
 '<div class="row" style="align-items:flex-start"><div class="card grow" style="min-width:min(100%,290px);flex:1"><h2>Lesson sequence</h2><div id="le-slides"></div><div class="row"><button id="le-addslide">+ Slide</button><button id="le-dup">Duplicate</button><button id="le-up" aria-label="Move slide up">↑</button><button id="le-down" aria-label="Move slide down">↓</button><button id="le-delete">Delete</button></div><hr><div id="le-editor"></div></div>'+
 '<div id="le-preview-card" class="card grow" style="min-width:min(100%,330px);flex:2"><div class="row"><h2 class="grow">Live preview</h2><button id="le-preview" class="pri">Preview whole lesson</button><button id="le-preview-slide">Preview selected slide</button><button id="le-stage">Full screen</button><button id="le-chat" class="pri">✦ Edit with AI</button><button id="le-undo" disabled>Undo AI edit</button></div><p id="le-status" role="status" class="mut small"></p><iframe id="le-frame" title="Lesson preview" sandbox="allow-scripts" style="border:0;border-radius:12px;background:#0a0d12;width:100%;height:min(620px,75vh)"></iframe><div id="le-track" class="mut small" aria-live="polite"></div></div></div>'+
 '<details class="card"><summary><b>AI authoring</b> · write a lesson in the component language</summary><p class="mut small">Paste verified source text and describe the concept. Copy the complete tool contract to an AI, or use an approved connected provider when configured. AI output is JSON only and needs human review.</p><label>Topic and verified textbook source<textarea id="le-context" rows="7" placeholder="Learning objective, textbook pages and source text"></textarea></label><button id="le-source">Load chapter source</button> <button id="le-prompt" class="pri">Copy AI authoring prompt</button><div id="le-providers"></div><label>AI output / full lesson JSON (also editable)<textarea id="le-json" spellcheck="false" rows="15" style="font-family:monospace;resize:vertical"></textarea></label><button id="le-apply" class="pri">Apply JSON to lesson</button></details>'+
 '<details class="card"><summary><b>Component contract</b> · '+E.TYPES.length+' tools</summary><div>'+E.TYPES.map(k=>'<h3>'+esc(k)+'</h3><p class="mut small">'+esc(C.descriptions[k])+'</p><pre style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(JSON.stringify(C.templates[k],null,2))+'</pre>').join("")+'</div></details>');
 const $=id=>page.querySelector("#"+id),status=(msg,bad=false)=>{$("le-status").textContent=msg;$("le-status").className=bad?"err small":"mut small"};
 const json=()=>$("le-json"),slide=()=>doc.slides[slideIndex],selectedComponent=()=>slide()?.components[componentIndex];
 function syncRaw(){json().value=JSON.stringify(doc,null,2);dirty=false}
 function guard(){if(dirty)throw Error("Apply or discard your JSON edits before changing the visual editor.");}
 function reset(x){undo.length=0;doc=x;slideIndex=0;componentIndex=0;syncRaw();paint();preview()}
 function parseRaw(){if(json().value.length>500000)throw Error("JSON exceeds 500 KB.");const x=JSON.parse(json().value);const errs=E.validate(x);if(errs.length)throw Error(errs.join("\n"));return x}
 function applyRaw(){reset(parseRaw())}
 function paint(){
  $("le-title").value=doc.title;$("le-concept").value=doc.concept;$("le-chapter").value=selected;
  $("le-slides").innerHTML=doc.slides.map((s,i)=>'<button data-slide="'+i+'" class="'+(i===slideIndex?"pri":"")+'" style="display:block;width:100%;text-align:left;margin:4px 0"><span class="small">'+(i+1)+' · '+esc(s.phase)+'</span><br>'+esc(s.title)+'</button>').join("");
  $("le-undo").disabled=!undo.length;root.AimersChatPanel?.setWorkspace(workspace);
  const s=slide();if(!s){$("le-editor").textContent="Add a slide.";return}
  const c=selectedComponent();
  $("le-editor").innerHTML='<label>5E phase<select id="le-phase">'+E.PHASES.map(p=>'<option '+(p===s.phase?"selected":"")+'>'+p+'</option>').join("")+'</select></label><label>Slide title<input id="le-stitle" value="'+esc(s.title)+'"></label><label>Teaching text<textarea id="le-body" rows="4">'+esc(s.body||"")+'</textarea></label><button id="le-applyslide">Apply slide fields</button><h3 style="margin-top:16px">Components</h3>'+
  s.components.map((x,i)=>'<button data-component="'+i+'" class="'+(i===componentIndex?"pri":"")+'" style="display:block;width:100%;text-align:left;margin:4px 0">'+(i+1)+' · '+esc(x.type)+(x.required?' · required':'')+'</button>').join("")+
  '<div class="row"><select id="le-type" aria-label="Component type">'+E.TYPES.map(t=>'<option>'+esc(t)+'</option>').join("")+'</select><button id="le-addcomponent">+ Tool</button></div>'+
  (c?'<p class="mut small">'+esc(C.descriptions[c.type])+'</p><label>Component properties (JSON)<textarea id="le-props" rows="10" spellcheck="false" style="font-family:monospace">'+esc(JSON.stringify(c,null,2))+'</textarea></label><div class="row"><button id="le-applycomponent">Apply properties</button><button id="le-cup" aria-label="Move component up">↑</button><button id="le-cdown" aria-label="Move component down">↓</button><button id="le-removecomponent">Remove</button></div>':'<p class="mut small">Add a tool to this slide.</p>');
 }
 function preview(startSlide=0){
  const errs=E.validate(doc);if(errs.length){status(errs.join(" · "),true);return false}
  $("le-frame").srcdoc=injectBridge(E.compile(doc,{startSlide}));$("le-track").textContent="Waiting for a preview interaction…";status("Valid Lesson Engine v1 · "+doc.slides.length+" slides · "+doc.slides.reduce((n,s)=>n+s.components.length,0)+" components");return true;
 }
 function changed(){syncRaw();paint();const errs=E.validate(doc);status(errs.length?errs.join(" · "):"Changes ready. Select Validate & preview.",!!errs.length)}
 function download(name,content,type){const url=URL.createObjectURL(new Blob([content],{type}));const a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
 const filename=()=>doc.title.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")||"aimers-lesson";
 const swap=(items,i,j)=>{if(j<0||j>=items.length)return i;[items[i],items[j]]=[items[j],items[i]];return j};
 const subjectText=c=>{
  const A=root.AimersSubjectTools, math=t=>typeof t==="string"?t:t.kind==="fraction"?"("+t.top.map(math).join("")+")/("+t.bottom.map(math).join("")+")":t.kind==="root"?"√("+t.value.map(math).join("")+")":t.base.map(math).join("")+(t.kind==="power"?"^":"_")+"("+t.exponent.map(math).join("")+")";
  const char=x=>[x.name||A.presets[x.preset]?.name,x.role].filter(Boolean).join(" · ");
  switch(c.type){
   case "math_block":return c.lines.flatMap(l=>[l.tokens.map(math).join(""),l.note]);
   case "table":return [c.headers.join(" | "),...c.rows.map(r=>r.join(" | "))];
   case "process_flow":return c.steps.map(s=>s.title+": "+s.detail);
   case "bio_diagram":return [A.bio[c.preset].title,...A.bio[c.preset].parts.map(p=>p[0]+": "+p[3])];
   case "map":return ["Map source: "+c.source,...c.markers.map(m=>m.name+(m.detail?": "+m.detail:""))];
   case "character":return [char(c)];
   case "character_scene":case "scene":return [c.caption,...(c.characters||[]).map(char)];
   case "physics_scene":return ["Model: "+c.mode,...Object.entries(c.parameters).map(([k,v])=>k+": "+v)];
   case "circuit":return [c.mode+" circuit; "+c.voltage+" V; resistance: "+c.resistors.join(", ")+" Ω"];
   default:return [];
  }
 };
 const slideText=s=>[s.phase,s.title,s.body,...s.components.flatMap(c=>[c.label,c.text,c.question,c.feedback,...subjectText(c),...(Array.isArray(c.options)?c.options:[]),...(Array.isArray(c.items)?c.items:[]),...(Array.isArray(c.events)?c.events.filter(Boolean).map(e=>e.title+" "+e.detail):[])])].filter(x=>typeof x==="string"&&x).join("\n");
 async function ai(action,body={}){
  const r=await S.sb.functions.invoke("curriculum-studio",{body:{action,...body}});if(r.error){let m;try{m=(await r.error.context.json()).error}catch{}throw Error(m||r.error.message)}if(r.data?.error)throw Error(r.data.error);return r.data;
 }
 async function loadProviders(){try{const r=await ai("author_providers");if(!page.isConnected)return;$("le-providers").innerHTML=r.providers.length&&r.daily_cap?'<label>Intelligence routing<select id="le-provider">'+r.providers.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name+" · "+p.model)+'</option>').join("")+'</select></label><button id="le-generate" class="pri">Write this one lesson with AI</button> <span class="mut small">Combined local daily pool caps: '+r.daily_cap+'</span>':'<p class="mut small">No eligible free models registered. Open Settings → Intelligence Centre. Prompt copy and JSON import still work.</p>'}catch{$("le-providers").textContent="Direct AI writing is unavailable until the curriculum service is configured; prompt copy and JSON import work independently."}}

 function workspaceGuard(){
  guard();if(!page.isConnected)throw Error("Open the active lesson editor first.");if(busy)throw Error("Finish the current editor action first.");
  if($("le-title").value!==doc.title||$("le-concept").value!==doc.concept||$("le-stitle")?.value!==slide()?.title||$("le-body")?.value!==(slide()?.body||"")||$("le-phase")?.value!==slide()?.phase)throw Error("Apply your unsaved slide fields before asking AI.");
  if($("le-props")){let pending;try{pending=JSON.parse($("le-props").value)}catch{throw Error("Apply or correct the component JSON first.")}if(JSON.stringify(pending)!==JSON.stringify(selectedComponent()))throw Error("Apply your component property edits first.")}
  const errors=E.validate(doc);if(errors.length)throw Error(errors.join(" · "));
 }
 const workspace={
  label:()=>page.isConnected?doc.title+" · slide "+(slideIndex+1)+(selectedComponent()?" · "+selectedComponent().type:""):"No lesson attached",
  async snapshot(){workspaceGuard();const provider=$("le-provider")?.value;if(!provider)throw Error("Register and approve eligible free models in Settings → Intelligence Centre.");return {lesson:C.copy(doc),chapter_id:selected,provider_id:provider,slide:slideIndex,component:selectedComponent()?componentIndex:null}},
  async review(edit){
   workspaceGuard();const contract=root.AimersChatContract;
   if(edit.chapter_id!==selected||await contract.fingerprint(doc)!==edit.base_hash)throw Error("This proposal targets an older or different draft. Ask AI to revise the current version.");
   const base=C.copy(doc),next=contract.applyEdit(base,edit.operations);
   const index=Math.min(slideIndex,next.slides.length-1),d=document.createElement("dialog");reviewDialog?.close();reviewDialog=d;
   d.style.cssText="width:min(1000px,96vw);max-width:96vw;max-height:92dvh;overflow:auto;border:1px solid var(--line);border-radius:16px;padding:18px;background:var(--card);color:var(--ink)";
   d.innerHTML='<h2>Review AI proposal</h2><p class="mut">Compare the slide sequence and preview the revised draft. Applying affects only the local editor. Save and publish are separate actions.</p><div class="row" style="align-items:start"><div class="grow"><b>Before</b><ol id="le-before"></ol></div><div class="grow"><b>After</b><ol id="le-after"></ol></div></div><label>Preview revised slide <select id="le-review-select"></select></label><iframe id="le-review-frame" sandbox="allow-scripts" title="Proposed lesson preview" style="width:100%;height:min(52vh,480px);border:0;background:#0a0d12;border-radius:10px"></iframe><div class="row"><button id="le-review-apply" class="pri">Apply to draft</button><button id="le-review-cancel">Discard preview</button></div><p id="le-review-error" role="alert"></p>';
   const q=id=>d.querySelector("#"+id);
   for(const [list,lesson] of [[q("le-before"),base],[q("le-after"),next]])lesson.slides.forEach(s=>{const li=document.createElement("li");li.textContent=s.phase+" · "+s.title+" ("+s.components.length+" tools)";list.append(li)});
   next.slides.forEach((s,i)=>{const o=document.createElement("option");o.value=i;o.textContent=(i+1)+". "+s.title;q("le-review-select").append(o)});
   q("le-review-select").value=index;
   const render=()=>q("le-review-frame").srcdoc=E.compile(next,{startSlide:Number(q("le-review-select").value)});
   q("le-review-select").onchange=render;q("le-review-cancel").onclick=()=>d.close();
   q("le-review-apply").onclick=async()=>{const b=q("le-review-apply");b.disabled=true;try{workspaceGuard();if(edit.chapter_id!==selected||await contract.fingerprint(doc)!==edit.base_hash)throw Error("The draft changed during review.");undo.push({before:base,after:await contract.fingerprint(next)});if(undo.length>20)undo.shift();doc=next;slideIndex=Math.min(Number(q("le-review-select").value),doc.slides.length-1);componentIndex=0;syncRaw();paint();preview(slideIndex);d.close();toast("AI edits applied to the unsaved draft.")}catch(e){q("le-review-error").textContent=e.message;b.disabled=false}};
   d.addEventListener("close",()=>{d.remove();if(reviewDialog===d)reviewDialog=null},{once:true});document.body.append(d);render();d.showModal();
  }
 };

 async function save(){
  guard();const errs=E.validate(doc);if(errs.length)throw Error(errs.join(" · "));if(!selected)throw Error("Choose a chapter.");
  const update=existing?.status==="draft"&&existing.chapter_id===selected;
  if(!await confirmBox(update?"Update this unpublished draft?":"Save a new unpublished lesson draft?","Save draft"))return;
  await addConcepts(S.sb,selected,[doc.concept]);
  const row={title:doc.title,html:E.compile(doc),slide_texts:doc.slides.map(slideText),n_slides:doc.slides.length,concepts:[doc.concept],checks:{ok:true,generated:true,engine_version:E.VERSION,review:"teacher_required",stats:{slides:doc.slides.length}},updated_at:new Date().toISOString(),status:"draft"};
  if(update){const old=need(await S.sb.from("parts").select("html,status").eq("id",existing.id).single());if(old.status!=="draft")throw Error("This lesson is no longer a draft. Save a separate version.");if(old.html!==row.html)need(await S.sb.from("part_versions").insert({part_id:existing.id,html:old.html}));const saved=need(await S.sb.from("parts").update(row).eq("id",existing.id).eq("status","draft").select("id").maybeSingle());if(!saved)throw Error("Draft changed. Reload before saving.");}
  else{const siblings=need(await S.sb.from("parts").select("position").eq("chapter_id",selected));need(await S.sb.from("parts").insert({...row,chapter_id:selected,code:"LE-"+crypto.randomUUID().slice(0,8),position:Math.max(0,...siblings.map(p=>p.position||0))+1}));}
  toast("Unpublished lesson draft saved.");go("/lessons/"+selected);
 }
 json().oninput=()=>{dirty=true;status("JSON changed. Apply it before preview or save.")};
 $("le-chapter").onchange=e=>{selected=e.target.value;undo.length=0;paint()};
 $("le-title").onchange=e=>{try{guard();doc.title=e.target.value;syncRaw()}catch(err){status(err.message,true);e.target.value=doc.title}};
 $("le-concept").onchange=e=>{try{guard();doc.concept=e.target.value;syncRaw()}catch(err){status(err.message,true);e.target.value=doc.concept}};
 $("le-file").onchange=async e=>{try{const f=e.target.files[0];if(!f)return;if(f.size>500000)throw Error("File exceeds 500 KB.");if(!await confirmBox("Replace the current unsaved lesson with imported JSON?","Import"))return;const x=JSON.parse(await f.text());const errs=E.validate(x);if(errs.length)throw Error(errs.join(" · "));reset(x)}catch(err){status(err.message,true)}finally{e.target.value=""}};
 const monitor=e=>{if(!page.isConnected){removeEventListener("message",monitor);return}if(e.source!==$("le-frame").contentWindow||!e.data||typeof e.data.type!=="string")return;const d=e.data;if(d.type==="aimers:answer")$("le-track").textContent="Preview answer · slide "+d.slide+" · "+(d.correct?"correct":"incorrect")+" · "+String(d.concept||"").slice(0,120);else if(d.type==="aimers:done")$("le-track").textContent="Preview completed. No student records were written."};
 addEventListener("message",monitor);
 page.addEventListener("click",async e=>{
  const b=e.target.closest("button");if(!b||busy)return;
  try{
   if(b.dataset.slide!==undefined){guard();slideIndex=Number(b.dataset.slide);componentIndex=0;paint();return}
   if(b.dataset.component!==undefined){guard();componentIndex=Number(b.dataset.component);paint();return}
   const id=b.id;
   if(id==="le-import"){$("le-file").click();return}
   if(id==="le-demo"||id==="le-blank"){if(await confirmBox("Replace your unsaved authoring work?","Replace"))reset(id==="le-demo"?C.demo():C.blank());return}
   if(id==="le-apply"){applyRaw();return}
   if(id==="le-stage"){const full=$("le-preview-card").classList.toggle("le-preview-full");$("le-stage").textContent=full?"Exit full screen":"Full screen";return}
   if(id==="le-chat"){workspaceGuard();root.AimersChatPanel.setWorkspace(workspace);await root.AimersChatPanel.openAuthor();return}
   if(id==="le-undo"){workspaceGuard();const u=undo.at(-1);if(!u)return;if(await root.AimersChatContract.fingerprint(doc)!==u.after)throw Error("The draft has changed since that AI edit. Undo would overwrite later work.");if(!await confirmBox("Undo the last applied AI edit?","Undo"))return;undo.pop();doc=u.before;slideIndex=Math.min(slideIndex,doc.slides.length-1);componentIndex=0;syncRaw();paint();preview(slideIndex);toast("AI edit undone.");return}
   if(id==="le-source"){if(!selected)throw Error("Choose a chapter.");const r=need(await S.sb.from("chapter_text").select("body").eq("chapter_id",selected).maybeSingle());if(!r?.body)throw Error("No verified text saved for this chapter yet. Paste source text manually.");$("le-context").value="Chapter: "+(chapters.find(c=>c.id===selected)?.title||"")+"\nConcept: "+doc.concept+"\n"+r.body;return}
   if(id==="le-prompt"){await navigator.clipboard.writeText(C.prompt($("le-context").value));toast("AI tool contract copied.");return}
   if(id==="le-generate"){guard();const ctx=$("le-context").value.trim();if(ctx.length<100)throw Error("Provide a concept and verified source text (at least 100 characters).");if(!await confirmBox("Generate with the intelligence router? It may use up to three bounded free attempts if a response fails validation.","Generate"))return;busy=true;b.disabled=true;status("Writing lesson…");const r=await ai("author",{provider_id:$("le-provider").value,prompt:C.prompt(ctx)});json().value=JSON.stringify(r.lesson,null,2);dirty=true;applyRaw();toast("AI draft loaded. Review every slide before saving.");return}
   guard();
   if(id==="le-preview"||id==="le-preview-slide"){preview(id==="le-preview-slide"?slideIndex:0);return}
   if(id==="le-export"||id==="le-html"){const errs=E.validate(doc);if(errs.length)throw Error(errs.join(" · "));download(filename()+(id==="le-export"?".json":".html"),id==="le-export"?JSON.stringify(doc,null,2):E.compile(doc),id==="le-export"?"application/json":"text/html");return}
   if(id==="le-save"){busy=true;b.disabled=true;await save();return}
   const s=slide();
   if(id==="le-addslide"){doc.slides.splice(slideIndex+1,0,{phase:s?.phase||"Engage",title:"New slide",body:"",components:[]});slideIndex++;componentIndex=0}
   else if(id==="le-dup"){doc.slides.splice(slideIndex+1,0,C.copy(s));slideIndex++;componentIndex=0}
   else if(id==="le-up"||id==="le-down"){slideIndex=swap(doc.slides,slideIndex,slideIndex+(id==="le-up"?-1:1));componentIndex=0}
   else if(id==="le-delete"){if(doc.slides.length<=1)throw Error("Keep at least one slide.");doc.slides.splice(slideIndex,1);slideIndex=Math.min(slideIndex,doc.slides.length-1);componentIndex=0}
   else if(id==="le-applyslide"){s.phase=$("le-phase").value;s.title=$("le-stitle").value;s.body=$("le-body").value}
   else if(id==="le-addcomponent"){if(s.components.length>=12)throw Error("Maximum 12 components per slide.");s.components.push(C.copy(C.templates[$("le-type").value]));componentIndex=s.components.length-1}
   else if(id==="le-applycomponent"){const v=JSON.parse($("le-props").value);if(!v||typeof v!=="object"||!E.TYPES.includes(v.type))throw Error("Choose a valid tool type.");s.components[componentIndex]=v}
   else if(id==="le-cup"||id==="le-cdown"){componentIndex=swap(s.components,componentIndex,componentIndex+(id==="le-cup"?-1:1))}
   else if(id==="le-removecomponent"){s.components.splice(componentIndex,1);componentIndex=Math.max(0,componentIndex-1)}
   else return;
   changed();
  }catch(err){status(err.message,true);toast(err.message,"bad")}finally{busy=false;b.disabled=false}
 });
 reset(doc);loadProviders();
 return ()=>{removeEventListener("message",monitor);reviewDialog?.close();root.AimersChatPanel?.setWorkspace(null)};
}
root.AimersAuthoringStudio=Object.freeze({mount});
})(typeof globalThis!=="undefined"?globalThis:window);
