/* Dependency-free engine tests. Run: node lesson-engine/tests.cjs */
require("./subject-tools.js");require("./engine.js");require("./catalog.js");require("./chat-contract.js");
const E=globalThis.AimersLessonEngine,C=globalThis.AimersLessonCatalog;
let passed=0;
function assert(x,msg="assertion failed"){if(!x)throw Error(msg)}
function same(a,b){assert(JSON.stringify(a)===JSON.stringify(b),JSON.stringify(a)+" != "+JSON.stringify(b))}
function test(name,fn){fn();passed++;console.log("PASS "+name)}
function reject(doc){assert(E.validate(doc).length>0,"Invalid document accepted")}
const demo=C.demo,mutate=fn=>{const d=demo();fn(d);return d};
test("reference and starter pass validation",()=>{same(E.validate(demo()),[]);same(E.validate(C.blank()),[])});
test("all component templates pass",()=>{for(const k of E.TYPES){const d=demo();d.slides[2].components.push(C.copy(C.templates[k]));same(E.validate(d),[])}});
test("formula parser handles nested groups",()=>{same(E.parseFormula("Al2(SO4)3"),{Al:2,S:3,O:12});same(E.parseFormula("Ca(OH)2"),{Ca:1,O:2,H:2})});
test("invalid formulas rejected",()=>{for(const f of ["Mg0","O02","Ca(OH","Ca()2","Xx2","2H","H)","H999"]){let thrown=false;try{E.parseFormula(f)}catch{thrown=true}assert(thrown,f)}});
test("magnesium atom and mass counts",()=>{const r=E.equationState(["Mg","O2"],["MgO"],[1,1,1]);assert(!r.balanced);same([r.massLeft,r.massRight],[56,40]);const b=E.equationState(["Mg","O2"],["MgO"],[2,1,2]);assert(b.simplest);same([b.massLeft,b.massRight],[80,80])});
test("balanced multiples aren't simplest",()=>{const b=E.equationState(["Mg","O2"],["MgO"],[4,2,4]);assert(b.balanced&&!b.simplest)});
test("iron steam reaction",()=>{const b=E.equationState(["Fe","H2O"],["Fe3O4","H2"],[3,4,1,4]);assert(b.simplest);same([b.massLeft,b.massRight],[240,240])});
test("compound reaction with parentheses",()=>{assert(E.equationState(["BaCl2","Al2(SO4)3"],["BaSO4","AlCl3"],[3,1,3,2]).simplest)});
test("invalid equation solutions rejected",()=>reject(mutate(d=>d.slides[3].components[0].solution=[1,1,1])));
test("missing phase rejected",()=>reject(mutate(d=>d.slides.splice(1,1))));
test("unknown component rejected",()=>reject(mutate(d=>d.slides[1].components[0]={type:"javascript",code:"alert(1)"})));
test("invalid answer index rejected",()=>reject(mutate(d=>d.slides[0].components[0].answer=9)));
test("missing evaluation gate rejected",()=>reject(mutate(d=>d.slides[4].components=[])));
test("malformed input returns errors without throwing",()=>{for(const d of [null,[],{},mutate(d=>d.slides=[null]),mutate(d=>d.slides[0].components="x"),mutate(d=>d.slides[4].components=[null])])reject(d)});
test("scene missing variable rejected",()=>reject(mutate(d=>d.slides[1].components[0].completeWhen.var="unknown")));
test("scene cannot begin already complete",()=>reject(mutate(d=>d.slides[1].components[0].variables.lit=2)));
test("scene condition references checked",()=>reject(mutate(d=>d.slides[1].components[0].controls[0].enabledWhen.var="unknown")));
test("unsafe SVG path rejected",()=>reject(mutate(d=>d.slides[1].components[0].shapes[2].d="<script>alert(1)</script>")));
test("invalid graph slider rejected",()=>reject(mutate(d=>{const g=C.copy(C.templates.graph);g.control.coefficient=10;d.slides[2].components.push(g)})));
test("compiled HTML roundtrips to identical JSON",()=>{const d=demo();same(E.extract(E.compile(d)),d);assert(E.extract("<html></html>")===null)});
test("compiled script parses and source strings cannot inject markup",()=>{const d=demo();d.title="</script><img src=x onerror=alert(1)>";const html=E.compile(d);assert(!html.includes(d.title));assert(html.includes("connect-src 'none'"));same(E.extract(html),d);const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];same(scripts.length,1);new Function(scripts[0][1])});
test("author preview starts at selected slide only",()=>{const h=E.compile(demo(),{startSlide:3});assert(h.includes('class="slide on" data-i="3"'));assert(h.includes("const START_SLIDE=3"));assert(E.compile(demo()).includes("const START_SLIDE=0"))});
test("AI contract covers every component",()=>{const p=C.prompt("source sample");for(const k of E.TYPES)assert(p.includes(k+":"));assert(p.includes("source sample"));assert(p.includes("strict JSON"))});

