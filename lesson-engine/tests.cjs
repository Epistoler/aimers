/* Dependency-free engine tests. Run: node lesson-engine/tests.cjs */
require("./subject-tools.js");require("./engine.js");require("./catalog.js");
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
console.log(passed+" tests passed.");
