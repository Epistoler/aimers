import {checkPlan,checkLesson,render} from "./lesson.ts";
function assert(v:unknown,m="Assertion failed"){if(!v)throw new Error(m)}
function reject(fn:()=>unknown){let rejected=false;try{fn()}catch{rejected=true}assert(rejected,"Expected rejection")}
const source="Magnesium reacts with oxygen in the air to form magnesium oxide.";
const node={title:"Magnesium oxidation",objective:"Recognise the reaction",anchor:source};
const choice=(phase:string)=>({phase,title:"Predict",body:"Which product appears?",kind:"choice",options:["Magnesium oxide","Magnesium"],answer:0,feedback:"A new substance is formed."});
const lesson={slides:[choice("Engage"),{phase:"Explore",title:"Observe",body:"Look for a change.",kind:"reveal",reveal:"A white solid appears."},{phase:"Explain",title:"Reaction",body:source,kind:"explain"},choice("Elaborate"),choice("Evaluate"),choice("Evaluate")]};
Deno.test("plan requires a genuine source anchor",()=>{assert(checkPlan({nodes:[node]},source).length===1);reject(()=>checkPlan({nodes:[{...node,anchor:"An invented quotation unrelated to this source"}]},source))});
Deno.test("duplicate learning nodes are rejected",()=>reject(()=>checkPlan({nodes:[node,node]},source)));
Deno.test("5E and interaction contract",()=>{assert(checkLesson(lesson)===lesson);reject(()=>checkLesson({slides:lesson.slides.slice(0,4)}));reject(()=>checkLesson({slides:[...lesson.slides.slice(0,5),{...choice("Evaluate"),answer:8}]}))});
Deno.test("HTML escapes untrusted model text",()=>{const title="<img src=x onerror=alert(1)>";const html=render({...node,title},lesson);assert(html.includes("&lt;img"));assert(!html.includes(title));assert(html.includes('class="slide on"'));assert(html.includes("window.aimers.answer"));assert(html.includes("connect-src 'none'"))});
Deno.test("rendered JavaScript parses",()=>{const html=render(node,lesson);const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];assert(scripts.length===1);new Function(scripts[0][1])});