const A=globalThis.AimersSubjectTools;
const approx=(a,b)=>assert(Math.abs(a-b)<1e-8,a+" != "+b);
test("20 tools and named historical presets",()=>{same(E.TYPES.length,20);assert(["gandhi","newton","curie","napoleon","ashoka","akbar","lakshmibai","kalam"].every(p=>A.presets[p]))});
test("series resistance and drops",()=>{const r=A.circuitValues("series",12,[2,4]);same([r.equivalent,r.current],[6,2]);same(r.drops,[4,8])});
test("parallel branch currents and drops",()=>{const r=A.circuitValues("parallel",12,[6,6]);same([r.equivalent,r.current],[3,4]);same(r.branches,[2,2]);same(r.drops,[12,12])});
test("open switch stops current",()=>{const r=A.circuitValues("parallel",12,[6,6],false);same(r.current,0);same(r.branches,[0,0])});
test("constant acceleration from rest",()=>same(A.physicsValues("motion",{mass:2,force:10,time:2}),{acceleration:5,velocity:10,displacement:10}));
test("incline resolves gravity",()=>{const r=A.physicsValues("incline",{mass:2,angle:30});approx(r.parallel,9.8);approx(Math.hypot(r.parallel,r.normal),r.weight)});
test("ideal pulley acceleration and tension",()=>{const r=A.physicsValues("pulley",{mass1:2,mass2:3});approx(r.acceleration,1.96);approx(r.tension,23.52)});
test("optical real and virtual images",()=>{same(A.physicsValues("lens",{focal:20,distance:40}),{imageDistance:40,magnification:-1});same(A.physicsValues("mirror",{focal:20,distance:10}),{imageDistance:-20,magnification:2});assert(A.physicsValues("lens",{focal:20,distance:20}).imageDistance===Infinity)});
test("reject invalid new tool properties",()=>{for(const [type,props] of [["math_block",{lines:[{tokens:[{kind:"script",code:"alert(1)"}]}]}],["geometry",{points:[{name:"A",x:10,y:10},{name:"B",x:20,y:20},{name:"C",x:30,y:30}]}],["physics_scene",{parameters:{mass:0,force:10}}],["circuit",{resistors:[0]}],["bio_diagram",{preset:"invented"}],["map",{source:""}],["process_flow",{steps:[]}],["table",{rows:[["wrong width"]]}],["character",{preset:"invented"}],["character_scene",{characters:[{name:"Bad",pose:"invented"}]}]]){const d=demo();d.slides[2].components.push({...C.copy(C.templates[type]),...props});reject(d)}});
test("reject impossible gating on read-only components",()=>{for(const type of ["math_block","map","table","character"]){const d=demo();d.slides[2].components.push({...C.copy(C.templates[type]),required:true});reject(d)}});
test("geographic map validates coordinate bounds",()=>{const m={type:"map",projection:"geographic",bounds:[70,10,90,30],source:"Teacher supplied sample coordinates",outlines:[{points:[[75,15],[85,15],[80,25]]}],markers:[{name:"A",x:80,y:20}]};same(A.validate(m),[]);m.markers[0].x=100;assert(A.validate(m).length>0)});
test("historical presets and custom stick figures can share scene",()=>{const d=demo();d.slides[1].components[0].characters=[{preset:"gandhi",animation:"walk"},{name:"Student",style:"stick",pose:"reading",props:["book"]}];same(E.validate(d),[]);same(E.extract(E.compile(d)),d)});
test("character attributes reject unsafe values",()=>{const d=demo();d.slides[1].components[0].characters=[{name:"Bad",clothing_color:"url(https://evil.example)"}];reject(d)});
test("all new tools compile and roundtrip in one lesson",()=>{const d=demo();d.slides[2].components.push(...A.types.slice(0,10).map(k=>C.copy(C.templates[k])));d.slides[1].components.push(...A.types.slice(10).map(k=>C.copy(C.templates[k])));same(E.validate(d),[]);const html=E.compile(d);same(E.extract(html),d);new Function([...html.matchAll(/<script>([\s\S]*?)<\/script>/g)][0][1])});
test("subject renderer DOM smoke tests and controls",()=>{
 const old=globalThis.document,oldMedia=globalThis.matchMedia;
 class Node{
  constructor(tag,text=""){this.tagName=tag;this.children=[];this.attrs={};this.dataset={};this.style={};this.textContent=text;this.className="";this.classList={add:()=>{},remove:()=>{}}}
  append(...x){this.children.push(...x)}
  replaceChildren(...x){this.children=x}
  setAttribute(k,v){this.attrs[k]=String(v)}
  animate(){}
 }
 globalThis.document={createElement:t=>new Node(t),createElementNS:(_,t)=>new Node(t),createTextNode:t=>new Node("#text",t)};
 globalThis.matchMedia=()=>({matches:true});
 const walk=(n,tag)=>[...(n.tagName===tag?[n]:[]),...n.children.flatMap(c=>walk(c,tag))];
 try{
  for(const type of A.types){const h=new Node("div"),c=C.copy(C.templates[type]);let completed=0;A.mount(c,h,()=>completed++,()=>{});assert(h.children.length>0,type+" mounted no output");for(const input of walk(h,"input")){input.value=input.max;input.oninput?.()}for(const b of walk(h,"button"))for(let i=0;i<12&&!b.disabled;i++)b.onclick?.();if(c.required)assert(completed>0,type+" gate did not unlock")}
  for(const [mode,parameters] of [["incline",{mass:2,angle:30}],["pulley",{mass1:2,mass2:3}],["lens",{focal:20,distance:40}],["mirror",{focal:20,distance:10}]]){const h=new Node("div");A.mount({type:"physics_scene",mode,parameters},h,()=>{},()=>{});assert(walk(h,"svg").length>0,mode)}
  for(const preset of Object.keys(A.bio)){const h=new Node("div");A.mount({type:"bio_diagram",preset,quiz:true},h,()=>{},()=>{});assert(walk(h,"svg").length>0,preset)}
 }finally{globalThis.document=old;globalThis.matchMedia=oldMedia}
});


const Chat=globalThis.AimersChatContract;
test("chat renders all 19 existing tools through the same engine",()=>{for(const k of E.TYPES){const w=C.copy(C.templates[k]);same(E.validateWidget(w),[]);const h=E.compileWidget(w);assert(h.includes("const START_SLIDE=2"));assert(h.includes("aimers:widget_size"));assert(h.includes("connect-src 'none'"));for(const s of h.matchAll(/<script>([\s\S]*?)<\/script>/g))new Function(s[1])}});
test("chat answer parses bounded typed visual list",()=>{const v={title:"Balance it",component:C.copy(C.templates.equation)};const r=Chat.parseAnswer(JSON.stringify({text:"Conserve atoms.",visuals:[v,v,v,v]}));same(r.text,"Conserve atoms.");same(r.visuals.length,3)});
test("chat rejects arbitrary code and invalid component properties",()=>{const r=Chat.parseAnswer(JSON.stringify({text:"Safe explanation",visuals:[{title:"Unsafe",component:{type:"html",html:"<script>bad()</script>"}},{title:"Bad circuit",component:{...C.templates.circuit,resistors:[0]}},{title:"Valid",component:C.templates.character}]}));same(r.visuals.length,1);same(r.visuals[0].title,"Valid")});
test("chat supports plain text and fenced JSON",()=>{same(Chat.parseAnswer("Plain answer"),{text:"Plain answer",visuals:[]});const fence=String.fromCharCode(96).repeat(3);same(Chat.parseAnswer(fence+"json\n"+JSON.stringify({text:"Answer",visuals:[]})+"\n"+fence),{text:"Answer",visuals:[]})});
test("chat catalogue documents every tool",()=>{const p=Chat.prompt();for(const t of E.TYPES)assert(p.includes(t+":"));assert(p.includes("strict JSON"))});
test("chat rejects oversize visual payload",()=>{assert(E.validateWidget({type:"text",text:"x".repeat(50000)}).length>0)});


test("teacher revisions replace a single simulation without mutating other slides",()=>{const d=demo();const i=3,c=C.copy(C.templates.equation);c.label="New lab";const n=Chat.applyEdit(d,[{op:"replace_component",slide:i,component:0,value:c}]);same(n.slides[i].components[0],c);same(d.slides[0],n.slides[0]);assert(d.slides[i].components[0].label!=="New lab")});
test("teacher can insert, reorder and remove slides in one validated edit",()=>{const d=demo(),s={phase:"Explore",title:"Extra investigation",body:"Observe the pattern.",components:[{type:"text",text:"Compare observations."}]};const n=Chat.applyEdit(d,[{op:"insert_slide",slide:2,value:s},{op:"move_slide",from:2,to:1},{op:"remove_slide",slide:2}]);same(n.slides[1].title,s.title);same(n.slides.length,d.slides.length)});
test("teacher can add and reorder reusable components",()=>{const d=demo(),n=Chat.applyEdit(d,[{op:"insert_component",slide:2,component:0,value:C.copy(C.templates.graph)},{op:"move_component",slide:2,from:0,to:1}]);same(n.slides[2].components[1].type,"graph")});
test("revision rejects invalid index, arbitrary paths and invalid 5E structure",()=>{const d=demo();for(const ops of [[{op:"remove_slide",slide:99}],[{op:"set",path:"__proto__",value:1}],[{op:"remove_slide",slide:0}],[{op:"update_slide",slide:1,value:{components:[]}}]]){let fail=false;try{Chat.applyEdit(d,ops)}catch{fail=true}assert(fail)}});
test("revision rejects malformed simulation and preserves original",()=>{const d=demo(),raw={text:"Update",operations:[{op:"replace_component",slide:3,component:0,value:{type:"equation",reactants:["Mg"],products:["O2"],solution:[1,1]}}],visuals:[]};const r=Chat.parseRevision(raw,d);same(r.operations,[]);assert(r.warning.includes("rejected"));same(d,demo())});
test("teacher can ask a question without an edit proposal",()=>{const r=Chat.parseRevision({text:"The slide explains conservation.",visuals:[],operations:[]},demo());same(r.operations,[]);same(r.text,"The slide explains conservation.")});
test("Magic prompt requires invisible complete 5E cycle",()=>{for(const word of ["engage","explore","explain","elaborate","evaluate"])assert(Chat.magicRules.includes(word));assert(Chat.magicRules.includes("without displaying 5E labels"))});
test("Exam prompt preserves depth targets without invented points",()=>{for(const s of ["2 marks","4 distinct","3 marks","6;","5 marks","12 substantial","not official CBSE","do not invent"])assert(Chat.examRules.includes(s),s)});
test("teacher prompt uses full tool contract and bounded operation vocabulary",()=>{const p=Chat.revisionPrompt({selectedSlide:2,selectedComponent:0,lesson:demo()});assert(p.includes("replace_component"));assert(p.includes("move_slide"));assert(p.includes("selectedSlide"));for(const k of E.TYPES)assert(p.includes(k+":"))});
test("viewport_3d validates bounds and compiles safely into offline lesson HTML",()=>{same(E.validateWidget({type:"viewport_3d",mode:"trig_helix",angle:60,depth:1}),[]);assert(E.validateWidget({type:"viewport_3d",mode:"trig_helix",angle:180}).length>0);const h=E.compileWidget({type:"viewport_3d",mode:"trig_helix",angle:45,depth:1});assert(h.includes("Interactive 3D"));for(const s of h.matchAll(/<script>([\s\S]*?)<\/script>/g))new Function(s[1]);});

console.log(passed+" tests passed.");
